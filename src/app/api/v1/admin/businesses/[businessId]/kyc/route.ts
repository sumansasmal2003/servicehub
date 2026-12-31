import { z } from "zod";
import { requireAdmin } from "@/lib/admin-guard";
import { sendEmail } from "@/lib/mailer";
import { recordAuditLog } from "@/lib/audit";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Business } from "@/models/Business";

const kycDecisionSchema = z.object({
  status: z.enum(["approved", "rejected"]),
  rejectionReason: z.string().trim().max(500).optional().default(""),
  commissionOverride: z.number().min(0).max(50).nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const guard = await requireAdmin(request, { permission: "manage_kyc" });
    if (!guard.ok) return guard.response;

    const { businessId: id } = await context.params;
    const body = await request.json();
    const parsed = kycDecisionSchema.parse(body);

    if (parsed.status === "rejected" && parsed.rejectionReason.length < 5) {
      return fail("Provide a clear rejection reason (at least 5 characters).", 400);
    }

    const business = await Business.findById(id);
    if (!business) {
      return fail("Business not found.", 404);
    }

    const previousStatus = business.kyc.status;
    business.kyc.status = parsed.status;
    business.kyc.rejectionReason =
      parsed.status === "rejected" ? parsed.rejectionReason : "";
    business.kyc.reviewedBy = guard.actor.userId as unknown as typeof business.kyc.reviewedBy;
    business.kyc.reviewedAt = new Date();

    if (parsed.commissionOverride !== undefined) {
      business.commissionOverride = parsed.commissionOverride;
    }

    await business.save();

    try {
      await sendEmail({
        to: business.contactEmail,
        subject:
          parsed.status === "approved"
            ? `Approved: ${business.name} is now verified`
            : `Action Required: KYC update for ${business.name}`,
        heading:
          parsed.status === "approved"
            ? "Your Business KYC is Approved"
            : "Business KYC Verification Rejected",
        bodyHtml:
          parsed.status === "approved"
            ? `
              <p>Great news! <strong>${business.name}</strong> has passed platform KYC verification.</p>
              <p>You can now publish services, list products, onboard technicians, and accept bookings from your Business Panel.</p>
            `
            : `
              <p>We reviewed the KYC submission for <strong>${business.name}</strong> and could not approve it yet.</p>
              <div style="margin: 16px 0; padding: 14px; background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; color: #991b1b;">
                <strong>Reason:</strong> ${parsed.rejectionReason}
              </div>
              <p>Please update your business details in the Business Panel and resubmit.</p>
            `,
      });
    } catch (mailErr) {
      console.warn("[KYC_EMAIL_WARN] Failed to send KYC notification:", mailErr);
    }

    await recordAuditLog({
      actor: guard.actor,
      action: parsed.status === "approved" ? "BUSINESS_KYC_APPROVED" : "BUSINESS_KYC_REJECTED",
      targetCollection: "businesses",
      targetId: business._id.toString(),
      summary: `${parsed.status === "approved" ? "Approved" : "Rejected"} KYC for "${business.name}"`,
      changes: {
        before: { kycStatus: previousStatus },
        after: {
          kycStatus: business.kyc.status,
          rejectionReason: business.kyc.rejectionReason,
          commissionOverride: business.commissionOverride,
        },
      },
      ipAddress: guard.ipAddress,
    });

    return ok({
      message: `Business KYC marked as ${parsed.status}.`,
      businessId: business._id.toString(),
      status: business.kyc.status,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
