import { requireTechnician } from "@/lib/technician-guard";
import { getStartGatesForBookings } from "@/lib/booking-gates";
import { runBookingOfferSlaSweep } from "@/lib/booking-sla";
import { ok, handleApiError } from "@/lib/api-response";
import { Booking } from "@/models/Booking";
import "@/models/Business";
import "@/models/User";

export async function GET(request: Request) {
  try {
    const guard = await requireTechnician();
    if (!guard.ok) return guard.response;

    await runBookingOfferSlaSweep();

    const { searchParams } = new URL(request.url);
    const tab = searchParams.get("tab") || "all";

    const filter: Record<string, unknown> = {
      technicianUserId: guard.actor.userId,
    };

    if (tab === "offers") {
      filter.status = "offer_sent";
      filter.offerStatus = "pending";
    } else if (tab === "active") {
      filter.status = { $in: ["assigned", "en_route", "in_progress"] };
    } else if (tab === "completed") {
      filter.status = "completed";
    }

    const bookings = await Booking.find(filter)
      .populate("businessId", "name contactPhone")
      .populate("customerId", "name phone")
      .sort({ createdAt: -1 })
      .lean();

    const gateMap = await getStartGatesForBookings(bookings);

    return ok({
      jobs: bookings.map((b) => {
        const biz = b.businessId as unknown as {
          name?: string;
          contactPhone?: string;
        } | null;
        const customer = b.customerId as unknown as {
          name?: string;
          phone?: string;
        } | null;

        const isPendingOffer =
          b.status === "offer_sent" && b.offerStatus === "pending";

        const startGate = gateMap.get(b._id.toString()) ?? {
          canStart: true,
          reason: "",
          quoteNumber: null,
          quoteStatus: null,
        };

        return {
          id: b._id.toString(),
          bookingNumber: b.bookingNumber,
          serviceSnapshot: b.serviceSnapshot,
          scheduledDate: b.scheduledDate,
          scheduledSlot: b.scheduledSlot,
          status: b.status,
          offerStatus: b.offerStatus,
          offerSentAt: b.offerSentAt,
          offerExpiresAt: b.offerExpiresAt || null,
          offerSentWhileOnline: Boolean(b.offerSentWhileOnline),
          estimatedPayout: b.pricing.technicianPayoutAmount,
          totalJobAmount: b.pricing.totalAmount,
          paymentStatus: b.paymentStatus,
          startedAt: b.startedAt,
          completedAt: b.completedAt,
          technicianNotes: b.technicianNotes || "",
          customerNotes: b.customerNotes || "",
          startGate,
          business: {
            name: biz?.name ?? "Business",
            contactPhone: biz?.contactPhone ?? "",
          },
          customer: isPendingOffer
            ? {
                name: "Revealed after accepting",
                phone: "",
              }
            : {
                name: customer?.name ?? "Customer",
                phone: b.customerPhone || customer?.phone || "",
              },
          address: isPendingOffer
            ? {
                line1: "Exact address revealed upon acceptance",
                city: b.address.city,
                state: b.address.state,
                pincode: b.address.pincode,
              }
            : b.address,
        };
      }),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
