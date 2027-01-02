import { randomBytes, randomInt } from "crypto";
import mongoose from "mongoose";
import {
  computeBookingWarrantyStatus,
  computeProductWarrantyStatus,
  WARRANTY_REVISIT_SLA_HOURS,
} from "@/lib/warranty-utils";
import {
  findNextEligibleOnlineTechnician,
  isProfileSlaSuspended,
  isTechnicianOnlineStatus,
  sendBookingOfferToTechnician,
} from "@/lib/booking-sla";
import { sendEmail } from "@/lib/mailer";
import { notifyUsers, type NotifyPayload } from "@/lib/notifications";
import { Booking } from "@/models/Booking";
import { Business } from "@/models/Business";
import { Order } from "@/models/Order";
import { Product } from "@/models/Product";
import { TechnicianProfile } from "@/models/TechnicianProfile";
import {
  WarrantyClaim,
  type WarrantyIssueCategory,
} from "@/models/WarrantyClaim";

export interface CreateWarrantyClaimParams {
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  sourceType: "booking" | "order";
  sourceId: string;
  productId?: string;
  issueCategory: WarrantyIssueCategory;
  issueDescription: string;
  preferredDate?: string;
  preferredSlot?: string;
}

function defaultNextDayDate(): string {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export async function createCustomerWarrantyClaim(
  params: CreateWarrantyClaimParams
) {
  if (!mongoose.Types.ObjectId.isValid(params.sourceId)) {
    return {
      ok: false as const,
      status: 400,
      message: "Invalid booking or order reference.",
    };
  }

  const now = new Date();
  const slaResponseDueAt = new Date(
    now.getTime() + WARRANTY_REVISIT_SLA_HOURS * 60 * 60 * 1000
  );
  const dateTag = now.toISOString().slice(2, 10).replace(/-/g, "");
  const claimNumber = `WCL-${dateTag}-${randomBytes(2)
    .toString("hex")
    .toUpperCase()}`;

  // =========================================================================
  // BRANCH A: SERVICE BOOKING -> SPAWN LINKED ₹0 RE-VISIT BOOKING
  // =========================================================================
  if (params.sourceType === "booking") {
    const parentBooking = await Booking.findOne({
      _id: params.sourceId,
      customerId: params.customerId,
    }).lean();

    if (!parentBooking) {
      return { ok: false as const, status: 404, message: "Booking not found." };
    }

    if (parentBooking.isWarrantyRevisit) {
      return {
        ok: false as const,
        status: 400,
        message:
          "Warranty claims must be raised against the original paid service booking.",
      };
    }

    if (parentBooking.status !== "completed") {
      return {
        ok: false as const,
        status: 400,
        message: "Warranty claims unlock once a service booking is completed.",
      };
    }

    const warranty = computeBookingWarrantyStatus(
      parentBooking.completedAt || parentBooking.updatedAt,
      parentBooking.serviceSnapshot?.warrantyDays,
      now
    );

    if (!warranty.hasWarranty || !warranty.isActive || !warranty.expiresAt) {
      return {
        ok: false as const,
        status: 400,
        message:
          "This booking does not have an active warranty period remaining.",
      };
    }

    const openClaim = await WarrantyClaim.findOne({
      sourceType: "booking",
      sourceId: parentBooking._id,
      status: { $in: ["open", "revisit_scheduled"] },
    })
      .select("claimNumber revisitBookingNumber")
      .lean();

    if (openClaim) {
      return {
        ok: false as const,
        status: 409,
        message: `Warranty claim ${openClaim.claimNumber} is already active${
          openClaim.revisitBookingNumber
            ? ` (₹0 Re-Visit ${openClaim.revisitBookingNumber})`
            : ""
        }.`,
      };
    }

    const business = await Business.findById(parentBooking.businessId)
      .select("_id name ownerId contactEmail")
      .lean();
    if (!business) {
      return {
        ok: false as const,
        status: 404,
        message: "Original service provider was not found.",
      };
    }

    const claimId = new mongoose.Types.ObjectId();
    const revisitBookingId = new mongoose.Types.ObjectId();
    const revisitBookingNumber = `WRV-${dateTag}-${randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;

    const scheduledDate = params.preferredDate || defaultNextDayDate();
    const scheduledSlot =
      params.preferredSlot || parentBooking.scheduledSlot || "10:00 AM - 12:00 PM";

    const startOtp = String(randomInt(1000, 10000));
    const completionOtp = String(randomInt(1000, 10000));

    // Spawn linked ₹0 Re-Visit Booking (0% platform commission — never double-charged)
    await Booking.create({
      _id: revisitBookingId,
      bookingNumber: revisitBookingNumber,
      customerId: parentBooking.customerId,
      businessId: parentBooking.businessId,
      sectorId: parentBooking.sectorId,
      serviceId: parentBooking.serviceId,
      serviceSnapshot: {
        title: `[Warranty Re-Visit] ${parentBooking.serviceSnapshot.title}`,
        pricingType: "fixed",
        basePrice: 0,
        durationMins: parentBooking.serviceSnapshot.durationMins || 60,
        warrantyDays: 0,
      },
      scheduledDate,
      scheduledSlot,
      address: parentBooking.address,
      customerPhone: parentBooking.customerPhone || params.customerPhone,
      customerNotes: `[WARRANTY CLAIM ${claimNumber} for ${parentBooking.bookingNumber}] ${params.issueDescription}`,
      couponCode: "",
      pricing: {
        serviceAmount: 0,
        taxAmount: 0,
        couponDiscount: 0,
        referralCreditUsed: 0,
        totalAmount: 0,
        platformCommissionRate: 0,
        platformCommissionAmount: 0,
        technicianPayoutAmount: 0,
        businessNetAmount: 0,
      },
      paymentStatus: "paid",
      status: "confirmed",
      startOtp,
      completionOtp,
      isWarrantyRevisit: true,
      parentBookingId: parentBooking._id,
      warrantyClaimId: claimId,
      slaPriority: "warranty_urgent",
    });

        let claim;
    try {
      claim = await WarrantyClaim.create({
        _id: claimId,
        claimNumber,
        sourceType: "booking",
        sourceId: parentBooking._id,
        sourceReference: parentBooking.bookingNumber,
        itemTitle: parentBooking.serviceSnapshot.title,
        customerId: parentBooking.customerId,
        businessId: parentBooking.businessId,
        warrantyPeriodLabel: warranty.periodLabel,
        warrantyExpiresAt: new Date(warranty.expiresAt),
        remainingDaysAtClaim: warranty.remainingDays,
        issueCategory: params.issueCategory,
        issueDescription: params.issueDescription,
        preferredDate: scheduledDate,
        preferredSlot: scheduledSlot,
        revisitBookingId,
        revisitBookingNumber,
        resolutionType: "revisit_service",
        status: "revisit_scheduled",
        slaResponseDueAt,
      });
    } catch (err) {
      await Booking.deleteOne({ _id: revisitBookingId }).catch(() => {});
      throw err;
    }


    // Attempt immediate urgent dispatch under tighter 10-min SLA (prefer original tech if online)
    let autoDispatchedTechName = "";
    try {
      let targetTechId: mongoose.Types.ObjectId | null = null;

      if (parentBooking.technicianProfileId) {
        const origTech = await TechnicianProfile.findById(
          parentBooking.technicianProfileId
        )
          .select("_id isActive availabilityStatus isSlaSuspended slaSuspendedUntil")
          .lean();

        if (
          origTech &&
          origTech.isActive &&
          isTechnicianOnlineStatus(origTech.availabilityStatus) &&
          !isProfileSlaSuspended(origTech)
        ) {
          targetTechId = origTech._id;
        }
      }

      if (!targetTechId) {
        const nextTech = await findNextEligibleOnlineTechnician({
          businessId: parentBooking.businessId,
          excludeProfileIds: [],
        });
        if (nextTech) targetTechId = nextTech._id;
      }

      if (targetTechId) {
        const offerRes = await sendBookingOfferToTechnician({
          bookingId: revisitBookingId,
          technicianProfileId: targetTechId,
          businessName: business.name,
        });
        if (offerRes.ok) {
          autoDispatchedTechName = offerRes.technicianName;
        }
      }
    } catch {
      // Fallback safely: stays "confirmed" for business manual dispatch within 4h SLA
    }

    const alerts: NotifyPayload[] = [];
    if (business.ownerId) {
      alerts.push({
        recipientUserId: business.ownerId,
        portal: "business",
        businessId: business._id,
        category: "booking",
        title: `URGENT Warranty Re-Visit · ${revisitBookingNumber}`,
        message: `${params.customerName} filed warranty claim ${claimNumber} on ${parentBooking.bookingNumber} (${warranty.remainingDays}d left). ₹0 re-visit spawned${
          autoDispatchedTechName
            ? ` and offered to ${autoDispatchedTechName} (10m SLA)`
            : ` — dispatch a technician within ${WARRANTY_REVISIT_SLA_HOURS}h`
        }.`,
        href: `/business/${business._id.toString()}/warranty`,
      });
    }

    await Promise.allSettled([
      notifyUsers(alerts),
      sendEmail({
        to: params.customerEmail,
        subject: `₹0 Warranty Re-Visit Scheduled: ${revisitBookingNumber} (${claimNumber})`,
        heading: `Warranty Claim Approved · ₹0 Re-Visit Ticket`,
        bodyHtml: `
          <p>Hi ${params.customerName},</p>
          <p>Your warranty claim <strong>${claimNumber}</strong> for <strong>${parentBooking.serviceSnapshot.title}</strong> (${parentBooking.bookingNumber}) has been logged.</p>
          <div style="margin: 16px 0; padding: 14px; background: #f5f6f2; border-left: 4px solid #09090b;">
            <p style="margin: 0 0 6px;"><strong>Linked ₹0 Re-Visit Booking:</strong> ${revisitBookingNumber}</p>
            <p style="margin: 0 0 6px;"><strong>Charges:</strong> ₹0 (Covered under ${warranty.periodLabel})</p>
            <p style="margin: 0 0 6px;"><strong>Schedule:</strong> ${scheduledDate} · ${scheduledSlot}</p>
            <p style="margin: 0;"><strong>Start OTP:</strong> <strong style="letter-spacing:0.2em;">${startOtp}</strong></p>
          </div>
          <p>${
            autoDispatchedTechName
              ? `Priority dispatch offer has already been sent to ${autoDispatchedTechName} under our 10-minute warranty SLA.`
              : `${business.name} has been alerted under our ${WARRANTY_REVISIT_SLA_HOURS}-hour warranty SLA to assign a technician.`
          }</p>
        `,
      }),
      business.contactEmail
        ? sendEmail({
            to: business.contactEmail,
            subject: `[${WARRANTY_REVISIT_SLA_HOURS}h SLA] Warranty ₹0 Re-Visit ${revisitBookingNumber} (${claimNumber})`,
            heading: `Priority Warranty Re-Visit for ${business.name}`,
            bodyHtml: `
              <p>Customer <strong>${params.customerName}</strong> raised a warranty claim on completed booking <strong>${parentBooking.bookingNumber}</strong>.</p>
              <div style="margin: 16px 0; padding: 14px; background: #fffbeb; border-left: 4px solid #d97706;">
                <p style="margin: 0 0 6px;"><strong>Claim #:</strong> ${claimNumber}</p>
                <p style="margin: 0 0 6px;"><strong>₹0 Re-Visit Ticket:</strong> ${revisitBookingNumber} (0% platform commission)</p>
                <p style="margin: 0 0 6px;"><strong>Issue:</strong> ${params.issueDescription}</p>
                <p style="margin: 0;"><strong>SLA Deadline:</strong> ${slaResponseDueAt.toLocaleString("en-IN")}</p>
              </div>
            `,
          })
        : Promise.resolve(),
    ]);

    return {
      ok: true as const,
      claimId: claim._id.toString(),
      claimNumber,
      revisitBookingId: revisitBookingId.toString(),
      revisitBookingNumber,
      message: autoDispatchedTechName
        ? `₹0 Re-Visit ${revisitBookingNumber} created under warranty (${claimNumber}) and offered to ${autoDispatchedTechName} (10-min priority SLA).`
        : `₹0 Re-Visit ${revisitBookingNumber} created under warranty (${claimNumber}). ${business.name} has been alerted under a ${WARRANTY_REVISIT_SLA_HOURS}-hour priority SLA.`,
    };
  }

  // =========================================================================
  // BRANCH B: DELIVERED PRODUCT ORDER -> REPLACEMENT / REPAIR WARRANTY TICKET
  // =========================================================================
  const order = await Order.findOne({
    _id: params.sourceId,
    customerId: params.customerId,
  }).lean();

  if (!order) {
    return { ok: false as const, status: 404, message: "Order not found." };
  }

  if (order.fulfillmentStatus !== "delivered") {
    return {
      ok: false as const,
      status: 400,
      message: "Product warranty claims unlock once the order is delivered.",
    };
  }

  const targetItem = params.productId
    ? order.items.find((i) => i.productId.toString() === params.productId)
    : order.items[0];

  if (!targetItem) {
    return {
      ok: false as const,
      status: 404,
      message: "Selected product item was not found in this order.",
    };
  }

  let warrantyMonths = Number(targetItem.warrantyMonths || 0);
  if (warrantyMonths <= 0) {
    const prod = await Product.findById(targetItem.productId)
      .select("warrantyMonths")
      .lean();
    warrantyMonths = Number(
      (prod as { warrantyMonths?: number } | null)?.warrantyMonths || 0
    );
  }

  const warranty = computeProductWarrantyStatus(
    order.deliveredAt || order.updatedAt,
    warrantyMonths,
    now
  );

  if (!warranty.hasWarranty || !warranty.isActive || !warranty.expiresAt) {
    return {
      ok: false as const,
      status: 400,
      message: `"${targetItem.title}" does not have an active product warranty remaining.`,
    };
  }

  const openOrderClaim = await WarrantyClaim.findOne({
    sourceType: "order",
    sourceId: order._id,
    productId: targetItem.productId,
    status: {
      $in: ["open", "replacement_approved", "replacement_dispatched"],
    },
  })
    .select("claimNumber status")
    .lean();

  if (openOrderClaim) {
    return {
      ok: false as const,
      status: 409,
      message: `Warranty ticket ${openOrderClaim.claimNumber} is already active for "${targetItem.title}".`,
    };
  }

  const business = await Business.findById(order.businessId)
    .select("_id name ownerId contactEmail")
    .lean();
  if (!business) {
    return {
      ok: false as const,
      status: 404,
      message: "Original seller was not found.",
    };
  }

  const claim = await WarrantyClaim.create({
    claimNumber,
    sourceType: "order",
    sourceId: order._id,
    sourceReference: order.orderNumber,
    productId: targetItem.productId,
    itemTitle: targetItem.title,
    customerId: order.customerId,
    businessId: order.businessId,
    warrantyPeriodLabel: warranty.periodLabel,
    warrantyExpiresAt: new Date(warranty.expiresAt),
    remainingDaysAtClaim: warranty.remainingDays,
    issueCategory: params.issueCategory,
    issueDescription: params.issueDescription,
    resolutionType: "product_replacement",
    status: "open",
    slaResponseDueAt,
  });

  await Promise.allSettled([
    business.ownerId
      ? notifyUsers([
          {
            recipientUserId: business.ownerId,
            portal: "business",
            businessId: business._id,
            category: "order",
            title: `Product Warranty Claim · ${claimNumber}`,
            message: `${params.customerName} claimed ${warranty.periodLabel} replacement for "${targetItem.title}" (${order.orderNumber}). Respond within ${WARRANTY_REVISIT_SLA_HOURS}h.`,
            href: `/business/${business._id.toString()}/warranty`,
          },
        ])
      : Promise.resolve(),
    sendEmail({
      to: params.customerEmail,
      subject: `Product Warranty Ticket Opened: ${claimNumber} (${order.orderNumber})`,
      heading: `Warranty Replacement Ticket ${claimNumber}`,
      bodyHtml: `
        <p>Hi ${params.customerName},</p>
        <p>Your warranty replacement ticket <strong>${claimNumber}</strong> for <strong>${targetItem.title}</strong> (${order.orderNumber}) has been sent to <strong>${business.name}</strong>.</p>
        <p><strong>Priority SLA:</strong> Seller response expected within ${WARRANTY_REVISIT_SLA_HOURS} hours. No charges apply under your active ${warranty.periodLabel}.</p>
      `,
    }),
    business.contactEmail
      ? sendEmail({
          to: business.contactEmail,
          subject: `[${WARRANTY_REVISIT_SLA_HOURS}h SLA] Product Warranty Claim ${claimNumber}`,
          heading: `Product Warranty Replacement Request`,
          bodyHtml: `
            <p><strong>${params.customerName}</strong> filed warranty ticket <strong>${claimNumber}</strong> for <strong>${targetItem.title}</strong> (Order ${order.orderNumber}).</p>
            <p><strong>Issue:</strong> ${params.issueDescription}</p>
            <p>Open Business Hub → Warranty Claims to approve replacement or schedule pickup.</p>
          `,
        })
      : Promise.resolve(),
  ]);

  return {
    ok: true as const,
    claimId: claim._id.toString(),
    claimNumber,
    revisitBookingId: null,
    revisitBookingNumber: "",
    message: `Product warranty ticket ${claimNumber} submitted for "${targetItem.title}". ${business.name} has been alerted under a ${WARRANTY_REVISIT_SLA_HOURS}-hour SLA.`,
  };
}
