import mongoose from "mongoose";
import { z } from "zod";
import { requireTechnician } from "@/lib/technician-guard";
import { evaluateStartJobGate } from "@/lib/booking-gates";
import { ensureInvoiceForBooking } from "@/lib/billing-service";
import { sendEmail } from "@/lib/mailer";
import { notifyUser } from "@/lib/notifications";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Booking } from "@/models/Booking";
import { TechnicianProfile } from "@/models/TechnicianProfile";
import { Business } from "@/models/Business";
import { User } from "@/models/User";
import { WarrantyClaim } from "@/models/WarrantyClaim";

const progressSchema = z.object({
  action: z.enum(["mark_en_route", "start_job", "complete_job"]),
  otp: z.string().trim().optional().default(""),
  technicianNotes: z.string().trim().max(1000).optional().default(""),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ bookingId: string }> }
) {
  try {
    const guard = await requireTechnician();
    if (!guard.ok) return guard.response;

    const { bookingId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(bookingId)) {
      return fail("Invalid booking ID.", 400);
    }

    const body = await request.json();
    const parsed = progressSchema.parse(body);

    const booking = await Booking.findOne({
      _id: bookingId,
      technicianUserId: guard.actor.userId,
      offerStatus: "accepted",
    }).select("+startOtp +completionOtp");

    if (!booking) {
      return fail("Assigned job not found.", 404);
    }

    const isWarrantyRevisit = Boolean(booking.isWarrantyRevisit);

    if (parsed.action === "mark_en_route") {
      if (booking.status !== "assigned") {
        return fail("Only assigned jobs can be marked as en route.", 400);
      }
      booking.status = "en_route";
      await booking.save();

      // Stop the warranty response SLA clock once the technician is en route
      if (booking.warrantyClaimId) {
        await WarrantyClaim.updateOne(
          { _id: booking.warrantyClaimId, slaMetAt: null },
          { $set: { slaMetAt: new Date() } }
        ).catch(() => {});
      }

      await notifyUser({
        recipientUserId: booking.customerId,
        portal: "customer",
        category: "booking",
        title: isWarrantyRevisit
          ? `Warranty technician en route · ${booking.bookingNumber}`
          : `Technician en route · ${booking.bookingNumber}`,
        message: `${guard.actor.name} is on the way for ${booking.serviceSnapshot.title}.`,
        href: "/customer/bookings",
      });

      return ok({ message: "Status updated: En Route to customer location." });
    }

    if (parsed.action === "start_job") {
      if (booking.status !== "assigned" && booking.status !== "en_route") {
        return fail("Job cannot be started from its current state.", 400);
      }

      // Hard Gate: Cannot start service until quotation is approved by the customer
      const gate = await evaluateStartJobGate(booking);
      if (!gate.canStart) {
        return fail(gate.reason, 403, {
          quotationRequired: true,
          quoteNumber: gate.quoteNumber,
          quoteStatus: gate.quoteStatus,
        });
      }

      if (!/^\d{4}$/.test(parsed.otp)) {
        return fail(
          "Enter the 4-digit Start OTP provided by the customer.",
          400
        );
      }
      if (parsed.otp !== booking.startOtp) {
        return fail("Incorrect Start OTP. Please verify with the customer.", 400);
      }

      const startedAt = new Date();
      booking.status = "in_progress";
      booking.startedAt = startedAt;
      await booking.save();

      await Promise.all([
        booking.technicianProfileId
          ? TechnicianProfile.updateOne(
              { _id: booking.technicianProfileId },
              { $set: { availabilityStatus: "on_job" } }
            )
          : Promise.resolve(),
        booking.warrantyClaimId
          ? WarrantyClaim.updateOne(
              { _id: booking.warrantyClaimId, slaMetAt: null },
              { $set: { slaMetAt: startedAt } }
            ).catch(() => {})
          : Promise.resolve(),
      ]);

      await notifyUser({
        recipientUserId: booking.customerId,
        portal: "customer",
        category: "booking",
        title: `Service started · ${booking.bookingNumber}`,
        message: `Start OTP verified by ${guard.actor.name}. Job is now in progress.`,
        href: "/customer/bookings",
      });

      return ok({ message: "Start OTP verified! Job is now In Progress." });
    }

    // action === "complete_job"
    if (booking.status !== "in_progress") {
      return fail("Only in-progress jobs can be completed.", 400);
    }
    if (!/^\d{4}$/.test(parsed.otp)) {
      return fail(
        "Enter the 4-digit Completion OTP provided by the customer.",
        400
      );
    }
    if (parsed.otp !== booking.completionOtp) {
      return fail(
        "Incorrect Completion OTP. Please confirm with the customer.",
        400
      );
    }

    const completedAt = new Date();
    booking.status = "completed";
    booking.completedAt = completedAt;
    // Preserve "paid" on ₹0 warranty re-visits and 100%-promo-settled bookings
    booking.paymentStatus =
      isWarrantyRevisit ||
      booking.paymentStatus === "paid" ||
      booking.pricing.totalAmount > 0
        ? "paid"
        : "unpaid";
    booking.technicianNotes = parsed.technicianNotes;
    await booking.save();

    const techPayout = isWarrantyRevisit
      ? 0
      : booking.pricing.technicianPayoutAmount || 0;
    const bizNet = isWarrantyRevisit
      ? 0
      : booking.pricing.businessNetAmount || 0;

    await Promise.all([
      booking.technicianProfileId
        ? TechnicianProfile.updateOne(
            { _id: booking.technicianProfileId },
            {
              $inc: {
                walletBalance: techPayout,
                totalJobsCompleted: 1,
              },
              $set: { availabilityStatus: "available" },
            }
          )
        : Promise.resolve(),
      bizNet > 0
        ? Business.updateOne(
            { _id: booking.businessId },
            { $inc: { walletBalance: bizNet } }
          )
        : Promise.resolve(),
    ]);

    // Auto-resolve linked WarrantyClaim upon OTP sign-off
    let resolvedClaimNumber: string | null = null;
    if (booking.warrantyClaimId || isWarrantyRevisit) {
      const claimDoc = booking.warrantyClaimId
        ? await WarrantyClaim.findById(booking.warrantyClaimId)
        : await WarrantyClaim.findOne({ revisitBookingId: booking._id });

      if (
        claimDoc &&
        claimDoc.status !== "resolved" &&
        claimDoc.status !== "rejected"
      ) {
        claimDoc.status = "resolved";
        claimDoc.resolvedAt = completedAt;
        if (!claimDoc.slaMetAt) {
          claimDoc.slaMetAt = completedAt;
        }
        const autoNote = parsed.technicianNotes
          ? `Resolved via ₹0 re-visit ${booking.bookingNumber} by ${guard.actor.name}: ${parsed.technicianNotes}`
          : `Resolved via ₹0 re-visit ${booking.bookingNumber} completed by ${guard.actor.name}.`;
        claimDoc.businessResponseNote = claimDoc.businessResponseNote
          ? `${claimDoc.businessResponseNote} | ${autoNote}`
          : autoNote;
        await claimDoc.save();
        resolvedClaimNumber = claimDoc.claimNumber;
      }
    }

    // Skip GST invoice generation for ₹0 warranty re-visits
    const invoiceResult = isWarrantyRevisit
      ? { invoice: null, skippedZeroQuote: false }
      : await ensureInvoiceForBooking(booking._id, {
          sendEmailNow: true,
          reason: "booking_completed",
          technicianName: guard.actor.name,
          technicianNotes: parsed.technicianNotes,
        });

    const business = await Business.findById(booking.businessId)
      .select("name contactEmail ownerId")
      .lean();

    const sideEffects: Promise<unknown>[] = [
      notifyUser({
        recipientUserId: booking.customerId,
        portal: "customer",
        category: isWarrantyRevisit ? "booking" : "invoice",
        title: isWarrantyRevisit
          ? `Warranty re-visit completed · ${booking.bookingNumber}`
          : `Job completed · ${booking.bookingNumber}`,
        message: isWarrantyRevisit
          ? `${guard.actor.name} completed your ₹0 warranty re-visit${
              resolvedClaimNumber
                ? ` and closed claim ${resolvedClaimNumber}.`
                : "."
            }`
          : invoiceResult.invoice
          ? `Invoice ${invoiceResult.invoice.invoiceNumber} is ready to download. Please rate your experience.`
          : `${guard.actor.name} completed your visit for ${booking.serviceSnapshot.title}.`,
        href: "/customer/bookings",
      }),
    ];

    if (business?.ownerId) {
      sideEffects.push(
        notifyUser({
          recipientUserId: business.ownerId,
          portal: "business",
          businessId: booking.businessId,
          category: "booking",
          title: isWarrantyRevisit
            ? `Warranty re-visit resolved · ${booking.bookingNumber}`
            : `Job completed · ${booking.bookingNumber}`,
          message: isWarrantyRevisit
            ? `${guard.actor.name} completed ₹0 warranty re-visit ${booking.bookingNumber}${
                resolvedClaimNumber
                  ? ` (Claim ${resolvedClaimNumber} auto-resolved).`
                  : "."
              }`
            : `${guard.actor.name} completed ${booking.serviceSnapshot.title}${
                bizNet > 0
                  ? ` (₹${bizNet.toLocaleString("en-IN")} net credited to wallet).`
                  : "."
              }`,
          href: isWarrantyRevisit
            ? `/business/${booking.businessId.toString()}/warranty`
            : `/business/${booking.businessId.toString()}/bookings`,
        })
      );
    }

    if (isWarrantyRevisit || invoiceResult.skippedZeroQuote) {
      const customer = await User.findById(booking.customerId)
        .select("name email")
        .lean();

      if (customer?.email) {
        sideEffects.push(
          sendEmail({
            to: customer.email,
            subject: isWarrantyRevisit
              ? `Warranty Re-Visit Completed: ${booking.bookingNumber}${
                  resolvedClaimNumber ? ` (${resolvedClaimNumber})` : ""
                }`
              : `Visit Completed: ${booking.bookingNumber}`,
            heading: isWarrantyRevisit
              ? `₹0 Warranty Re-Visit Resolved · ${booking.bookingNumber}`
              : `Site Visit Completed · ${booking.bookingNumber}`,
            bodyHtml: `
              <p>Hi ${customer.name},</p>
              <p><strong>${guard.actor.name}</strong> completed ${
                isWarrantyRevisit
                  ? `your ₹0 warranty re-visit for <strong>${booking.serviceSnapshot.title}</strong>${
                      resolvedClaimNumber
                        ? ` (Claim <strong>${resolvedClaimNumber}</strong> is now marked resolved)`
                        : ""
                    }.`
                  : `the visit for <strong>${booking.serviceSnapshot.title}</strong>.`
              }</p>
              ${
                parsed.technicianNotes
                  ? `<p><strong>Technician Notes:</strong> ${parsed.technicianNotes}</p>`
                  : ""
              }
            `,
          }).catch(() => {})
        );
      }

      if (business?.contactEmail) {
        sideEffects.push(
          sendEmail({
            to: business.contactEmail,
            subject: isWarrantyRevisit
              ? `Warranty Claim Resolved: ${booking.bookingNumber}`
              : `Completed: ${booking.bookingNumber}`,
            heading: isWarrantyRevisit
              ? `₹0 Warranty Re-Visit Completed by ${guard.actor.name}`
              : `Visit Completed by ${guard.actor.name}`,
            bodyHtml: `
              <p>Technician <strong>${guard.actor.name}</strong> completed <strong>${booking.bookingNumber}</strong>${
                resolvedClaimNumber
                  ? ` and automatically closed warranty claim <strong>${resolvedClaimNumber}</strong>`
                  : ""
              }.</p>
              ${
                parsed.technicianNotes
                  ? `<p><strong>Notes:</strong> ${parsed.technicianNotes}</p>`
                  : ""
              }
            `,
          }).catch(() => {})
        );
      }
    }

    await Promise.allSettled(sideEffects);

    return ok({
      message: isWarrantyRevisit
        ? `₹0 Warranty re-visit completed!${
            resolvedClaimNumber
              ? ` Claim ${resolvedClaimNumber} has been automatically resolved.`
              : ""
          }`
        : `Job completed! ₹${techPayout.toLocaleString("en-IN")} credited to your earnings wallet${
            invoiceResult.invoice
              ? ` and Invoice ${invoiceResult.invoice.invoiceNumber} issued to customer.`
              : "."
          }`,
      creditedAmount: techPayout,
      invoiceNumber: invoiceResult.invoice?.invoiceNumber ?? null,
      resolvedClaimNumber,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
