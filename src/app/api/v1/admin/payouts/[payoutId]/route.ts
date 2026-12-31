import mongoose from "mongoose";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-guard";
import { recordAuditLog } from "@/lib/audit";
import { sendEmail } from "@/lib/mailer";
import { notifyUser } from "@/lib/notifications";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { PayoutRequest } from "@/models/PayoutRequest";
import { Business } from "@/models/Business";
import { TechnicianProfile } from "@/models/TechnicianProfile";
import { DeliveryPartnerProfile } from "@/models/DeliveryPartnerProfile";

const adminPayoutActionSchema = z.object({
  action: z.enum(["approve", "mark_paid", "reject"]),
  transactionReference: z.string().trim().max(120).optional().default(""),
  adminNotes: z.string().trim().max(600).optional().default(""),
  rejectionReason: z.string().trim().max(600).optional().default(""),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ payoutId: string }> }
) {
  try {
    const guard = await requireAdmin(request, { permission: "manage_payouts" });
    if (!guard.ok) return guard.response;

    const { payoutId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(payoutId)) {
      return fail("Invalid payout request ID.", 400);
    }

    const body = await request.json();
    const parsed = adminPayoutActionSchema.parse(body);

    const payout = await PayoutRequest.findById(payoutId);
    if (!payout) return fail("Payout request not found.", 404);

    if (payout.status === "paid" || payout.status === "rejected") {
      return fail(
        `Payout ${payout.payoutNumber} is already finalized (${payout.status}).`,
        400
      );
    }

    const recipientPortal =
      payout.recipientType === "business"
        ? "business"
        : payout.recipientType === "delivery_partner"
        ? "delivery"
        : "technician";

    const recipientHref =
      payout.recipientType === "business"
        ? `/business/${payout.businessId.toString()}/payouts`
        : payout.recipientType === "delivery_partner"
        ? "/delivery/earnings"
        : "/technician/earnings";

    if (parsed.action === "approve") {
      if (payout.status !== "pending") {
        return fail("Only pending payout requests can be approved.", 400);
      }

      payout.status = "approved";
      payout.adminNotes = parsed.adminNotes || payout.adminNotes;
      payout.processedBy = new mongoose.Types.ObjectId(guard.actor.userId);
      payout.processedAt = new Date();
      await payout.save();

      await Promise.all([
        recordAuditLog({
          actor: guard.actor,
          action: "PAYOUT_APPROVED",
          targetCollection: "payoutrequests",
          targetId: payout._id.toString(),
          summary: `Approved payout ${payout.payoutNumber} (₹${payout.amount}) for ${payout.recipientName}`,
          ipAddress: guard.ipAddress,
        }),
        notifyUser({
          recipientUserId: payout.requestedByUserId,
          portal: recipientPortal,
          businessId: payout.businessId,
          category: "payout",
          title: `Payout ${payout.payoutNumber} approved`,
          message: `Approved and queued for transfer (₹${payout.amount.toLocaleString("en-IN")}).`,
          href: recipientHref,
        }),
      ]);

      return ok({
        message: `Payout ${payout.payoutNumber} approved and ready for bank/UPI transfer.`,
      });
    }

    if (parsed.action === "mark_paid") {
      if (parsed.transactionReference.length < 4) {
        return fail(
          "Enter the bank UTR or UPI transaction reference (min 4 characters).",
          400
        );
      }

      payout.status = "paid";
      payout.transactionReference = parsed.transactionReference;
      payout.adminNotes = parsed.adminNotes || payout.adminNotes;
      payout.processedBy = new mongoose.Types.ObjectId(guard.actor.userId);
      payout.processedAt = new Date();
      payout.paidAt = new Date();
      await payout.save();

      await Promise.all([
        recordAuditLog({
          actor: guard.actor,
          action: "PAYOUT_PAID",
          targetCollection: "payoutrequests",
          targetId: payout._id.toString(),
          summary: `Settled payout ${payout.payoutNumber} (₹${payout.amount}) · Ref: ${parsed.transactionReference}`,
          changes: { transactionReference: parsed.transactionReference },
          ipAddress: guard.ipAddress,
        }),
        notifyUser({
          recipientUserId: payout.requestedByUserId,
          portal: recipientPortal,
          businessId: payout.businessId,
          category: "payout",
          title: `Payout ${payout.payoutNumber} paid`,
          message: `₹${payout.amount.toLocaleString("en-IN")} settled (UTR: ${payout.transactionReference}).`,
          href: recipientHref,
        }),
      ]);

      sendEmail({
        to: payout.recipientEmail,
        subject: `Payout Settled: ${payout.payoutNumber} (₹${payout.amount.toLocaleString("en-IN")})`,
        heading: "Payout Transferred Successfully",
        bodyHtml: `
          <p>Hi ${payout.recipientName},</p>
          <p>Your withdrawal request <strong>${payout.payoutNumber}</strong> has been settled by our finance team.</p>
          <div style="margin: 16px 0; padding: 14px; background: #f4f4f5; border-radius: 8px;">
            <p style="margin: 0 0 6px;"><strong>Amount Transferred:</strong> ₹${payout.amount.toLocaleString("en-IN")}</p>
            <p style="margin: 0 0 6px;"><strong>Method:</strong> ${
              payout.method === "upi"
                ? `UPI (${payout.payoutDetails.upiId})`
                : `Bank Transfer (${payout.payoutDetails.bankName})`
            }</p>
            <p style="margin: 0;"><strong>UTR / Reference ID:</strong> <code>${payout.transactionReference}</code></p>
          </div>
        `,
      }).catch(() => {});

      return ok({
        message: `Payout ${payout.payoutNumber} marked as PAID and recipient notified.`,
      });
    }

    // action === "reject" — atomically refund back to the recipient's wallet
    if (parsed.rejectionReason.length < 4) {
      return fail("Provide a clear rejection reason for the recipient.", 400);
    }

    payout.status = "rejected";
    payout.rejectionReason = parsed.rejectionReason;
    payout.adminNotes = parsed.adminNotes || payout.adminNotes;
    payout.processedBy = new mongoose.Types.ObjectId(guard.actor.userId);
    payout.processedAt = new Date();
    await payout.save();

    if (payout.recipientType === "business") {
      await Business.updateOne(
        { _id: payout.businessId },
        { $inc: { walletBalance: payout.amount } }
      );
    } else if (payout.recipientType === "delivery_partner") {
      if (payout.deliveryPartnerProfileId) {
        await DeliveryPartnerProfile.updateOne(
          { _id: payout.deliveryPartnerProfileId },
          { $inc: { walletBalance: payout.amount } }
        );
      } else {
        await DeliveryPartnerProfile.updateOne(
          {
            userId: payout.requestedByUserId,
            businessId: payout.businessId,
          },
          { $inc: { walletBalance: payout.amount } }
        );
      }
    } else if (payout.technicianProfileId) {
      await TechnicianProfile.updateOne(
        { _id: payout.technicianProfileId },
        { $inc: { walletBalance: payout.amount } }
      );
    }

    await Promise.all([
      recordAuditLog({
        actor: guard.actor,
        action: "PAYOUT_REJECTED",
        targetCollection: "payoutrequests",
        targetId: payout._id.toString(),
        summary: `Rejected payout ${payout.payoutNumber} and refunded ₹${payout.amount} to ${payout.recipientName}`,
        changes: { rejectionReason: parsed.rejectionReason },
        ipAddress: guard.ipAddress,
      }),
      notifyUser({
        recipientUserId: payout.requestedByUserId,
        portal: recipientPortal,
        businessId: payout.businessId,
        category: "payout",
        title: `Payout ${payout.payoutNumber} rejected`,
        message: `Rejected and refunded ₹${payout.amount.toLocaleString("en-IN")} to your wallet. Reason: ${parsed.rejectionReason}`,
        href: recipientHref,
      }),
    ]);

    sendEmail({
      to: payout.recipientEmail,
      subject: `Payout Request Rejected & Refunded: ${payout.payoutNumber}`,
      heading: `Payout ${payout.payoutNumber} Refunded to Wallet`,
      bodyHtml: `
        <p>Hi ${payout.recipientName},</p>
        <p>Your payout request <strong>${payout.payoutNumber}</strong> for <strong>₹${payout.amount.toLocaleString("en-IN")}</strong> could not be processed.</p>
        <p><strong>Reason:</strong> ${payout.rejectionReason}</p>
        <p>The full amount of <strong>₹${payout.amount.toLocaleString("en-IN")}</strong> has been refunded to your wallet balance immediately.</p>
      `,
    }).catch(() => {});

    return ok({
      message: `Payout ${payout.payoutNumber} rejected and ₹${payout.amount.toLocaleString("en-IN")} refunded to wallet.`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
