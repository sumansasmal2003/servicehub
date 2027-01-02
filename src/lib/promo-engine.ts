import { randomBytes } from "crypto";
import mongoose from "mongoose";
import { round2 } from "@/lib/billing-math";
import { notifyUsers, type NotifyPayload } from "@/lib/notifications";
import { Coupon, type ICoupon } from "@/models/Coupon";
import { CouponRedemption } from "@/models/CouponRedemption";
import { ReferralCreditLedger } from "@/models/ReferralCreditLedger";
import { User } from "@/models/User";

export const REFERRER_REWARD_INR = 150;
export const REFEREE_WELCOME_BONUS_INR = 50;
export const MAX_CREDIT_REDEEM_RATIO = 0.25; // Up to 25% of order/booking payable

export interface PromoPreviewInput {
  userId: string;
  targetType: "products" | "services";
  businessIds: string[];
  subtotal: number;
  grossTotal: number;
  couponCode?: string;
  applyReferralCredits?: boolean;
}

export interface PromoPreviewResult {
  validCoupon: boolean;
  couponId: string | null;
  couponCode: string;
  couponTitle: string;
  couponBusinessId: string | null;
  couponDiscount: number;
  couponError: string;
  availableCreditBalance: number;
  maxRedeemableCredit: number;
  referralCreditUsed: number;
  totalDiscount: number;
  finalPayable: number;
}

function buildReadableCode(name: string): string {
  const clean = (name || "USER")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 5)
    .padEnd(3, "X");
  const suffix = randomBytes(2).toString("hex").toUpperCase();
  return `SH-${clean}-${suffix}`;
}

/**
 * Lazily assigns a unique referral code to any customer account.
 */
export async function ensureUserReferralCode(userId: string): Promise<string> {
  const user = await User.findById(userId)
    .select("name referralCode")
    .lean();
  if (!user) throw new Error("User not found.");
  if (user.referralCode) return user.referralCode;

  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = buildReadableCode(user.name || "USER");
    const exists = await User.exists({ referralCode: candidate });
    if (!exists) {
      await User.updateOne(
        { _id: user._id, $or: [{ referralCode: { $exists: false } }, { referralCode: "" }] },
        { $set: { referralCode: candidate } }
      );
      const refreshed = await User.findById(user._id)
        .select("referralCode")
        .lean();
      return refreshed?.referralCode || candidate;
    }
  }

  const fallback = `SH-${randomBytes(4).toString("hex").toUpperCase()}`;
  await User.updateOne({ _id: user._id }, { $set: { referralCode: fallback } });
  return fallback;
}

/**
 * Links a customer to a friend's referral code (once, before first purchase)
 * and credits the ₹50 welcome bonus immediately.
 */
export async function applyReferralCodeForUser(params: {
  userId: string;
  referralCode: string;
}): Promise<{ ok: true; message: string; bonusCredited: number } | { ok: false; message: string }> {
  const normalized = params.referralCode.trim().toUpperCase();
  if (normalized.length < 4) {
    return { ok: false, message: "Enter a valid referral code." };
  }

  const [currentUser, referrer] = await Promise.all([
    User.findById(params.userId),
    User.findOne({ referralCode: normalized, status: "active" })
      .select("_id name email referralCode")
      .lean(),
  ]);

  if (!currentUser) {
    return { ok: false, message: "Customer account not found." };
  }
  if (!referrer) {
    return { ok: false, message: "Referral code not found or inactive." };
  }
  if (referrer._id.toString() === currentUser._id.toString()) {
    return { ok: false, message: "You cannot apply your own referral code." };
  }
  if (currentUser.referredByUserId) {
    return {
      ok: false,
      message: "A referral code has already been applied to your account.",
    };
  }
  if (currentUser.firstPurchaseRewarded) {
    return {
      ok: false,
      message: "Referral codes can only be linked before your first order or booking.",
    };
  }

  const updated = await User.findOneAndUpdate(
    { _id: currentUser._id, referredByUserId: null },
    {
      $set: { referredByUserId: referrer._id },
      $inc: { referralCreditBalance: REFEREE_WELCOME_BONUS_INR },
    },
    { new: true }
  );

  if (!updated) {
    return { ok: false, message: "A referral code is already linked." };
  }

  await ReferralCreditLedger.create({
    userId: updated._id,
    type: "signup_bonus",
    amount: REFEREE_WELCOME_BONUS_INR,
    balanceAfter: round2(updated.referralCreditBalance),
    referenceType: "referral",
    referenceId: normalized,
    counterpartyUserId: referrer._id,
    note: `Welcome bonus from ${referrer.name}'s referral code (${normalized}).`,
  });

  await notifyUsers([
    {
      recipientUserId: referrer._id,
      portal: "customer",
      category: "system",
      title: `Friend joined using your code!`,
      message: `${updated.name} linked your referral code (${normalized}). You'll earn ₹${REFERRER_REWARD_INR} once they complete their first paid order or booking.`,
      href: "/customer/rewards",
    },
  ]).catch(() => {});

  return {
    ok: true,
    bonusCredited: REFEREE_WELCOME_BONUS_INR,
    message: `Referral code ${normalized} applied! ₹${REFEREE_WELCOME_BONUS_INR} welcome credit added to your wallet.`,
  };
}

/**
 * Pure validator + calculator for coupon codes and referral credits.
 */
export async function previewCouponAndCredits(
  input: PromoPreviewInput
): Promise<PromoPreviewResult> {
  const user = await User.findById(input.userId)
    .select("referralCreditBalance")
    .lean();
  const availableCreditBalance = round2(
    Math.max(0, Number(user?.referralCreditBalance || 0))
  );

  const normalizedCode = (input.couponCode || "").trim().toUpperCase();
  const validBizObjectIds = input.businessIds
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .map((id) => new mongoose.Types.ObjectId(id));

  let matchedCoupon: ICoupon | null = null;
  let couponError = "";
  let couponDiscount = 0;

  if (normalizedCode) {
    const now = new Date();
    const candidates = await Coupon.find({
      code: normalizedCode,
      isActive: true,
      $or: [
        { scope: "platform" as const },
        ...(validBizObjectIds.length > 0
          ? [
              {
                scope: "business" as const,
                businessId: { $in: validBizObjectIds },
              },
            ]
          : []),
      ],
    }).lean();


    const coupon = (candidates[0] as unknown as ICoupon | undefined) ?? null;

    if (!coupon) {
      couponError = `Promo code "${normalizedCode}" is invalid or does not apply to this seller.`;
    } else if (coupon.startsAt && new Date(coupon.startsAt) > now) {
      couponError = `Code "${normalizedCode}" is not active yet.`;
    } else if (coupon.expiresAt && new Date(coupon.expiresAt) < now) {
      couponError = `Code "${normalizedCode}" has expired.`;
    } else if (
      coupon.applicableTo !== "all" &&
      coupon.applicableTo !== input.targetType
    ) {
      couponError = `Code "${normalizedCode}" is only valid for ${coupon.applicableTo}.`;
    } else if (
      coupon.usageLimitTotal > 0 &&
      coupon.usedCount >= coupon.usageLimitTotal
    ) {
      couponError = `Code "${normalizedCode}" has reached its maximum redemption limit.`;
    } else if (input.subtotal < coupon.minOrderAmount) {
      couponError = `Minimum order of ₹${coupon.minOrderAmount.toLocaleString("en-IN")} required for "${normalizedCode}".`;
    } else {
      // Check per-user redemption limit
      let perUserExceeded = false;
      if (coupon.usageLimitPerUser > 0) {
        const userRedemptions = await CouponRedemption.countDocuments({
          couponId: coupon._id,
          userId: input.userId,
        });
        if (userRedemptions >= coupon.usageLimitPerUser) {
          perUserExceeded = true;
        }
      }

      if (perUserExceeded) {
        couponError = `You have already used "${normalizedCode}" the maximum number of times.`;
      } else {
        matchedCoupon = coupon;
        if (coupon.discountType === "percent") {
          const raw = round2((input.subtotal * coupon.discountValue) / 100);
          couponDiscount =
            coupon.maxDiscountAmount > 0
              ? round2(Math.min(raw, coupon.maxDiscountAmount))
              : raw;
        } else {
          couponDiscount = round2(coupon.discountValue);
        }
        couponDiscount = round2(Math.min(couponDiscount, input.grossTotal));
      }
    }
  }

  const afterCouponTotal = round2(Math.max(0, input.grossTotal - couponDiscount));
  const maxRedeemableCredit = round2(
    Math.min(
      availableCreditBalance,
      Math.floor(afterCouponTotal * MAX_CREDIT_REDEEM_RATIO)
    )
  );

  const referralCreditUsed = input.applyReferralCredits
    ? maxRedeemableCredit
    : 0;

  const totalDiscount = round2(couponDiscount + referralCreditUsed);
  const finalPayable = round2(Math.max(0, input.grossTotal - totalDiscount));

  return {
    validCoupon: Boolean(matchedCoupon),
    couponId: matchedCoupon ? matchedCoupon._id.toString() : null,
    couponCode: matchedCoupon ? matchedCoupon.code : "",
    couponTitle: matchedCoupon ? matchedCoupon.title : "",
    couponBusinessId: matchedCoupon?.businessId?.toString() || null,
    couponDiscount,
    couponError,
    availableCreditBalance,
    maxRedeemableCredit,
    referralCreditUsed,
    totalDiscount,
    finalPayable,
  };
}

/**
 * Atomically reserves coupon usage + deducts referral credits during final checkout/booking creation.
 */
export async function commitCouponAndCredits(params: {
  preview: PromoPreviewResult;
  userId: string;
  targetType: "order" | "booking";
  targetId: mongoose.Types.ObjectId;
  orderNumber: string;
  businessId?: mongoose.Types.ObjectId | null;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const { preview } = params;

  // 1. Atomic coupon usage increment
  if (preview.validCoupon && preview.couponId && preview.couponDiscount > 0) {
    const updatedCoupon = await Coupon.findOneAndUpdate(
      {
        _id: preview.couponId,
        isActive: true,
        $or: [
          { usageLimitTotal: 0 },
          { $expr: { $lt: ["$usedCount", "$usageLimitTotal"] } },
        ],
      },
      { $inc: { usedCount: 1 } },
      { new: true }
    );

    if (!updatedCoupon) {
      return {
        ok: false,
        message: `Coupon "${preview.couponCode}" just ran out of redemptions. Please remove it and try again.`,
      };
    }

    await CouponRedemption.create({
      couponId: updatedCoupon._id,
      code: updatedCoupon.code,
      userId: params.userId,
      businessId: params.businessId ?? updatedCoupon.businessId ?? null,
      targetType: params.targetType,
      targetId: params.targetId,
      orderNumber: params.orderNumber,
      discountAmount: preview.couponDiscount,
    });
  }

  // 2. Atomic referral credit debit
  if (preview.referralCreditUsed > 0) {
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: params.userId,
        referralCreditBalance: { $gte: preview.referralCreditUsed },
      },
      { $inc: { referralCreditBalance: -preview.referralCreditUsed } },
      { new: true }
    );

    if (!updatedUser) {
      return {
        ok: false,
        message: "Insufficient referral credit balance. Refresh and retry.",
      };
    }

    await ReferralCreditLedger.create({
      userId: updatedUser._id,
      type: "checkout_redeem",
      amount: -preview.referralCreditUsed,
      balanceAfter: round2(updatedUser.referralCreditBalance),
      referenceType: params.targetType,
      referenceId: params.orderNumber,
      note: `Redeemed on ${params.targetType === "order" ? "Order" : "Booking"} ${params.orderNumber}.`,
    });
  }

  return { ok: true };
}

/**
 * Call once when a customer's first paid Order or Booking settles.
 * Atomically marks `firstPurchaseRewarded: true` and credits ₹150 to their referrer.
 */
export async function rewardReferrerOnFirstPaidCheckout(params: {
  customerUserId: string | mongoose.Types.ObjectId;
  referenceType: "order" | "booking";
  referenceId: string;
}): Promise<boolean> {
  const customer = await User.findOneAndUpdate(
    {
      _id: params.customerUserId,
      referredByUserId: { $ne: null },
      firstPurchaseRewarded: { $ne: true },
    },
    { $set: { firstPurchaseRewarded: true } },
    { new: true }
  );

  if (!customer || !customer.referredByUserId) return false;

  const referrer = await User.findByIdAndUpdate(
    customer.referredByUserId,
    { $inc: { referralCreditBalance: REFERRER_REWARD_INR } },
    { new: true }
  );

  if (!referrer) return false;

  await ReferralCreditLedger.create({
    userId: referrer._id,
    type: "referral_reward",
    amount: REFERRER_REWARD_INR,
    balanceAfter: round2(referrer.referralCreditBalance),
    referenceType: params.referenceType,
    referenceId: params.referenceId,
    counterpartyUserId: customer._id,
    note: `Referral reward — ${customer.name} completed their first paid ${params.referenceType}.`,
  });

  const alerts: NotifyPayload[] = [
    {
      recipientUserId: referrer._id,
      portal: "customer",
      category: "payout",
      title: `You earned ₹${REFERRER_REWARD_INR} referral credit!`,
      message: `${customer.name} completed their first paid ${params.referenceType}. Your credit wallet is now ₹${round2(referrer.referralCreditBalance).toLocaleString("en-IN")}.`,
      href: "/customer/rewards",
    },
  ];
  await notifyUsers(alerts).catch(() => {});
  return true;
}
