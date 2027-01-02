import mongoose from "mongoose";
import { requireOwnedBusiness } from "@/lib/business-guard";
import {
  createBookingQuoteSchema,
  getBookingQuotationContext,
  issueBookingInspectionQuotation,
} from "@/lib/booking-quotation";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Booking } from "@/models/Booking";

export async function GET(
  _request: Request,
  context: { params: Promise<{ businessId: string; bookingId: string }> }
) {
  try {
    const { businessId, bookingId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    if (!mongoose.Types.ObjectId.isValid(bookingId)) {
      return fail("Invalid booking ID.", 400);
    }

    const exists = await Booking.exists({
      _id: bookingId,
      businessId: guard.business._id,
    });
    if (!exists) return fail("Booking not found.", 404);

    const data = await getBookingQuotationContext(bookingId);
    return ok(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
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

    const parsed = createBookingQuoteSchema.parse(await request.json());

    const result = await issueBookingInspectionQuotation({
      bookingId,
      businessId: guard.business._id,
      issuedByRole: "business",
      issuedByUserId: guard.actor.userId,
      issuedByName: guard.business.name,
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
