import mongoose from "mongoose";
import { z } from "zod";
import { requireCustomer } from "@/lib/customer-guard";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Booking } from "@/models/Booking";

const cancelSchema = z.object({
  action: z.literal("cancel"),
  reason: z
    .string()
    .trim()
    .max(500)
    .optional()
    .default("Cancelled by customer."),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ bookingId: string }> }
) {
  try {
    const guard = await requireCustomer();
    if (!guard.ok) return guard.response;

    const { bookingId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(bookingId)) {
      return fail("Invalid booking ID.", 400);
    }

    const body = await request.json();
    const parsed = cancelSchema.parse(body);

    const booking = await Booking.findOne({
      _id: bookingId,
      customerId: guard.actor.userId,
    });

    if (!booking) {
      return fail("Booking not found.", 404);
    }

    if (
      booking.status === "in_progress" ||
      booking.status === "completed" ||
      booking.status === "cancelled"
    ) {
      return fail(
        `Cannot cancel a booking that is already ${booking.status.replace("_", " ")}.`,
        400
      );
    }

    booking.status = "cancelled";
    booking.cancelledBy = "customer";
    booking.cancellationReason = parsed.reason;
    booking.offerExpiresAt = null;
    booking.offerSentWhileOnline = false;
    await booking.save();

    return ok({ message: "Booking cancelled successfully." });
  } catch (error) {
    return handleApiError(error);
  }
}
