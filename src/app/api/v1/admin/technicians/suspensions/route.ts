import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-guard";
import { recordAuditLog } from "@/lib/audit";
import {
  isProfileSlaSuspended,
  MAX_CONSECUTIVE_MISSED_OFFERS,
  runBookingOfferSlaSweep,
} from "@/lib/booking-sla";
import { sendEmail } from "@/lib/mailer";
import { notifyUsers, type NotifyPayload } from "@/lib/notifications";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { TechnicianProfile } from "@/models/TechnicianProfile";
import { User } from "@/models/User";
import "@/models/Business";

const revokeSuspensionSchema = z.object({
  profileId: z.string().trim().min(1),
  reason: z
    .string()
    .trim()
    .min(4, "Provide an audit reason (min 4 characters).")
    .max(500),
});

export async function GET(request: Request) {
  try {
    const guard = await requireAdmin(request, {
      permission: "manage_moderation",
    });
    if (!guard.ok) return guard.response;

    await runBookingOfferSlaSweep();

    const profiles = await TechnicianProfile.find({
      $or: [
        { isSlaSuspended: true },
        { consecutiveMissedOffers: { $gte: 1 } },
      ],
    })
      .populate("userId", "name email phone status")
      .populate("businessId", "name ownerId address.city")
      .sort({ isSlaSuspended: -1, consecutiveMissedOffers: -1, updatedAt: -1 })
      .limit(120)
      .lean();

    const items = profiles.map((p) => {
      const user = p.userId as unknown as {
        _id?: { toString(): string };
        name?: string;
        email?: string;
        phone?: string;
        status?: string;
      } | null;
      const biz = p.businessId as unknown as {
        _id?: { toString(): string };
        name?: string;
        address?: { city?: string };
      } | null;

      const activeSuspension = isProfileSlaSuspended(p);
      const remainingDays =
        activeSuspension && p.slaSuspendedUntil
          ? Math.max(
              1,
              Math.ceil(
                (new Date(p.slaSuspendedUntil).getTime() - Date.now()) /
                  (24 * 60 * 60 * 1000)
              )
            )
          : 0;

      return {
        profileId: p._id.toString(),
        userId: user?._id?.toString() || "",
        name: user?.name || "Technician",
        email: user?.email || "",
        phone: user?.phone || "",
        userStatus: user?.status || "active",
        businessName: biz?.name || "Business",
        businessCity: biz?.address?.city || "",
        designation: p.designation || "Technician",
        availabilityStatus: p.availabilityStatus || "offline",
        isActive: p.isActive !== false,
        consecutiveMissedOffers: Number(p.consecutiveMissedOffers ?? 0),
        totalMissedOffers: Number(p.totalMissedOffers ?? 0),
        maxStrikes: MAX_CONSECUTIVE_MISSED_OFFERS,
        lastMissedOfferAt: p.lastMissedOfferAt || null,
        isSlaSuspended: activeSuspension,
        slaSuspendedAt: p.slaSuspendedAt || null,
        slaSuspendedUntil: p.slaSuspendedUntil || null,
        remainingDays,
        slaSuspensionReason: p.slaSuspensionReason || "",
      };
    });

    return NextResponse.json(
      {
        success: true,
        data: {
          summary: {
            suspendedCount: items.filter((i) => i.isSlaSuspended).length,
            atRiskCount: items.filter(
              (i) => !i.isSlaSuspended && i.consecutiveMissedOffers >= 1
            ).length,
            highRiskCount: items.filter(
              (i) => !i.isSlaSuspended && i.consecutiveMissedOffers >= 3
            ).length,
          },
          technicians: items,
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const guard = await requireAdmin(request, {
      permission: "manage_moderation",
    });
    if (!guard.ok) return guard.response;

    const stats = await runBookingOfferSlaSweep();
    return ok({
      message: `SLA sweep complete: ${stats.timedOutOffers} expired, ${stats.reassignedBookings} reassigned, ${stats.newlySuspendedTechs} newly suspended, ${stats.liftedSuspensions} expired suspensions lifted.`,
      stats,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const guard = await requireAdmin(request, {
      permission: "manage_moderation",
    });
    if (!guard.ok) return guard.response;

    const body = await request.json();
    const parsed = revokeSuspensionSchema.parse(body);

    if (!mongoose.Types.ObjectId.isValid(parsed.profileId)) {
      return fail("Invalid technician profile ID.", 400);
    }

    const profile = await TechnicianProfile.findById(parsed.profileId)
      .populate("userId", "name email status")
      .populate("businessId", "name ownerId");

    if (!profile) {
      return fail("Technician profile not found.", 404);
    }

    if (!profile.isSlaSuspended) {
      return fail("This technician is not currently under an SLA suspension.", 400);
    }

    const techUser = profile.userId as unknown as {
      _id: mongoose.Types.ObjectId;
      name?: string;
      email?: string;
    };
    const biz = profile.businessId as unknown as {
      _id?: mongoose.Types.ObjectId;
      name?: string;
      ownerId?: mongoose.Types.ObjectId;
    } | null;

    const now = new Date();
    profile.isSlaSuspended = false;
    profile.isActive = true;
    profile.consecutiveMissedOffers = 0;
    profile.slaSuspendedUntil = null;
    profile.slaSuspensionReason = "";
    profile.slaSuspensionRevokedBy = new mongoose.Types.ObjectId(
      guard.actor.userId
    );
    profile.slaSuspensionRevokedAt = now;
    await profile.save();

    await User.updateOne(
      { _id: techUser._id },
      { $set: { status: "active" } }
    );

    const alerts: NotifyPayload[] = [
      {
        recipientUserId: techUser._id,
        portal: "technician",
        businessId: biz?._id,
        category: "moderation",
        title: "30-day SLA suspension revoked by Admin",
        message: `Platform Admin revoked your suspension and reset your missed-offer counter to 0. Note: ${parsed.reason}`,
        href: "/technician",
      },
    ];

    if (biz?.ownerId) {
      alerts.push({
        recipientUserId: biz.ownerId,
        portal: "business",
        businessId: biz._id,
        category: "moderation",
        title: `Technician suspension revoked · ${techUser.name || "Technician"}`,
        message: `Platform Admin lifted the 30-day SLA suspension for ${techUser.name || "Technician"}.`,
        href: `/business/${biz._id?.toString()}/technicians`,
      });
    }

    await Promise.all([
      recordAuditLog({
        actor: guard.actor,
        action: "TECHNICIAN_SLA_SUSPENSION_REVOKED",
        targetCollection: "technicianprofiles",
        targetId: profile._id.toString(),
        summary: `Revoked 30-day SLA suspension for ${techUser.name || "Technician"} (${biz?.name || "Business"}): ${parsed.reason}`,
        changes: { reason: parsed.reason },
        ipAddress: guard.ipAddress,
      }),
      notifyUsers(alerts),
    ]);

    if (techUser.email) {
      sendEmail({
        to: techUser.email,
        subject: "Technician Account Reinstated — SLA Suspension Revoked",
        heading: "Your Technician Account Is Active Again",
        bodyHtml: `
          <p>Hi ${techUser.name || "Technician"},</p>
          <p>Platform Administration has revoked your 30-day SLA suspension and reset your consecutive missed-offer counter to <strong>0 / ${MAX_CONSECUTIVE_MISSED_OFFERS}</strong>.</p>
          <p><strong>Admin Note:</strong> ${parsed.reason}</p>
          <p>You can now sign in to your Technician Portal and toggle Online to receive booking offers.</p>
        `,
      }).catch(() => {});
    }

    return ok({
      message: `Revoked 30-day SLA suspension for ${techUser.name || "Technician"} and reactivated their account.`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
