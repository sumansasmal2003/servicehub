import { NextResponse } from "next/server";
import { requireOwnedBusiness } from "@/lib/business-guard";
import { getBusinessDispatchGatesForBookings } from "@/lib/booking-gates";
import {
  isProfileSlaSuspended,
  runBookingOfferSlaSweep,
} from "@/lib/booking-sla";
import { handleApiError } from "@/lib/api-response";
import { Booking } from "@/models/Booking";
import { BusinessCustomer } from "@/models/BusinessCustomer";
import { Invoice } from "@/models/Invoice";
import { Quotation } from "@/models/Quotation";
import { TechnicianProfile } from "@/models/TechnicianProfile";
import "@/models/User";

export async function GET(
  request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const { businessId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    await runBookingOfferSlaSweep({ businessId: guard.business._id });

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || "all";

    const query: Record<string, unknown> = { businessId: guard.business._id };
    if (status !== "all") {
      query.status = status;
    }

    const [bookings, techProfiles] = await Promise.all([
      Booking.find(query)
        .populate("customerId", "name email phone")
        .populate("technicianUserId", "name phone")
        .sort({ createdAt: -1 })
        .limit(80)
        .lean(),
      TechnicianProfile.find({
        businessId: guard.business._id,
        isActive: true,
      })
        .populate("userId", "name status")
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const bookingIds = bookings.map((b) => b._id);

    const customerEmails = Array.from(
      new Set(
        bookings
          .map((b) => {
            const c = b.customerId as unknown as { email?: string } | null;
            return c?.email?.trim().toLowerCase() || "";
          })
          .filter(Boolean)
      )
    );

    const customerUserIds = Array.from(
      new Set(
        bookings
          .map((b) => {
            const c = b.customerId as unknown as {
              _id?: { toString(): string };
            } | null;
            return c?._id?.toString() || "";
          })
          .filter(Boolean)
      )
    );

    const [dispatchGateMap, quotations, invoices, crmDocs] = await Promise.all([
      getBusinessDispatchGatesForBookings(bookings),
      bookingIds.length > 0
        ? Quotation.find({
            businessId: guard.business._id,
            bookingId: { $in: bookingIds },
          })
            .select("bookingId quoteNumber status createdAt")
            .sort({ createdAt: -1 })
            .lean()
        : Promise.resolve([]),
      bookingIds.length > 0
        ? Invoice.find({
            businessId: guard.business._id,
            sourceType: "booking",
            sourceId: { $in: bookingIds },
            status: { $ne: "void" },
          })
            .select("sourceId invoiceNumber status createdAt")
            .sort({ createdAt: -1 })
            .lean()
        : Promise.resolve([]),
      customerEmails.length > 0 || customerUserIds.length > 0
        ? BusinessCustomer.find({
            businessId: guard.business._id,
            $or: [
              ...(customerEmails.length > 0
                ? [{ email: { $in: customerEmails } }]
                : []),
              ...(customerUserIds.length > 0
                ? [{ customerUserId: { $in: customerUserIds } }]
                : []),
            ],
          })
            .select("email customerUserId")
            .lean()
        : Promise.resolve([]),
    ]);

    const quoteByBooking = new Map<
      string,
      { id: string; quoteNumber: string; status: string }
    >();
    for (const q of quotations) {
      const bKey = q.bookingId?.toString();
      if (!bKey) continue;
      const existing = quoteByBooking.get(bKey);
      const isApproved = q.status === "approved" || q.status === "converted";
      if (!existing) {
        quoteByBooking.set(bKey, {
          id: q._id.toString(),
          quoteNumber: q.quoteNumber,
          status: q.status,
        });
      } else if (
        isApproved &&
        existing.status !== "approved" &&
        existing.status !== "converted"
      ) {
        quoteByBooking.set(bKey, {
          id: q._id.toString(),
          quoteNumber: q.quoteNumber,
          status: q.status,
        });
      }
    }

    const invoiceByBooking = new Map<
      string,
      { id: string; invoiceNumber: string; status: string }
    >();
    for (const inv of invoices) {
      const bKey = inv.sourceId?.toString();
      if (!bKey || invoiceByBooking.has(bKey)) continue;
      invoiceByBooking.set(bKey, {
        id: inv._id.toString(),
        invoiceNumber: inv.invoiceNumber,
        status: inv.status,
      });
    }

    const crmByEmail = new Map<string, string>();
    const crmByUserId = new Map<string, string>();
    for (const c of crmDocs) {
      const cid = c._id.toString();
      if (c.email) crmByEmail.set(c.email.trim().toLowerCase(), cid);
      if (c.customerUserId) crmByUserId.set(c.customerUserId.toString(), cid);
    }

    const eligibleTechnicians = techProfiles.filter((t) => {
      const u = t.userId as unknown as { status?: string } | null;
      return u?.status === "active" && !isProfileSlaSuspended(t);
    });

    return NextResponse.json(
      {
        success: true,
        data: {
          bookings: bookings.map((b) => {
            const bId = b._id.toString();
            const cust = b.customerId as unknown as {
              _id?: { toString(): string };
              name?: string;
              email?: string;
              phone?: string;
            } | null;
            const tech = b.technicianUserId as unknown as {
              name?: string;
              phone?: string;
            } | null;

            const custEmail = cust?.email?.trim().toLowerCase() || "";
            const custUid = cust?._id?.toString() || "";

            return {
              id: bId,
              bookingNumber: b.bookingNumber,
              serviceSnapshot: {
                title: b.serviceSnapshot?.title ?? "Service",
                pricingType: b.serviceSnapshot?.pricingType ?? "fixed",
                basePrice: b.serviceSnapshot?.basePrice ?? 0,
              },
              scheduledDate: b.scheduledDate,
              scheduledSlot: b.scheduledSlot,
              address: b.address,
              customerNotes: b.customerNotes || "",
              pricing: {
                totalAmount: b.pricing?.totalAmount ?? 0,
                technicianPayoutAmount: b.pricing?.technicianPayoutAmount ?? 0,
                businessNetAmount: b.pricing?.businessNetAmount ?? 0,
              },
              status: b.status,
              offerStatus: b.offerStatus || "",
              offerSentAt: b.offerSentAt || null,
              offerExpiresAt: b.offerExpiresAt || null,
              offerReassignmentCount: b.offerReassignmentCount || 0,
              offerDeclineReason: b.offerDeclineReason || "",
              technicianProfileId: b.technicianProfileId?.toString() ?? null,
              customer: {
                name: cust?.name ?? "Customer",
                email: cust?.email ?? "",
                phone: b.customerPhone || cust?.phone || "",
              },
              technician: tech
                ? {
                    name: tech.name ?? "Technician",
                    phone: tech.phone ?? "",
                  }
                : null,
              crmCustomerId:
                crmByUserId.get(custUid) ?? crmByEmail.get(custEmail) ?? null,
              linkedQuotation: quoteByBooking.get(bId) ?? null,
              linkedInvoice: invoiceByBooking.get(bId) ?? null,
              dispatchGate: dispatchGateMap.get(bId) ?? {
                isQuoteBased: false,
                canApprove: true,
                canAssignTechnician: true,
                state: "not_required",
                reason: "",
                quoteId: null,
                quoteNumber: null,
                quoteStatus: null,
              },
            };
          }),
          technicians: eligibleTechnicians.map((t) => {
            const u = t.userId as unknown as { name?: string } | null;
            return {
              profileId: t._id.toString(),
              name: u?.name ?? "Technician",
              designation: t.designation || "Technician",
              availabilityStatus: t.availabilityStatus || "available",
              payoutType: t.payoutType,
              payoutValue: t.payoutValue,
              consecutiveMissedOffers: Number(t.consecutiveMissedOffers ?? 0),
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
