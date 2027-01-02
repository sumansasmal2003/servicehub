import mongoose from "mongoose";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-guard";
import { recordAuditLog } from "@/lib/audit";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Coupon } from "@/models/Coupon";

const patchCouponSchema = z.object({
  isActive: z.boolean().optional(),
  isPublic: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ couponId: string }> }
) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;

    const { couponId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(couponId)) {
      return fail("Invalid coupon ID.", 400);
    }

    const parsed = patchCouponSchema.parse(await request.json());
    const updates: Record<string, boolean> = {};
    if (parsed.isActive !== undefined) updates.isActive = parsed.isActive;
    if (parsed.isPublic !== undefined) updates.isPublic = parsed.isPublic;

    if (Object.keys(updates).length === 0) {
      return fail("No updates provided.", 400);
    }

    const coupon = await Coupon.findByIdAndUpdate(
      couponId,
      { $set: updates },
      { new: true }
    );
    if (!coupon) return fail("Coupon not found.", 404);

    await recordAuditLog({
      actor: guard.actor,
      action: "ADMIN_COUPON_UPDATED",
      targetCollection: "coupons",
      targetId: coupon._id.toString(),
      summary: `Updated ${coupon.scope} coupon ${coupon.code}: ${JSON.stringify(updates)}`,
      changes: updates,
      ipAddress: guard.ipAddress,
    });

    return ok({
      message: `Promo code "${coupon.code}" updated.`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ couponId: string }> }
) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;

    const { couponId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(couponId)) {
      return fail("Invalid coupon ID.", 400);
    }

    const coupon = await Coupon.findById(couponId);
    if (!coupon) return fail("Coupon not found.", 404);

    if (coupon.scope !== "platform") {
      return fail(
        "Business coupons cannot be permanently deleted by Admin—pause them instead.",
        400
      );
    }

    if (coupon.usedCount > 0) {
      return fail(
        "Coupons with past redemptions cannot be deleted. Pause it instead to preserve audit trails.",
        409
      );
    }

    await Coupon.deleteOne({ _id: coupon._id });

    await recordAuditLog({
      actor: guard.actor,
      action: "PLATFORM_COUPON_DELETED",
      targetCollection: "coupons",
      targetId: coupon._id.toString(),
      summary: `Deleted unused platform promo code ${coupon.code}`,
      ipAddress: guard.ipAddress,
    });

    return ok({ message: `Deleted platform promo code "${coupon.code}".` });
  } catch (error) {
    return handleApiError(error);
  }
}
