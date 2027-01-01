import mongoose from "mongoose";
import { z } from "zod";
import { requireOwnedBusiness } from "@/lib/business-guard";
import { evaluateBusinessDispatchGate } from "@/lib/booking-gates";
import {
  runBookingOfferSlaSweep,
  sendBookingOfferToTechnician,
} from "@/lib/booking-sla";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Booking } from "@/models/Booking";

const dispatchSchema = z.object({
  action: z.enum(["confirm", "send_offer", "cancel"]),
  technicianProfileId: z.string().trim().optional(),
  cancellationReason: z.string().trim().max(500).optional().default(""),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ businessId: string; bookingId: string }> }
) {
  try {
    const { businessId, bookingId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    if (!mongoose.Types.ObjectId.isValid(bookingId)) {
      return fail("Invalid booking ID.", 400);
    }

    await runBookingOfferSlaSweep({ bookingId });

    const body = await request.json();
    const parsed = dispatchSchema.parse(body);

    const booking = await Booking.findOne({
      _id: bookingId,
      businessId: guard.business._id,
    });

    if (!booking) {
      return fail("Booking not found.", 404);
    }

    if (booking.status === "completed" || booking.status === "cancelled") {
      return fail(`Cannot modify a ${booking.status} booking.`, 400);
    }

    if (parsed.action === "cancel") {
      if (booking.status === "in_progress") {
        return fail("Cannot cancel a job that is already in progress.", 400);
      }
      booking.status = "cancelled";
      booking.cancelledBy = "business";
      booking.cancellationReason =
        parsed.cancellationReason || "Cancelled by service provider.";
      booking.offerExpiresAt = null;
      booking.offerSentWhileOnline = false;
      await booking.save();
      return ok({ message: "Booking cancelled." });
    }

    // Enforce quote-based booking gate before approving or assigning a technician
    const dispatchGate = await evaluateBusinessDispatchGate(booking);
    if (parsed.action === "confirm" && !dispatchGate.canApprove) {
      return fail(dispatchGate.reason, 409);
    }
    if (parsed.action === "send_offer" && !dispatchGate.canAssignTechnician) {
      return fail(dispatchGate.reason, 409);
    }

    if (parsed.action === "confirm") {
      if (booking.status !== "pending") {
        return fail("Only pending bookings can be confirmed.", 400);
      }
      booking.status = "confirmed";
      await booking.save();
      return ok({
        message: "Booking confirmed. Ready to dispatch a technician.",
      });
    }

    // action === "send_offer"
    if (
      !parsed.technicianProfileId ||
      !mongoose.Types.ObjectId.isValid(parsed.technicianProfileId)
    ) {
      return fail("Select a valid technician to send the job offer.", 400);
    }

    if (booking.status === "in_progress" || booking.status === "en_route") {
      return fail(
        "Cannot reassign while technician is already en route or working.",
        400
      );
    }

    const result = await sendBookingOfferToTechnician({
      bookingId: booking._id,
      technicianProfileId: parsed.technicianProfileId,
      businessName: guard.business.name,
      isAutoReassign: false,
    });

    if (!result.ok) {
      return fail(result.message, result.status);
    }

    return ok({
      message: `Job offer sent to ${result.technicianName}.`,
      technicianPayoutAmount: result.technicianPayoutAmount,
      offerExpiresAt: result.offerExpiresAt,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
