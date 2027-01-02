import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-guard";
import { recordAuditLog } from "@/lib/audit";
import { round2 } from "@/lib/billing-math";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Coupon } from "@/models/Coupon";
import { CouponRedemption } from "@/models/CouponRedemption";
import "@/models/Business";

const createPlatformCouponSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3, "Code must be at least 3 characters")
    .max(24, "Code cannot exceed 24 characters")
    .regex(/^[A-Za-z0-9_-]+$/, "Use only letters, numbers, - or _"),
  title: z.string().trim().min(3, "Offer title is required").max(120),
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

export async function GET(request: Request) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(request.url);
    const scopeParam = searchParams.get("scope") || "platform";

    const filter: Record<string, unknown> = {};
    if (scopeParam === "platform" || scopeParam === "business") {
      filter.scope = scopeParam;
    }

    const [coupons, allCouponsSummary, redemptionsByCoupon] = await Promise.all([
      Coupon.find(filter)
        .populate("businessId", "name address.city")
        .sort({ scope: -1, createdAt: -1 })
        .limit(150)
        .lean(),
      Coupon.find({})
        .select("_id scope isActive usedCount")
        .lean(),
      CouponRedemption.aggregate([
        {
          $group: {
            _id: "$couponId",
            totalSaved: { $sum: "$discountAmount" },
            redemptionCount: { $sum: 1 },
          },
        },
      ]),
    ]);

    const savingsMap = new Map<string, number>(
      redemptionsByCoupon.map((r: { _id: unknown; totalSaved: number }) => [
        String(r._id),
        round2(r.totalSaved || 0),
      ])
    );

    let platformActiveCount = 0;
    let businessActiveCount = 0;
    let platformTotalRedemptions = 0;
    let businessTotalRedemptions = 0;
    let platformDiscountFunded = 0;
    let businessDiscountFunded = 0;

    for (const c of allCouponsSummary) {
      const saved = savingsMap.get(c._id.toString()) ?? 0;
      if (c.scope === "platform") {
        if (c.isActive) platformActiveCount += 1;
        platformTotalRedemptions += Number(c.usedCount || 0);
        platformDiscountFunded = round2(platformDiscountFunded + saved);
      } else {
        if (c.isActive) businessActiveCount += 1;
        businessTotalRedemptions += Number(c.usedCount || 0);
        businessDiscountFunded = round2(businessDiscountFunded + saved);
      }
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          summary: {
            platformActiveCount,
            businessActiveCount,
            platformTotalRedemptions,
            businessTotalRedemptions,
            platformDiscountFunded,
            businessDiscountFunded,
          },
          coupons: coupons.map((c) => {
            const biz = c.businessId as unknown as {
              _id?: { toString(): string };
              name?: string;
              address?: { city?: string };
            } | null;

            return {
              id: c._id.toString(),
              code: c.code,
              scope: c.scope,
              businessName:
                c.scope === "platform"
                  ? "Platform-Wide"
                  : biz?.name || "Business",
              businessCity: biz?.address?.city || "",
              title: c.title,
              description: c.description || "",
              discountType: c.discountType,
              discountValue: c.discountValue,
              maxDiscountAmount: c.maxDiscountAmount,
              minOrderAmount: c.minOrderAmount,
              applicableTo: c.applicableTo,
              usageLimitTotal: c.usageLimitTotal,
              usageLimitPerUser: c.usageLimitPerUser,
              usedCount: c.usedCount,
              totalDiscountGiven: savingsMap.get(c._id.toString()) ?? 0,
              expiresAt: c.expiresAt,
              isPublic: c.isPublic,
              isActive: c.isActive,
              createdAt: c.createdAt,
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
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;

    const body = await request.json();
    const parsed = createPlatformCouponSchema.parse(body);

    if (parsed.discountType === "percent" && parsed.discountValue > 90) {
      return fail("Percentage discount cannot exceed 90%.", 400);
    }

    const expiresAt = parsed.expiresAt
      ? new Date(`${parsed.expiresAt}T23:59:59.999Z`)
      : null;

    if (expiresAt && Number.isNaN(expiresAt.getTime())) {
      return fail("Invalid expiry date.", 400);
    }

    const normalizedCode = parsed.code.toUpperCase();

    const coupon = await Coupon.create({
      code: normalizedCode,
      scope: "platform",
      businessId: null,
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

    await recordAuditLog({
      actor: guard.actor,
      action: "PLATFORM_COUPON_CREATED",
      targetCollection: "coupons",
      targetId: coupon._id.toString(),
      summary: `Created platform-wide promo code ${coupon.code} (${
        coupon.discountType === "percent"
          ? `${coupon.discountValue}% off`
          : `₹${coupon.discountValue} flat off`
      })`,
      changes: {
        code: coupon.code,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        applicableTo: coupon.applicableTo,
      },
      ipAddress: guard.ipAddress,
    });

    return ok(
      {
        message: `Platform-wide promo code "${coupon.code}" published!`,
        couponId: coupon._id.toString(),
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
