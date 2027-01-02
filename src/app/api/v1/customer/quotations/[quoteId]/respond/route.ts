import mongoose from "mongoose";
import { z } from "zod";
import { requireCustomer } from "@/lib/customer-guard";
import { round2 } from "@/lib/billing-math";
import { normalizePhone } from "@/lib/portal";
import {
  commitCouponAndCredits,
  previewCouponAndCredits,
} from "@/lib/promo-engine";
import { sendEmail } from "@/lib/mailer";
import { notifyUser } from "@/lib/notifications";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Quotation } from "@/models/Quotation";
import { Business } from "@/models/Business";
import { Booking } from "@/models/Booking";
import { TechnicianProfile } from "@/models/TechnicianProfile";
import { User } from "@/models/User";

const customerRespondSchema = z.object({
  decision: z.enum(["approved", "rejected", "revision_requested"]),
  feedback: z.string().trim().max(800).optional().default(""),
  couponCode: z.string().trim().max(40).optional().default(""),
  applyReferralCredits: z.boolean().optional().default(false),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ quoteId: string }> }
) {
  try {
    const guard = await requireCustomer();
    if (!guard.ok) return guard.response;

    const { quoteId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(quoteId)) {
      return fail("Invalid quotation ID.", 400);
    }

    const body = await request.json();
    const parsed = customerRespondSchema.parse(body);

    const userObjectId = new mongoose.Types.ObjectId(guard.actor.userId);
    const normPhone = normalizePhone(guard.actor.phone);

    const quotation = await Quotation.findOne({
      _id: quoteId,
      $or: [
        { customerUserId: userObjectId },
        { "customerSnapshot.email": guard.actor.email.trim().toLowerCase() },
        ...(normPhone ? [{ "customerSnapshot.phone": normPhone }] : []),
      ],
    });

    if (!quotation) return fail("Quotation not found.", 404);

    if (quotation.status === "converted") {
      return fail(
        "This quotation has already been converted to an invoice.",
        400
      );
    }

    // Idempotent guard: never double-redeem coupons/credits if customer clicks Approve twice
    if (quotation.status === "approved" && parsed.decision === "approved") {
      const existingPayable = round2(
        Number(quotation.finalPayableAmount || quotation.grandTotal)
      );
      return ok({
        message: "Quotation is already approved.",
        status: quotation.status,
        alreadyApproved: true,
        quotationId: quotation._id.toString(),
        quoteNumber: quotation.quoteNumber,
        bookingId: quotation.bookingId?.toString() ?? null,
        grossTotal: quotation.grandTotal,
        couponCode: quotation.couponCode || "",
        couponDiscount: Number(quotation.couponDiscount || 0),
        referralCreditUsed: Number(quotation.referralCreditUsed || 0),
        finalPayableAmount: existingPayable,
        readyForOnlinePayment: Boolean(
          quotation.bookingId && existingPayable > 0
        ),
      });
    }

    if (
      (parsed.decision === "rejected" ||
        parsed.decision === "revision_requested") &&
      parsed.feedback.length < 3
    ) {
      return fail("Please include a brief note explaining your decision.", 400);
    }

    const linkedBooking = quotation.bookingId
      ? await Booking.findById(quotation.bookingId)
      : null;

    const netServiceBeforePromo = round2(
      Math.max(0, quotation.subtotal - quotation.discountAmount)
    );

    let appliedCouponCode = "";
    let appliedCouponDiscount = 0;
    let appliedReferralCredit = 0;
    let finalPayableAmount = round2(quotation.grandTotal);

    // Validate & atomically commit promo code + referral credits on approval
    if (
      parsed.decision === "approved" &&
      (parsed.couponCode || parsed.applyReferralCredits)
    ) {
      const preview = await previewCouponAndCredits({
        userId: guard.actor.userId,
        targetType: "services",
        businessIds: [quotation.businessId.toString()],
        subtotal: netServiceBeforePromo,
        grossTotal: quotation.grandTotal,
        couponCode: parsed.couponCode,
        applyReferralCredits: parsed.applyReferralCredits,
      });

      if (parsed.couponCode && !preview.validCoupon) {
        return fail(preview.couponError || "Invalid promo code.", 400);
      }

      const commit = await commitCouponAndCredits({
        preview,
        userId: guard.actor.userId,
        targetType: "booking",
        targetId: linkedBooking?._id ?? quotation._id,
        orderNumber: linkedBooking?.bookingNumber ?? quotation.quoteNumber,
        businessId: quotation.businessId,
      });

      if (!commit.ok) {
        return fail(commit.message, 409);
      }

      appliedCouponCode = preview.couponCode;
      appliedCouponDiscount = preview.couponDiscount;
      appliedReferralCredit = preview.referralCreditUsed;
      finalPayableAmount = preview.finalPayable;
    }

    quotation.status = parsed.decision;
    quotation.customerFeedback = parsed.feedback;
    quotation.respondedAt = new Date();
    if (!quotation.customerUserId) {
      quotation.customerUserId = userObjectId;
    }
    if (parsed.decision === "approved") {
      quotation.couponCode = appliedCouponCode;
      quotation.couponDiscount = appliedCouponDiscount;
      quotation.referralCreditUsed = appliedReferralCredit;
      quotation.finalPayableAmount = finalPayableAmount;
    }
    await quotation.save();

    let notifiedTechEmail: string | null = null;
    let notifiedTechUserId: mongoose.Types.ObjectId | null = null;
    let notifiedTechName = "";
    let linkedBookingNumber = "";
    let updatedTechPayout = 0;

    // Sync approved quote price, promos & technician payout on the linked Booking
    if (
      parsed.decision === "approved" &&
      linkedBooking &&
      linkedBooking.status !== "cancelled"
    ) {
      linkedBookingNumber = linkedBooking.bookingNumber;
      const discountedServiceBase = round2(
        Math.max(0, netServiceBeforePromo - appliedCouponDiscount)
      );
      const commission = round2(
        (discountedServiceBase *
          (linkedBooking.pricing.platformCommissionRate || 10)) /
          100
      );

      let techPayout = linkedBooking.pricing.technicianPayoutAmount || 0;
      if (linkedBooking.technicianProfileId) {
        const techProfile = await TechnicianProfile.findById(
          linkedBooking.technicianProfileId
        )
          .select("payoutType payoutValue userId")
          .lean();

        if (techProfile) {
          notifiedTechUserId = techProfile.userId;

          if (techProfile.payoutType === "fixed_per_job") {
            techPayout = Math.min(techProfile.payoutValue, netServiceBeforePromo);
          } else if (techProfile.payoutType === "commission_percent") {
            techPayout = round2(
              (netServiceBeforePromo * techProfile.payoutValue) / 100
            );
          } else {
            techPayout = 0;
          }

          const techUser = await User.findById(techProfile.userId)
            .select("name email")
            .lean();
          if (techUser?.email) {
            notifiedTechEmail = techUser.email;
            notifiedTechName = techUser.name;
          }
        }
      }

      updatedTechPayout = techPayout;
      linkedBooking.pricing.serviceAmount = netServiceBeforePromo;
      linkedBooking.pricing.taxAmount = quotation.taxTotal;
      linkedBooking.pricing.couponDiscount = appliedCouponDiscount;
      linkedBooking.pricing.referralCreditUsed = appliedReferralCredit;
      linkedBooking.pricing.totalAmount = finalPayableAmount;
      linkedBooking.pricing.platformCommissionAmount = commission;
      linkedBooking.pricing.technicianPayoutAmount = techPayout;
      linkedBooking.pricing.businessNetAmount = round2(
        Math.max(0, finalPayableAmount - commission - techPayout)
      );
      linkedBooking.couponCode = appliedCouponCode;

      // Fully covered by coupon + referral credits
      if (finalPayableAmount <= 0) {
        linkedBooking.paymentStatus = "paid";
      }

      await linkedBooking.save();
    }

    const business = await Business.findById(quotation.businessId)
      .select("name contactEmail ownerId")
      .lean();

    const sideEffects: Promise<unknown>[] = [];
    const decisionLabel = parsed.decision.replace(/_/g, " ");

    if (business?.ownerId) {
      sideEffects.push(
        notifyUser({
          recipientUserId: business.ownerId,
          portal: "business",
          businessId: business._id,
          category: "quotation",
          title: `Quotation ${quotation.quoteNumber} ${decisionLabel}`,
          message:
            parsed.decision === "approved" && linkedBookingNumber
              ? `${guard.actor.name} approved ${quotation.quoteNumber} (Payable ₹${finalPayableAmount.toLocaleString("en-IN")}) for ${linkedBookingNumber}.`
              : `${guard.actor.name} responded on ${quotation.title}.`,
          href:
            parsed.decision === "approved" && quotation.bookingId
              ? `/business/${business._id.toString()}/bookings`
              : `/business/${business._id.toString()}/billing`,
        })
      );
    }

    if (business?.contactEmail) {
      const promoLine =
        appliedCouponDiscount > 0 || appliedReferralCredit > 0
          ? `<p><strong>Promo / Credits Applied:</strong> -₹${round2(
              appliedCouponDiscount + appliedReferralCredit
            ).toLocaleString("en-IN")} · <strong>Final Payable:</strong> ₹${finalPayableAmount.toLocaleString("en-IN")}</p>`
          : "";

      sideEffects.push(
        sendEmail({
          to: business.contactEmail,
          subject: `Quotation ${quotation.quoteNumber} ${decisionLabel}`,
          heading: `Customer Response on ${quotation.quoteNumber}`,
          bodyHtml: `
            <p><strong>${guard.actor.name}</strong> marked quotation <strong>${
              quotation.quoteNumber
            }</strong> (${quotation.title}) as <strong>${decisionLabel.toUpperCase()}</strong>.</p>
            ${promoLine}
            ${
              parsed.feedback
                ? `<p><strong>Customer Feedback:</strong> ${parsed.feedback}</p>`
                : ""
            }
            <p>${
              parsed.decision === "approved"
                ? linkedBookingNumber
                  ? `Booking <strong>${linkedBookingNumber}</strong> is now unlocked—open Bookings & Dispatch to proceed.`
                  : "You can now proceed with this service and convert this quotation into an invoice from your Business Panel."
                : "Open your Business Panel to review the feedback and send a revised quotation if needed."
            }</p>
          `,
        }).catch((err) => console.warn("[QUOTE_RESPONSE_MAIL_WARN]", err))
      );
    }

    if (parsed.decision === "approved" && notifiedTechUserId) {
      sideEffects.push(
        notifyUser({
          recipientUserId: notifiedTechUserId,
          portal: "technician",
          businessId: quotation.businessId,
          category: "booking",
          title: `Cleared to start ${linkedBookingNumber}`,
          message: `Quotation ${quotation.quoteNumber} was approved. Payout updated to ₹${updatedTechPayout.toLocaleString("en-IN")}.`,
          href: "/technician/jobs",
        })
      );
    }

    if (parsed.decision === "approved" && notifiedTechEmail) {
      sideEffects.push(
        sendEmail({
          to: notifiedTechEmail,
          subject: `Cleared to Start: ${linkedBookingNumber} (${quotation.quoteNumber} Approved)`,
          heading: `Quotation Approved — Ready to Start Service`,
          bodyHtml: `
            <p>Hi ${notifiedTechName},</p>
            <p>Customer <strong>${guard.actor.name}</strong> has approved quotation <strong>${quotation.quoteNumber}</strong> for booking <strong>${linkedBookingNumber}</strong>.</p>
            <p><strong>Updated Job Payout:</strong> ₹${updatedTechPayout.toLocaleString("en-IN")}</p>
            <p>You can now verify the customer's 4-digit Start OTP and begin the service from your Technician Portal.</p>
          `,
        }).catch((err) => console.warn("[TECH_UNLOCK_MAIL_WARN]", err))
      );
    }

    await Promise.allSettled(sideEffects);

    return ok({
      message:
        parsed.decision === "approved"
          ? finalPayableAmount <= 0
            ? `Quotation ${quotation.quoteNumber} approved and fully settled using promos/credits!`
            : `Quotation ${quotation.quoteNumber} approved! Final payable: ₹${finalPayableAmount.toLocaleString("en-IN")}.`
          : `Quotation marked as ${decisionLabel}.`,
      status: quotation.status,
      quotationId: quotation._id.toString(),
      quoteNumber: quotation.quoteNumber,
      bookingId: linkedBooking?._id.toString() ?? null,
      bookingNumber: linkedBookingNumber,
      grossTotal: quotation.grandTotal,
      couponCode: appliedCouponCode,
      couponDiscount: appliedCouponDiscount,
      referralCreditUsed: appliedReferralCredit,
      finalPayableAmount,
      readyForOnlinePayment: Boolean(
        parsed.decision === "approved" &&
          linkedBooking &&
          linkedBooking.paymentStatus !== "paid" &&
          finalPayableAmount > 0
      ),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
