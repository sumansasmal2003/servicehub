import mongoose from "mongoose";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-guard";
import { recordAuditLog } from "@/lib/audit";
import { sendEmail } from "@/lib/mailer";
import { notifyUser } from "@/lib/notifications";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { DeliveryPartnerProfile } from "@/models/DeliveryPartnerProfile";
import "@/models/Business";
import "@/models/User";

const adminDeliveryActionSchema = z.object({
  action: z.enum(["approve", "reject", "suspend", "reactivate"]),
  reason: z.string().trim().max(600).optional().default(""),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ partnerId: string }> }
) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;

    const isSuper = guard.actor.role === "super_admin";
    const perms = new Set(guard.actor.permissions || []);
    if (!isSuper && !perms.has("manage_kyc") && !perms.has("manage_moderation")) {
      return fail(
        "Insufficient permissions to govern delivery partners.",
        403
      );
    }

    const { partnerId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(partnerId)) {
      return fail("Invalid delivery partner ID.", 400);
    }

    const body = await request.json();
    const parsed = adminDeliveryActionSchema.parse(body);

    if (
      (parsed.action === "reject" || parsed.action === "suspend") &&
      parsed.reason.length < 4
    ) {
      return fail("Provide a clear reason (at least 4 characters).", 400);
    }

    const profile = await DeliveryPartnerProfile.findById(partnerId)
      .populate("userId", "name email")
      .populate("businessId", "name");

    if (!profile) {
      return fail("Delivery partner profile not found.", 404);
    }

    const rider = profile.userId as unknown as {
      _id?: mongoose.Types.ObjectId;
      name?: string;
      email?: string;
    } | null;
    const biz = profile.businessId as unknown as {
      _id?: mongoose.Types.ObjectId;
      name?: string;
    } | null;

    const riderName = rider?.name || "Delivery Partner";
    const riderEmail = rider?.email || "";
    const bizName = biz?.name || "Store";

    let auditAction = "";
    let summary = "";
    let responseMessage = "";
    let notifTitle = "";
    let notifMessage = "";
    let notifCategory: "kyc" | "moderation" = "kyc";
    let emailSubject = "";
    let emailHeading = "";
    let emailBody = "";

    if (parsed.action === "approve") {
      profile.approvalStatus = "approved";
      profile.approvedAt = new Date();
      profile.rejectionReason = "";
      auditAction = "DELIVERY_PARTNER_APPROVED";
      summary = `Approved delivery partner ${riderName} for ${bizName}`;
      responseMessage = `Approved ${riderName} for ${bizName}.`;
      notifTitle = "Delivery Partner Profile Approved";
      notifMessage = `Admin approved your delivery profile for ${bizName}. You can now go online and receive drops.`;
      notifCategory = "kyc";
      emailSubject = `Delivery Partner Approved: ${bizName}`;
      emailHeading = "You Are Approved to Deliver";
      emailBody = `<p>Hi ${riderName},</p><p>Your delivery partner profile for <strong>${bizName}</strong> has been approved. Sign in to the Delivery Portal and toggle Online to start receiving nearby orders.</p>`;
    } else if (parsed.action === "reject") {
      profile.approvalStatus = "rejected";
      profile.rejectionReason = parsed.reason;
      profile.availabilityStatus = "offline";
      auditAction = "DELIVERY_PARTNER_REJECTED";
      summary = `Rejected delivery partner ${riderName} (${bizName}): ${parsed.reason}`;
      responseMessage = `Rejected ${riderName}'s delivery partner application.`;
      notifTitle = "Delivery Application Rejected";
      notifMessage = `Your delivery partner application for ${bizName} was rejected. Reason: ${parsed.reason}`;
      notifCategory = "kyc";
      emailSubject = `Delivery Partner Application Rejected: ${bizName}`;
      emailHeading = "Delivery Application Update";
      emailBody = `<p>Hi ${riderName},</p><p>Your delivery partner application for <strong>${bizName}</strong> was rejected by Platform Administration.</p><p><strong>Reason:</strong> ${parsed.reason}</p>`;
    } else if (parsed.action === "suspend") {
      profile.approvalStatus = "suspended";
      profile.rejectionReason = parsed.reason;
      profile.availabilityStatus = "offline";
      auditAction = "DELIVERY_PARTNER_SUSPENDED";
      summary = `Suspended delivery partner ${riderName} (${bizName}): ${parsed.reason}`;
      responseMessage = `Suspended ${riderName} from active deliveries.`;
      notifTitle = "Delivery Access Suspended";
      notifMessage = `Your delivery access for ${bizName} has been suspended. Reason: ${parsed.reason}`;
      notifCategory = "moderation";
      emailSubject = `Delivery Access Suspended: ${bizName}`;
      emailHeading = "Delivery Partner Access Suspended";
      emailBody = `<p>Hi ${riderName},</p><p>Your delivery partner access for <strong>${bizName}</strong> has been suspended by Platform Administration.</p><p><strong>Reason:</strong> ${parsed.reason}</p>`;
    } else {
      profile.approvalStatus = "approved";
      profile.rejectionReason = "";
      auditAction = "DELIVERY_PARTNER_REACTIVATED";
      summary = `Reactivated delivery partner ${riderName} (${bizName})`;
      responseMessage = `Reactivated ${riderName}'s delivery access.`;
      notifTitle = "Delivery Access Reactivated";
      notifMessage = `Your delivery profile for ${bizName} has been reactivated. You can go online again.`;
      notifCategory = "moderation";
      emailSubject = `Delivery Access Reactivated: ${bizName}`;
      emailHeading = "Delivery Access Restored";
      emailBody = `<p>Hi ${riderName},</p><p>Your delivery partner access for <strong>${bizName}</strong> has been restored. Sign in to the Delivery Portal to go online.</p>`;
    }

    await profile.save();

    await Promise.all([
      recordAuditLog({
        actor: guard.actor,
        action: auditAction,
        targetCollection: "deliverypartnerprofiles",
        targetId: profile._id.toString(),
        summary,
        changes: parsed.reason ? { reason: parsed.reason } : undefined,
        ipAddress: guard.ipAddress,
      }),
      rider?._id
        ? notifyUser({
            recipientUserId: rider._id,
            portal: "delivery",
            businessId: biz?._id,
            category: notifCategory,
            title: notifTitle,
            message: notifMessage,
            href: "/delivery",
          })
        : Promise.resolve(),
    ]);

    if (riderEmail) {
      sendEmail({
        to: riderEmail,
        subject: emailSubject,
        heading: emailHeading,
        bodyHtml: emailBody,
      }).catch(() => {});
    }

    return ok({
      message: responseMessage,
      approvalStatus: profile.approvalStatus,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
