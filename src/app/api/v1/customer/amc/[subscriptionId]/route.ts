import mongoose from "mongoose";
import { z } from "zod";
import { requireCustomer } from "@/lib/customer-guard";
import { spawnBookingForAmcVisit, todayYmd } from "@/lib/amc-service";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { AmcSubscription } from "@/models/AmcSubscription";

const customerVisitActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("book_visit_now"),
    visitNumber: z.coerce.number().int().min(1),
  }),
  z.object({
    action: z.literal("reschedule_visit"),
    visitNumber: z.coerce.number().int().min(1),
    scheduledDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
    scheduledSlot: z.string().trim().min(3).max(60),
  }),
]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ subscriptionId: string }> }
) {
  try {
    const guard = await requireCustomer();
    if (!guard.ok) return guard.response;

    const { subscriptionId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(subscriptionId)) {
      return fail("Invalid subscription ID.", 400);
    }

    const body = await request.json();
    const parsed = customerVisitActionSchema.parse(body);

    const sub = await AmcSubscription.findOne({
      _id: subscriptionId,
      customerId: guard.actor.userId,
    });
    if (!sub) return fail("AMC subscription not found.", 404);
    if (sub.status !== "active") {
      return fail(`Contract is currently ${sub.status}.`, 400);
    }

    if (parsed.action === "book_visit_now") {
      const res = await spawnBookingForAmcVisit(sub._id, parsed.visitNumber);
      if (!res.created) {
        return fail(res.reason || "Could not schedule visit.", 400);
      }
      return ok({
        message: `Booked AMC Visit #${parsed.visitNumber} (${res.bookingNumber})! Track it in My Bookings.`,
        bookingNumber: res.bookingNumber,
      });
    }

    if (parsed.scheduledDate < todayYmd()) {
      return fail("Select today or a future date.", 400);
    }

    const visit = sub.visits.find((v) => v.visitNumber === parsed.visitNumber);
    if (!visit || visit.status !== "upcoming") {
      return fail("Only upcoming unbooked visits can be rescheduled.", 400);
    }

    visit.scheduledDate = parsed.scheduledDate;
    visit.scheduledSlot = parsed.scheduledSlot;
    await sub.save();

    return ok({
      message: `Rescheduled Visit #${visit.visitNumber} to ${visit.scheduledDate} (${visit.scheduledSlot}).`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
