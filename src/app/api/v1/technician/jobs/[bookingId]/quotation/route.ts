import mongoose from "mongoose";
import { requireTechnician } from "@/lib/technician-guard";
import {
  createBookingQuoteSchema,
  getBookingQuotationContext,
  issueBookingInspectionQuotation,
} from "@/lib/booking-quotation";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Booking } from "@/models/Booking";

async function assertAssignedTechnician(
  bookingId: string,
  userId: string,
  profileIds: string[]
) {
  if (!mongoose.Types.ObjectId.isValid(bookingId)) {
    return { ok: false as const, response: fail("Invalid booking ID.", 400) };
  }

  const booking = await Booking.findById(bookingId)
    .select("_id businessId technicianUserId technicianProfileId status")
    .lean();

  if (!booking) {
    return { ok: false as const, response: fail("Booking not found.", 404) };
  }

  const matchesUser = booking.technicianUserId?.toString() === userId;
  const matchesProfile =
    booking.technicianProfileId &&
    profileIds.includes(booking.technicianProfileId.toString());

  if (!matchesUser && !matchesProfile) {
    return {
      ok: false as const,
      response: fail(
        "Only the assigned technician can issue an on-site quote for this job.",
        403
      ),
    };
  }

  return { ok: true as const, booking };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ bookingId: string }> }
) {
  try {
    const guard = await requireTechnician();
    if (!guard.ok) return guard.response;

    const { bookingId } = await context.params;
    const profileIds = guard.actor.profiles.map((p) => p._id.toString());
    const check = await assertAssignedTechnician(
      bookingId,
      guard.actor.userId,
      profileIds
    );
    if (!check.ok) return check.response;

    const data = await getBookingQuotationContext(bookingId);
    if (!data) return fail("Booking not found.", 404);

    return ok(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ bookingId: string }> }
) {
  try {
    const guard = await requireTechnician();
    if (!guard.ok) return guard.response;

    const { bookingId } = await context.params;
    const profileIds = guard.actor.profiles.map((p) => p._id.toString());
    const check = await assertAssignedTechnician(
      bookingId,
      guard.actor.userId,
      profileIds
    );
    if (!check.ok) return check.response;

    const parsed = createBookingQuoteSchema.parse(await request.json());

    const result = await issueBookingInspectionQuotation({
      bookingId,
      businessId: check.booking.businessId,
      issuedByRole: "technician",
      issuedByUserId: guard.actor.userId,
      issuedByName: guard.actor.name,
      input: parsed,
    });

    if (!result.ok) {
      return fail(result.message, result.status);
    }

    return ok(
      {
        message: result.message,
        emailSent: result.emailSent,
        quotation: result.quotation,
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
