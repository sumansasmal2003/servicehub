import mongoose from "mongoose";
import { z } from "zod";
import { requireCustomer } from "@/lib/customer-guard";
import { previewCouponAndCredits } from "@/lib/promo-engine";
import { ok, handleApiError } from "@/lib/api-response";
import { Coupon } from "@/models/Coupon";

const validateSchema = z.object({
  targetType: z.enum(["products", "services"]),
  businessIds: z.array(z.string().trim()).default([]),
  subtotal: z.coerce.number().min(0),
  grossTotal: z.coerce.number().min(0),
  couponCode: z.string().trim().optional().default(""),
  applyReferralCredits: z.boolean().optional().default(false),
});

export async function POST(request: Request) {
  try {
    const guard = await requireCustomer();
    if (!guard.ok) return guard.response;

    const parsed = validateSchema.parse(await request.json());

    const preview = await previewCouponAndCredits({
      userId: guard.actor.userId,
      targetType: parsed.targetType,
      businessIds: parsed.businessIds,
      subtotal: parsed.subtotal,
      grossTotal: parsed.grossTotal,
      couponCode: parsed.couponCode,
      applyReferralCredits: parsed.applyReferralCredits,
    });

    // Also return public active coupons applicable to the current cart/booking
    const now = new Date();
    const bizIds = parsed.businessIds
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    const publicCoupons = await Coupon.find({
      isActive: true,
      isPublic: true,
      applicableTo: { $in: ["all" as const, parsed.targetType] },
      $and: [
        { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
        { $or: [{ expiresAt: null }, { expiresAt: { $gte: now } }] },
        {
          $or: [
            { scope: "platform" as const },
            ...(bizIds.length > 0
              ? [{ scope: "business" as const, businessId: { $in: bizIds } }]
              : []),
          ],
        },
      ],
    })
      .select(
        "code title discountType discountValue maxDiscountAmount minOrderAmount"
      )
      .sort({ discountValue: -1 })
      .limit(8)
      .lean();

    return ok({
      preview,
      availableCoupons: publicCoupons.map((c) => ({
        code: c.code,
        title: c.title,
        discountType: c.discountType,
        discountValue: c.discountValue,
        maxDiscountAmount: c.maxDiscountAmount,
        minOrderAmount: c.minOrderAmount,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
