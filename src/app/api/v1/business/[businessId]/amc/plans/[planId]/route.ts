import mongoose from "mongoose";
import { z } from "zod";
import { requireOwnedBusiness } from "@/lib/business-guard";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { AmcPlan } from "@/models/AmcPlan";
import { AmcSubscription } from "@/models/AmcSubscription";

const patchPlanSchema = z.object({
  isActive: z.boolean(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ businessId: string; planId: string }> }
) {
  try {
    const { businessId, planId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    if (!mongoose.Types.ObjectId.isValid(planId)) {
      return fail("Invalid plan ID.", 400);
    }

    const body = await request.json();
    const parsed = patchPlanSchema.parse(body);

    const updated = await AmcPlan.findOneAndUpdate(
      { _id: planId, businessId: guard.business._id },
      { $set: { isActive: parsed.isActive } },
      { new: true }
    );
    if (!updated) return fail("AMC plan not found.", 404);

    return ok({
      message: `AMC plan "${updated.title}" ${updated.isActive ? "activated" : "paused"}.`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ businessId: string; planId: string }> }
) {
  try {
    const { businessId, planId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    if (!mongoose.Types.ObjectId.isValid(planId)) {
      return fail("Invalid plan ID.", 400);
    }

    const hasSubs = await AmcSubscription.exists({
      planId,
      businessId: guard.business._id,
    });
    if (hasSubs) {
      return fail(
        "This plan has active or past subscribers. Pause it instead of deleting.",
        409
      );
    }

    const deleted = await AmcPlan.findOneAndDelete({
      _id: planId,
      businessId: guard.business._id,
    });
    if (!deleted) return fail("AMC plan not found.", 404);

    return ok({ message: `Deleted AMC plan "${deleted.title}".` });
  } catch (error) {
    return handleApiError(error);
  }
}
