import { NextResponse } from "next/server";
import { z } from "zod";
import { requireOwnedBusiness } from "@/lib/business-guard";
import { round2 } from "@/lib/billing-math";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Coupon } from "@/models/Coupon";
import { CouponRedemption } from "@/models/CouponRedemption";

const createCouponSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3, "Code must be at least 3 characters")
    .max(24, "Code cannot exceed 24 characters")
    .regex(/^[A-Za-z0-9_-]+$/, "Use only letters, numbers, - or _"),
  title: z.string().trim().min(3, "Title is required").max(120),
  description: z.string().trim().max(400).optional().default(""),
  discountType: z.enum(["percent", "flat"]),
  discountValue: z.coerce.number().positive("Discount must be greater than 0"),
  maxDiscountAmount: z.coerce.number().min(0).optional().default(0),
  minOrderAmount: z.coerce.number().min(0).optional().default(0),
  applicableTo: z.enum(["all", "products", "services"]).default("all"),
  usageLimitTotal: z.coerce.number().int().min(0).optional().default(0),
  usageLimitPerUser: z.coerce.number().int().min(0).optional().default(1),
  expiresAt: z.string().trim().optional().default(""),
  isPublic: z.boolean().optional().default(true),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const { businessId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    const [coupons, redemptionsAgg] = await Promise.all([
      Coupon.find({ businessId: guard.business._id })
        .sort({ createdAt: -1 })
        .lean(),
      CouponRedemption.aggregate([
        { $match: { businessId: guard.business._id } },
        {
          $group: {
            _id: "$couponId",
            totalSaved: { $sum: "$discountAmount" },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const savingsByCoupon = new Map<string, number>(
      redemptionsAgg.map(
        (r: { _id: unknown; totalSaved: number }) => [
          String(r._id),
          round2(r.totalSaved || 0),
        ]
      )
    );

    const totalRedemptions = coupons.reduce(
      (sum, c) => sum + Number(c.usedCount || 0),
      0
    );
    const totalDiscountGiven = round2(
      Array.from(savingsByCoupon.values()).reduce((a, b) => a + b, 0)
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          summary: {
            totalCoupons: coupons.length,
            activeCoupons: coupons.filter((c) => c.isActive).length,
            totalRedemptions,
            totalDiscountGiven,
          },
          coupons: coupons.map((c) => ({
            id: c._id.toString(),
            code: c.code,
            title: c.title,
            description: c.description,
            discountType: c.discountType,
            discountValue: c.discountValue,
            maxDiscountAmount: c.maxDiscountAmount,
            minOrderAmount: c.minOrderAmount,
            applicableTo: c.applicableTo,
            usageLimitTotal: c.usageLimitTotal,
            usageLimitPerUser: c.usageLimitPerUser,
            usedCount: c.usedCount,
            totalDiscountGiven: savingsByCoupon.get(c._id.toString()) ?? 0,
            expiresAt: c.expiresAt,
            isPublic: c.isPublic,
            isActive: c.isActive,
            createdAt: c.createdAt,
          })),
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const { businessId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    const body = await request.json();
    const parsed = createCouponSchema.parse(body);

    if (parsed.discountType === "percent" && parsed.discountValue > 90) {
      return fail("Percentage discount cannot exceed 90%.", 400);
    }

    const expiresAt = parsed.expiresAt
      ? new Date(`${parsed.expiresAt}T23:59:59.999Z`)
      : null;

    if (expiresAt && Number.isNaN(expiresAt.getTime())) {
      return fail("Invalid expiry date.", 400);
    }

    const coupon = await Coupon.create({
      code: parsed.code.toUpperCase(),
      scope: "business",
      businessId: guard.business._id,
      title: parsed.title,
      description: parsed.description,
      discountType: parsed.discountType,
      discountValue: round2(parsed.discountValue),
      maxDiscountAmount:
        parsed.discountType === "percent"
          ? round2(parsed.maxDiscountAmount)
          : 0,
      minOrderAmount: round2(parsed.minOrderAmount),
      applicableTo: parsed.applicableTo,
      usageLimitTotal: parsed.usageLimitTotal,
      usageLimitPerUser: parsed.usageLimitPerUser,
      expiresAt,
      isPublic: parsed.isPublic,
      isActive: true,
      createdBy: guard.actor.userId,
    });

    return ok(
      {
        message: `Promo code "${coupon.code}" published!`,
        couponId: coupon._id.toString(),
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
