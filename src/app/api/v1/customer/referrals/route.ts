import { NextResponse } from "next/server";
import { z } from "zod";
import { requireCustomer } from "@/lib/customer-guard";
import {
  applyReferralCodeForUser,
  ensureUserReferralCode,
  MAX_CREDIT_REDEEM_RATIO,
  REFEREE_WELCOME_BONUS_INR,
  REFERRER_REWARD_INR,
} from "@/lib/promo-engine";
import { round2 } from "@/lib/billing-math";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Coupon } from "@/models/Coupon";
import { ReferralCreditLedger } from "@/models/ReferralCreditLedger";
import { User } from "@/models/User";
import "@/models/Business";

const applyCodeSchema = z.object({
  referralCode: z.string().trim().min(4, "Enter a valid referral code").max(32),
});

export async function GET() {
  try {
    const guard = await requireCustomer();
    if (!guard.ok) return guard.response;

    const referralCode = await ensureUserReferralCode(guard.actor.userId);
    const now = new Date();

    const [userDoc, referredCount, rewardedCount, ledger, publicCoupons] =
      await Promise.all([
        User.findById(guard.actor.userId)
          .select("referralCreditBalance referredByUserId firstPurchaseRewarded")
          .lean(),
        User.countDocuments({ referredByUserId: guard.actor.userId }),
        User.countDocuments({
          referredByUserId: guard.actor.userId,
          firstPurchaseRewarded: true,
        }),
        ReferralCreditLedger.find({ userId: guard.actor.userId })
          .sort({ createdAt: -1 })
          .limit(40)
          .lean(),
        Coupon.find({
          isActive: true,
          isPublic: true,
          startsAt: { $lte: now },
          $or: [{ expiresAt: null }, { expiresAt: { $gte: now } }],
        })
          .populate("businessId", "name")
          .sort({ createdAt: -1 })
          .limit(20)
          .lean(),
      ]);

    const totalEarned = round2(
      ledger
        .filter((l) => l.amount > 0)
        .reduce((sum, l) => sum + Number(l.amount || 0), 0)
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          referralCode,
          creditBalance: round2(Number(userDoc?.referralCreditBalance || 0)),
          totalEarned,
          referredFriends: referredCount,
          rewardedFriends: rewardedCount,
          canApplyReferralCode:
            !userDoc?.referredByUserId && !userDoc?.firstPurchaseRewarded,
          rules: {
            referrerRewardInr: REFERRER_REWARD_INR,
            refereeWelcomeBonusInr: REFEREE_WELCOME_BONUS_INR,
            maxRedeemPercent: Math.round(MAX_CREDIT_REDEEM_RATIO * 100),
          },
          ledger: ledger.map((l) => ({
            id: l._id.toString(),
            type: l.type,
            amount: l.amount,
            balanceAfter: l.balanceAfter,
            referenceId: l.referenceId,
            note: l.note,
            createdAt: l.createdAt,
          })),
          activeOffers: publicCoupons.map((c) => {
            const biz = c.businessId as unknown as { name?: string } | null;
            return {
              id: c._id.toString(),
              code: c.code,
              title: c.title,
              description: c.description,
              businessName: biz?.name || "Platform-Wide",
              discountType: c.discountType,
              discountValue: c.discountValue,
              maxDiscountAmount: c.maxDiscountAmount,
              minOrderAmount: c.minOrderAmount,
              applicableTo: c.applicableTo,
              expiresAt: c.expiresAt,
            };
          }),
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const guard = await requireCustomer();
    if (!guard.ok) return guard.response;

    const parsed = applyCodeSchema.parse(await request.json());
    const result = await applyReferralCodeForUser({
      userId: guard.actor.userId,
      referralCode: parsed.referralCode,
    });

    if (!result.ok) {
      return fail(result.message, 400);
    }

    return ok({
      message: result.message,
      bonusCredited: result.bonusCredited,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
