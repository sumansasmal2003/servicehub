import mongoose from "mongoose";
import { z } from "zod";
import { requireOwnedBusiness } from "@/lib/business-guard";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Coupon } from "@/models/Coupon";

const patchSchema = z.object({
  isActive: z.boolean(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ businessId: string; couponId: string }> }
) {
  try {
    const { businessId, couponId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    if (!mongoose.Types.ObjectId.isValid(couponId)) {
      return fail("Invalid coupon ID.", 400);
    }

    const parsed = patchSchema.parse(await request.json());

    const updated = await Coupon.findOneAndUpdate(
      { _id: couponId, businessId: guard.business._id },
      { $set: { isActive: parsed.isActive } },
      { new: true }
    );

    if (!updated) return fail("Coupon not found.", 404);

    return ok({
      message: `Promo code "${updated.code}" ${updated.isActive ? "activated" : "paused"}.`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ businessId: string; couponId: string }> }
) {
  try {
    const { businessId, couponId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    if (!mongoose.Types.ObjectId.isValid(couponId)) {
      return fail("Invalid coupon ID.", 400);
    }

    const existing = await Coupon.findOne({
      _id: couponId,
      businessId: guard.business._id,
    });
    if (!existing) return fail("Coupon not found.", 404);

    if (existing.usedCount > 0) {
      return fail(
        "Coupons with past redemptions cannot be deleted. Pause it instead to keep billing audit logs intact.",
        409
      );
    }

    await Coupon.deleteOne({ _id: existing._id });
    return ok({ message: `Deleted promo code "${existing.code}".` });
  } catch (error) {
    return handleApiError(error);
  }
}
