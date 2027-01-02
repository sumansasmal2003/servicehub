import { randomBytes, randomInt } from "crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { requireCustomer } from "@/lib/customer-guard";
import { runBookingOfferSlaSweep } from "@/lib/booking-sla";
import { round2 } from "@/lib/billing-math";
import {
  commitCouponAndCredits,
  previewCouponAndCredits,
  rewardReferrerOnFirstPaidCheckout,
} from "@/lib/promo-engine";
import { sendEmail } from "@/lib/mailer";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Booking } from "@/models/Booking";
import { Service } from "@/models/Service";
import { Business } from "@/models/Business";
import { Sector } from "@/models/Sector";
import "@/models/User";
import { Quotation } from "@/models/Quotation";
import { WarrantyClaim } from "@/models/WarrantyClaim";
import { computeBookingWarrantyStatus } from "@/lib/warranty-utils";
import { resolveEffectiveCommissionRate } from "@/lib/monetization-service";
import { attributeSponsoredConversion } from "@/lib/sponsored-tracking";

const createBookingSchema = z.object({
  serviceId: z.string().trim().min(1, "Service is required"),
  scheduledDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Select a valid date (YYYY-MM-DD)"),
  scheduledSlot: z.string().trim().min(3, "Select a time slot").max(60),
  customerPhone: z.string().trim().min(7, "Enter a valid phone number").max(20),
  customerNotes: z.string().trim().max(1000).optional().default(""),
  address: z.object({
    line1: z.string().trim().min(3, "Street address is required"),
    line2: z.string().trim().optional().default(""),
    city: z.string().trim().min(2, "City is required"),
    state: z.string().trim().min(2, "State is required"),
    pincode: z.string().trim().min(4, "Pincode is required").max(12),
  }),
  couponCode: z.string().trim().max(32).optional().default(""),
  applyReferralCredits: z.boolean().optional().default(false),
});

export async function GET(request: Request) {
  try {
    const guard = await requireCustomer();
    if (!guard.ok) return guard.response;

    await runBookingOfferSlaSweep();

    const { searchParams } = new URL(request.url);
    const filterStatus = searchParams.get("status") || "all";

    const query: Record<string, unknown> = { customerId: guard.actor.userId };
    if (filterStatus === "active") {
      query.status = { $nin: ["completed", "cancelled"] };
    } else if (filterStatus === "completed" || filterStatus === "cancelled") {
      query.status = filterStatus;
    }

    const bookings = await Booking.find(query)
      .select("+startOtp +completionOtp")
      .populate("businessId", "name contactPhone contactEmail address")
      .populate("technicianUserId", "name phone")
      .sort({ createdAt: -1 })
      .lean();

    const bookingIds = bookings.map((b) => b._id);
    const [bookingQuotes, bookingClaims] = await Promise.all([
      bookingIds.length > 0
        ? Quotation.find({ bookingId: { $in: bookingIds } })
            .sort({ createdAt: -1 })
            .lean()
        : [],
      bookingIds.length > 0
        ? WarrantyClaim.find({
            sourceType: "booking",
            sourceId: { $in: bookingIds },
          })
            .sort({ createdAt: -1 })
            .lean()
        : [],
    ]);

    const latestClaimByBooking = new Map<string, (typeof bookingClaims)[number]>();
    for (const c of bookingClaims) {
      const key = c.sourceId.toString();
      if (!latestClaimByBooking.has(key)) latestClaimByBooking.set(key, c);
    }

    const latestQuoteByBooking = new Map<string, (typeof bookingQuotes)[number]>();
    for (const q of bookingQuotes) {
      const key = q.bookingId?.toString();
      if (key && !latestQuoteByBooking.has(key)) {
        latestQuoteByBooking.set(key, q);
      }
    }

    return ok({
      customer: {
        name: guard.actor.name,
        email: guard.actor.email,
        phone: guard.actor.phone,
      },
      bookings: bookings.map((b) => {
        const biz = b.businessId as unknown as {
          _id?: { toString(): string };
          name?: string;
          contactPhone?: string;
          contactEmail?: string;
        } | null;
        const tech = b.technicianUserId as unknown as {
          name?: string;
          phone?: string;
        } | null;

        const claim = latestClaimByBooking.get(b._id.toString()) ?? null;
        const warranty =
          b.status === "completed" && !b.isWarrantyRevisit
            ? computeBookingWarrantyStatus(
                b.completedAt || b.updatedAt,
                b.serviceSnapshot?.warrantyDays
              )
            : null;

        const latestQuote = latestQuoteByBooking.get(b._id.toString()) ?? null;

        return {
          id: b._id.toString(),
          bookingNumber: b.bookingNumber,
          serviceSnapshot: b.serviceSnapshot,
          scheduledDate: b.scheduledDate,
          scheduledSlot: b.scheduledSlot,
          address: b.address,
          customerPhone: b.customerPhone,
          customerNotes: b.customerNotes,
          couponCode: b.couponCode || "",
          pricing: b.pricing,
          paymentStatus: b.paymentStatus,
          status: b.status,
          offerStatus: b.offerStatus,
          startOtp: b.startOtp,
          completionOtp: b.completionOtp,
          startedAt: b.startedAt,
          completedAt: b.completedAt,
          technicianNotes: b.technicianNotes || "",
          cancellationReason: b.cancellationReason || "",
          createdAt: b.createdAt,
          business: biz
            ? {
                id: biz._id?.toString() ?? "",
                name: biz.name ?? "Service Provider",
                contactPhone: biz.contactPhone ?? "",
                contactEmail: biz.contactEmail ?? "",
              }
            : null,
          technician:
            tech && b.offerStatus === "accepted"
              ? {
                  name: tech.name ?? "Assigned Technician",
                  phone: tech.phone ?? "",
                }
              : null,
          linkedQuotation: latestQuote
            ? {
                id: latestQuote._id.toString(),
                quoteNumber: latestQuote.quoteNumber,
                title: latestQuote.title,
                lineItems: latestQuote.lineItems,
                subtotal: latestQuote.subtotal,
                discountAmount: latestQuote.discountAmount,
                taxTotal: latestQuote.taxTotal,
                grandTotal: latestQuote.grandTotal,
                couponCode: latestQuote.couponCode || "",
                couponDiscount: Number(latestQuote.couponDiscount || 0),
                referralCreditUsed: Number(latestQuote.referralCreditUsed || 0),
                finalPayableAmount: Number(
                  latestQuote.finalPayableAmount || latestQuote.grandTotal
                ),
                validUntil: latestQuote.validUntil,
                notes: latestQuote.notes || "",
                terms: latestQuote.terms || "",
                status: latestQuote.status,
                issuedByRole: latestQuote.issuedByRole || "business",
                customerFeedback: latestQuote.customerFeedback || "",
                createdAt: latestQuote.createdAt,
              }
            : null,
          isWarrantyRevisit: Boolean(b.isWarrantyRevisit),
          parentBookingId: b.parentBookingId?.toString() ?? null,
          slaPriority: b.slaPriority || "standard",
          warranty,
          warrantyClaim: claim
            ? {
                id: claim._id.toString(),
                claimNumber: claim.claimNumber,
                status: claim.status,
                revisitBookingNumber: claim.revisitBookingNumber,
              }
            : null,
        };
      }),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const guard = await requireCustomer();
    if (!guard.ok) return guard.response;

    const body = await request.json();
    const parsed = createBookingSchema.parse(body);

    if (!mongoose.Types.ObjectId.isValid(parsed.serviceId)) {
      return fail("Invalid service selected.", 400);
    }

    const service = await Service.findOne({
      _id: parsed.serviceId,
      isActive: true,
    });
    if (!service) {
      return fail("This service is no longer available.", 404);
    }

    const business = await Business.findOne({
      _id: service.businessId,
      isActive: true,
      "kyc.status": "approved",
    }).lean();

    if (!business) {
      return fail("The service provider is currently unavailable.", 400);
    }

    if (
      business.servicePincodes.length > 0 &&
      !business.servicePincodes.includes(parsed.address.pincode)
    ) {
      return fail(
        `${business.name} currently serves pincodes: ${business.servicePincodes.join(", ")}.`,
        400
      );
    }

    const sector = await Sector.findById(service.sectorId)
      .select("defaultCommissionRate")
      .lean();

    const isQuoteBased = service.pricingType === "quote";
    if (isQuoteBased && parsed.couponCode) {
      return fail(
        "Promo codes cannot be applied to quote-based bookings until a quotation or invoice is issued.",
        400
      );
    }

    const serviceAmount = isQuoteBased ? 0 : round2(service.basePrice);
    const taxRate = business.taxConfig?.isGstRegistered
      ? business.taxConfig.defaultTaxRate ?? 18
      : 0;
    const taxAmount = round2((serviceAmount * taxRate) / 100);
    const grossTotal = round2(serviceAmount + taxAmount);

    const dateTag = new Date().toISOString().slice(2, 10).replace(/-/g, "");
    const bookingNumber = `BK-${dateTag}-${randomBytes(2).toString("hex").toUpperCase()}`;
    const bookingId = new mongoose.Types.ObjectId();

    let couponCode = "";
    let couponDiscount = 0;
    let referralCreditUsed = 0;
    let totalAmount = grossTotal;

    if (!isQuoteBased && grossTotal > 0) {
      const promo = await previewCouponAndCredits({
        userId: guard.actor.userId,
        targetType: "services",
        businessIds: [business._id.toString()],
        subtotal: serviceAmount,
        grossTotal,
        couponCode: parsed.couponCode,
        applyReferralCredits: parsed.applyReferralCredits,
      });

      if (parsed.couponCode && !promo.validCoupon) {
        return fail(promo.couponError || "Invalid promo code.", 400);
      }

      if (
        (promo.validCoupon && promo.couponDiscount > 0) ||
        promo.referralCreditUsed > 0
      ) {
        const commitRes = await commitCouponAndCredits({
          preview: promo,
          userId: guard.actor.userId,
          targetType: "booking",
          targetId: bookingId,
          orderNumber: bookingNumber,
          businessId: business._id,
        });

        if (!commitRes.ok) {
          return fail(commitRes.message, 409);
        }
      }

      couponCode = promo.validCoupon ? promo.couponCode : "";
      couponDiscount = promo.couponDiscount;
      referralCreditUsed = promo.referralCreditUsed;
      totalAmount = promo.finalPayable;
    }

    const totalDiscount = round2(couponDiscount + referralCreditUsed);
    const commissionRate = resolveEffectiveCommissionRate(
      business,
      sector?.defaultCommissionRate ?? 10
    );
    const commissionBase = round2(Math.max(0, serviceAmount - couponDiscount));
    const platformCommissionAmount = round2(
      (commissionBase * commissionRate) / 100
    );
    const businessNetAmount = round2(
      Math.max(0, totalAmount - platformCommissionAmount)
    );

    const startOtp = String(randomInt(1000, 10000));
    const completionOtp = String(randomInt(1000, 10000));
    const isFullyCoveredByPromos =
      !isQuoteBased && grossTotal > 0 && totalAmount === 0;

    const booking = await Booking.create({
      _id: bookingId,
      bookingNumber,
      customerId: guard.actor.userId,
      businessId: business._id,
      sectorId: service.sectorId,
      serviceId: service._id,
      serviceSnapshot: {
        title: service.title,
        pricingType: service.pricingType,
        basePrice: service.basePrice,
        durationMins: service.durationMins,
        warrantyDays: service.warrantyDays,
      },
      scheduledDate: parsed.scheduledDate,
      scheduledSlot: parsed.scheduledSlot,
      address: parsed.address,
      customerPhone: parsed.customerPhone,
      customerNotes: parsed.customerNotes,
      couponCode,
      pricing: {
        serviceAmount,
        taxAmount,
        couponDiscount,
        referralCreditUsed,
        totalAmount,
        platformCommissionRate: commissionRate,
        platformCommissionAmount,
        technicianPayoutAmount: 0,
        businessNetAmount,
      },
      paymentStatus: isFullyCoveredByPromos ? "paid" : "unpaid",
      status: isFullyCoveredByPromos ? "confirmed" : "pending",
      startOtp,
      completionOtp,
    });

    await Service.updateOne(
      { _id: service._id },
      { $inc: { totalBookings: 1 } }
    );

    const sideEffects: Promise<unknown>[] = [
      sendEmail({
        to: guard.actor.email,
        subject: `Booking Confirmed: ${booking.bookingNumber}`,
        heading: `Your booking ${booking.bookingNumber} is placed`,
        bodyHtml: `
          <p>Hi ${guard.actor.name},</p>
          <p>Your booking for <strong>${service.title}</strong> with <strong>${business.name}</strong> has been received.</p>
          <div style="margin: 16px 0; padding: 14px; background: #f4f4f5; border-left: 4px solid #09090b;">
            <p style="margin: 0 0 6px;"><strong>Schedule:</strong> ${parsed.scheduledDate} · ${parsed.scheduledSlot}</p>
            ${
              totalDiscount > 0
                ? `<p style="margin: 0 0 6px;"><strong>Promo / Credits Saved:</strong> -₹${totalDiscount.toLocaleString("en-IN")}${couponCode ? ` (${couponCode})` : ""}</p>`
                : ""
            }
            <p style="margin: 0 0 6px;"><strong>Total Payable:</strong> ₹${totalAmount.toLocaleString("en-IN")}</p>
            <p style="margin: 0;"><strong>Start OTP (share on arrival):</strong> <strong style="letter-spacing: 0.2em;">${startOtp}</strong></p>
          </div>
          <p>Track live technician assignment and chat anytime from your Customer Portal.</p>
        `,
      }),
      sendEmail({
        to: business.contactEmail,
        subject: `New Service Booking: ${booking.bookingNumber}`,
        heading: `New Booking for ${business.name}`,
        bodyHtml: `
          <p>You have a new booking from <strong>${guard.actor.name}</strong> (${parsed.customerPhone}).</p>
          <div style="margin: 16px 0; padding: 14px; background: #f4f4f5; border-left: 4px solid #09090b;">
            <p style="margin: 0 0 6px;"><strong>Booking:</strong> ${booking.bookingNumber}</p>
            <p style="margin: 0 0 6px;"><strong>Service:</strong> ${service.title}</p>
            <p style="margin: 0 0 6px;"><strong>Schedule:</strong> ${parsed.scheduledDate} · ${parsed.scheduledSlot}</p>
            ${
              totalDiscount > 0
                ? `<p style="margin: 0 0 6px;"><strong>Promo / Credits:</strong> -₹${totalDiscount.toLocaleString("en-IN")}${couponCode ? ` (${couponCode})` : ""}</p>`
                : ""
            }
            <p style="margin: 0 0 6px;"><strong>Total Payable:</strong> ₹${totalAmount.toLocaleString("en-IN")}</p>
            <p style="margin: 0;"><strong>Location:</strong> ${parsed.address.line1}, ${parsed.address.city} (${parsed.address.pincode})</p>
          </div>
          <p>Log in to your Business Panel to confirm and dispatch a technician.</p>
        `,
      }),
      attributeSponsoredConversion({
        customerUserId: guard.actor.userId,
        targetType: "service",
        targetId: service._id,
        revenueAmount: totalAmount,
      }),
    ];

    if (isFullyCoveredByPromos) {
      sideEffects.push(
        rewardReferrerOnFirstPaidCheckout({
          customerUserId: guard.actor.userId,
          referenceType: "booking",
          referenceId: booking.bookingNumber,
        })
      );
    }

    await Promise.allSettled(sideEffects);

    return ok(
      {
        message: `Booking ${booking.bookingNumber} created successfully.`,
        booking: {
          id: booking._id.toString(),
          bookingNumber: booking.bookingNumber,
          startOtp,
          totalAmount,
          couponCode,
          couponDiscount,
          referralCreditUsed,
        },
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
