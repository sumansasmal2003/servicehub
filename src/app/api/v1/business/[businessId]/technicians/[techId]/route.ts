import { randomBytes } from "crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { requireOwnedBusiness } from "@/lib/business-guard";
import { hashPassword } from "@/lib/auth";
import {
  isProfileSlaSuspended,
  liftExpiredSlaSuspensions,
} from "@/lib/booking-sla";
import { sendEmail } from "@/lib/mailer";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { TechnicianProfile } from "@/models/TechnicianProfile";
import { User } from "@/models/User";

const updateTechSchema = z.object({
  designation: z.string().trim().max(80).optional(),
  skills: z.array(z.string().trim().min(1)).optional(),
  payoutType: z
    .enum(["fixed_per_job", "commission_percent", "salaried"])
    .optional(),
  payoutValue: z.coerce.number().min(0).optional(),
  isActive: z.boolean().optional(),
  resetPassword: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ businessId: string; techId: string }> }
) {
  try {
    const { businessId, techId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    if (!mongoose.Types.ObjectId.isValid(techId)) {
      return fail("Invalid technician ID.", 400);
    }

    await liftExpiredSlaSuspensions();

    const body = await request.json();
    const parsed = updateTechSchema.parse(body);

    const profile = await TechnicianProfile.findOne({
      _id: techId,
      businessId: guard.business._id,
    });

    if (!profile) {
      return fail("Technician not found in this business.", 404);
    }

    // Block Business Owners from revoking an active 30-day SLA suspension
    if (parsed.isActive === true && isProfileSlaSuspended(profile)) {
      const untilStr = profile.slaSuspendedUntil
        ? new Date(profile.slaSuspendedUntil).toLocaleDateString("en-IN")
        : "30 days";
      return fail(
        `This technician is under an automatic 30-day SLA suspension until ${untilStr} for missing 5 consecutive booking offers. Only Platform Admin can revoke this suspension.`,
        403
      );
    }

    if (parsed.designation !== undefined) profile.designation = parsed.designation;
    if (parsed.skills !== undefined) profile.skills = parsed.skills;
    if (parsed.payoutType !== undefined) profile.payoutType = parsed.payoutType;
    if (parsed.payoutValue !== undefined) profile.payoutValue = parsed.payoutValue;
    if (parsed.isActive !== undefined) profile.isActive = parsed.isActive;

    await profile.save();

    let devPassword: string | undefined;

    if (parsed.resetPassword) {
      const user = await User.findById(profile.userId);
      if (user) {
        const newPassword = `Tech@${randomBytes(4).toString("hex")}`;
        user.passwordHash = await hashPassword(newPassword);
        user.mustChangePassword = true;
        await user.save();

        const loginUrl = `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/login`;
        try {
          await sendEmail({
            to: user.email,
            subject: `Password Reset for ${guard.business.name} Technician Portal`,
            heading: "Your New Technician Login Password",
            bodyHtml: `
              <p>Hi ${user.name},</p>
              <p><strong>${guard.business.name}</strong> has reset your technician portal password.</p>
              <div style="margin: 20px 0; padding: 16px; background: #f4f4f5; border-left: 4px solid #09090b;">
                <p style="margin: 0 0 8px;"><strong>Login URL:</strong> <a href="${loginUrl}">${loginUrl}</a></p>
                <p style="margin: 0 0 8px;"><strong>Email:</strong> ${user.email}</p>
                <p style="margin: 0;"><strong>New Password:</strong> <code>${newPassword}</code></p>
              </div>
            `,
          });
        } catch (mailErr) {
          console.warn(
            `[DEV_TECH_RESET] Email failed for ${user.email}: ${newPassword}`,
            mailErr
          );
        }

        if (process.env.NODE_ENV !== "production") {
          devPassword = newPassword;
        }
      }
    }

    return ok({
      message: parsed.resetPassword
        ? "Password reset and emailed to technician."
        : "Technician updated.",
      ...(devPassword ? { devPassword } : {}),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
