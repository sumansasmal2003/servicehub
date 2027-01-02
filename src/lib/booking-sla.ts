import mongoose from "mongoose";
import { sendEmail } from "@/lib/mailer";
import { notifyUsers, type NotifyPayload } from "@/lib/notifications";
import { WARRANTY_TECH_OFFER_TIMEOUT_MINS } from "@/lib/warranty-utils";
import { Booking } from "@/models/Booking";
import { Business } from "@/models/Business";
import { TechnicianProfile } from "@/models/TechnicianProfile";
import { User } from "@/models/User";

export const OFFER_TIMEOUT_MINUTES = Math.max(
  1,
  Number(process.env.BOOKING_OFFER_TIMEOUT_MINUTES || 30)
);
export const MAX_CONSECUTIVE_MISSED_OFFERS = 5;
export const SLA_SUSPENSION_DAYS = 30;

export function isTechnicianOnlineStatus(status?: string | null): boolean {
  return status === "available";
}

function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60 * 1000);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

export function isProfileSlaSuspended(profile: {
  isSlaSuspended?: boolean;
  slaSuspendedUntil?: Date | string | null;
}): boolean {
  if (!profile.isSlaSuspended) return false;
  if (!profile.slaSuspendedUntil) return true;
  return new Date(profile.slaSuspendedUntil).getTime() > Date.now();
}

export function computeTechnicianPayout(params: {
  payoutType: string;
  payoutValue: number;
  serviceAmount: number;
  totalAmount: number;
  platformCommissionAmount: number;
}) {
  let techPayout = 0;
  if (params.payoutType === "fixed_per_job") {
    techPayout = Math.min(params.payoutValue || 0, params.serviceAmount || 0);
  } else if (params.payoutType === "commission_percent") {
    techPayout = Math.round(
      ((params.serviceAmount || 0) * (params.payoutValue || 0)) / 100
    );
  } else {
    techPayout = 0; // salaried
  }

  const businessNet = Math.max(
    0,
    (params.totalAmount || 0) -
      (params.platformCommissionAmount || 0) -
      techPayout
  );

  return { techPayout, businessNet };
}

/**
 * Automatically lifts any 30-day SLA suspensions whose suspension period has ended.
 */
export async function liftExpiredSlaSuspensions(): Promise<number> {
  const now = new Date();
  const expiredProfiles = await TechnicianProfile.find({
    isSlaSuspended: true,
    slaSuspendedUntil: { $ne: null,$lte: now },
  })
    .select("_id userId businessId")
    .lean();

  if (expiredProfiles.length === 0) return 0;

  const profileIds = expiredProfiles.map((p) => p._id);
  const userIds = expiredProfiles.map((p) => p.userId);

  await Promise.all([
    TechnicianProfile.updateMany(
      { _id: { $in: profileIds } },
      {
        $set: {
          isSlaSuspended: false,
          isActive: true,
          consecutiveMissedOffers: 0,
          slaSuspensionReason: "",
          slaSuspendedUntil: null,
        },
      }
    ),
    User.updateMany(
      { _id: { $in: userIds }, portal: "technician", status: "suspended" },
      { $set: { status: "active" } }
    ),
  ]);

  await notifyUsers(
    expiredProfiles.map((p) => ({
      recipientUserId: p.userId,
      portal: "technician" as const,
      businessId: p.businessId,
      category: "moderation" as const,
      title: "30-day SLA suspension ended",
      message:
        "Your 30-day suspension period has ended and your account is active again. Your missed-offer counter has been reset to 0.",
      href: "/technician",
    }))
  ).catch(() => {});

  return expiredProfiles.length;
}

/**
 * Finds the next best AVAILABLE, active, non-suspended technician in the same business,
 * excluding technicians who already timed out or declined this booking.
 */
export async function findNextEligibleOnlineTechnician(params: {
  businessId: mongoose.Types.ObjectId;
  excludeProfileIds: mongoose.Types.ObjectId[];
}) {
  const now = new Date();

  const candidates = await TechnicianProfile.find({
    businessId: params.businessId,
    _id: { $nin: params.excludeProfileIds },
    isActive: true,
    availabilityStatus: "available",
    $or: [
      { isSlaSuspended: { $ne: true } },
      { slaSuspendedUntil: { $lte: now } },
    ],
  })
    .populate("userId", "name email phone status")
    .lean();

  const activeCandidates = candidates.filter((c) => {
    const u = c.userId as unknown as { status?: string } | null;
    return u?.status === "active";
  });

  if (activeCandidates.length === 0) return null;

  const candidateProfileIds = activeCandidates.map((c) => c._id);

  // Rank by fewest active/offered jobs, then highest rating, then completed jobs
  const loadAgg = await Booking.aggregate([
    {
      $match: {
        businessId: params.businessId,
        technicianProfileId: { $in: candidateProfileIds },
        status: { $in: ["offer_sent", "assigned", "en_route", "in_progress"] },
      },
    },
    {
      $group: {
        _id: "$technicianProfileId",
        activeCount: { $sum: 1 },
      },
    },
  ]);

  const loadMap = new Map<string, number>(
    loadAgg.map((r: { _id: mongoose.Types.ObjectId; activeCount: number }) => [
      String(r._id),
      Number(r.activeCount || 0),
    ])
  );

  activeCandidates.sort((a, b) => {
    const loadDiff =
      (loadMap.get(a._id.toString()) ?? 0) -
      (loadMap.get(b._id.toString()) ?? 0);
    if (loadDiff !== 0) return loadDiff;
    const ratingDiff = Number(b.ratingAvg ?? 0) - Number(a.ratingAvg ?? 0);
    if (ratingDiff !== 0) return ratingDiff;
    return (
      Number(b.totalJobsCompleted ?? 0) - Number(a.totalJobsCompleted ?? 0)
    );
  });

  return activeCandidates[0];
}

/**
 * Dispatches a booking offer to a technician, calculates payout, sets the SLA timer
 * (10 mins for warranty re-visits, 30 mins standard) when online, and sends portal notification + email.
 */
export async function sendBookingOfferToTechnician(params: {
  bookingId: mongoose.Types.ObjectId | string;
  technicianProfileId: mongoose.Types.ObjectId | string;
  businessName?: string;
  isAutoReassign?: boolean;
}) {
  const [booking, techProfile] = await Promise.all([
    Booking.findById(params.bookingId),
    TechnicianProfile.findById(params.technicianProfileId),
  ]);

  if (!booking) {
    return { ok: false as const, status: 404, message: "Booking not found." };
  }

  if (
    !techProfile ||
    techProfile.businessId.toString() !== booking.businessId.toString() ||
    !techProfile.isActive
  ) {
    return {
      ok: false as const,
      status: 404,
      message:
        "Selected technician is inactive or does not belong to this business.",
    };
  }

  if (isProfileSlaSuspended(techProfile)) {
    const untilStr = techProfile.slaSuspendedUntil
      ? new Date(techProfile.slaSuspendedUntil).toLocaleDateString("en-IN")
      : `${SLA_SUSPENSION_DAYS} days`;
    return {
      ok: false as const,
      status: 403,
      message: `This technician is under a 30-day SLA suspension until ${untilStr}. Only Platform Admin can revoke it.`,
    };
  }

  const techUser = await User.findById(techProfile.userId)
    .select("name email status")
    .lean();

  if (!techUser || techUser.status !== "active") {
    return {
      ok: false as const,
      status: 400,
      message: "Technician user account is not active.",
    };
  }

  const { techPayout, businessNet } = computeTechnicianPayout({
    payoutType: techProfile.payoutType,
    payoutValue: techProfile.payoutValue,
    serviceAmount: booking.pricing.serviceAmount,
    totalAmount: booking.pricing.totalAmount,
    platformCommissionAmount: booking.pricing.platformCommissionAmount,
  });

  const now = new Date();
  const isOnline = isTechnicianOnlineStatus(techProfile.availabilityStatus);
  const isWarrantyUrgent = Boolean(
    booking.isWarrantyRevisit || booking.slaPriority === "warranty_urgent"
  );
  const effectiveTimeoutMins = isWarrantyUrgent
    ? WARRANTY_TECH_OFFER_TIMEOUT_MINS
    : OFFER_TIMEOUT_MINUTES;
  const expiresAt = isOnline ? addMinutes(now, effectiveTimeoutMins) : null;

  booking.technicianProfileId = techProfile._id;
  booking.technicianUserId = techProfile.userId;
  booking.offerStatus = "pending";
  booking.offerSentAt = now;
  booking.offerExpiresAt = expiresAt;
  booking.offerSentWhileOnline = isOnline;
  booking.offerDeclineReason = "";
  booking.status = "offer_sent";
  booking.pricing.technicianPayoutAmount = techPayout;
  booking.pricing.businessNetAmount = businessNet;

  if (params.isAutoReassign) {
    booking.offerReassignmentCount = (booking.offerReassignmentCount || 0) + 1;
  }

  booking.offerHistory = booking.offerHistory || [];
  booking.offerHistory.push({
    technicianProfileId: techProfile._id,
    technicianUserId: techProfile.userId,
    sentAt: now,
    expiresAt,
    outcome: "pending",
    resolvedAt: null,
  });

  await booking.save();

  const businessName =
    params.businessName ||
    (
      await Business.findById(booking.businessId).select("name").lean()
    )?.name ||
    "Service Provider";

  await notifyUsers([
    {
      recipientUserId: techProfile.userId,
      portal: "technician",
      businessId: booking.businessId,
      category: "booking",
      title: isWarrantyUrgent
        ? `URGENT Warranty Re-Visit · ${booking.bookingNumber}`
        : params.isAutoReassign
        ? `Reassigned Job Offer · ${booking.bookingNumber}`
        : `New Job Offer · ${booking.bookingNumber}`,
      message: isOnline
        ? `Accept within ${effectiveTimeoutMins} mins (${booking.serviceSnapshot.title} on ${booking.scheduledDate}${
            isWarrantyUrgent
              ? " · ₹0 Warranty Re-Visit"
              : ` · ₹${techPayout} payout`
          }).`
        : `${booking.serviceSnapshot.title} on ${booking.scheduledDate}${
            isWarrantyUrgent
              ? " · ₹0 Warranty Re-Visit"
              : ` · ₹${techPayout} payout`
          }.`,
      href: "/technician",
    },
  ]).catch(() => {});

  const portalUrl = `${
    process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
  }/technician`;

  if (techUser.email) {
    const slaPrefix = isOnline
      ? `[${effectiveTimeoutMins}m ${isWarrantyUrgent ? "WARRANTY SLA" : "SLA"}] `
      : isWarrantyUrgent
      ? "[WARRANTY] "
      : "";

    sendEmail({
      to: techUser.email,
      subject: `${slaPrefix}${isWarrantyUrgent ? "Priority Warranty Re-Visit" : "New Job Offer"}: ${booking.serviceSnapshot.title} (${booking.bookingNumber})`,
      heading: isWarrantyUrgent
        ? `Priority Warranty Re-Visit Offer from ${businessName}`
        : `New Service Offer from ${businessName}`,
      bodyHtml: `
        <p>Hi ${techUser.name},</p>
        <p>You have a ${
          isWarrantyUrgent
            ? "priority warranty re-visit "
            : params.isAutoReassign
            ? "reassigned "
            : ""
        }service job offer ready for review:</p>
        <div style="margin: 16px 0; padding: 14px; background: #f4f4f5; border-left: 4px solid #09090b;">
          <p style="margin: 0 0 6px;"><strong>Booking:</strong> ${booking.bookingNumber}</p>
          <p style="margin: 0 0 6px;"><strong>Service:</strong> ${booking.serviceSnapshot.title}</p>
          <p style="margin: 0 0 6px;"><strong>Schedule:</strong> ${booking.scheduledDate} · ${booking.scheduledSlot}</p>
          <p style="margin: 0 0 6px;"><strong>Area:</strong> ${booking.address.city} (${booking.address.pincode})</p>
          <p style="margin: 0 0 6px;"><strong>Estimated Payout:</strong> ${
            isWarrantyUrgent ? "₹0 (Warranty Coverage)" : `₹${techPayout}`
          }</p>
          ${
            expiresAt
              ? `<p style="margin: 0;"><strong>Accept Before:</strong> ${expiresAt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })} (${effectiveTimeoutMins} mins)</p>`
              : ""
          }
        </div>
        ${
          isOnline
            ? `<p style="font-size: 12px; color: #52525b;">Unaccepted offers while online auto-reassign after ${effectiveTimeoutMins} minutes. Missing ${MAX_CONSECUTIVE_MISSED_OFFERS} consecutive offers triggers a${SLA_SUSPENSION_DAYS}-day suspension (revocable by Admin only).</p>`
            : ""
        }
        <p>Open your <a href="${portalUrl}">Technician Portal</a> to accept or decline this offer.</p>
      `,
    }).catch((mailErr) => console.warn("[DISPATCH_EMAIL_WARN]", mailErr));
  }

  return {
    ok: true as const,
    technicianName: techUser.name,
    technicianPayoutAmount: techPayout,
    offerExpiresAt: expiresAt,
  };
}

/**
 * Enforces the SLA on all expired offers (10-min warranty SLA / 30-min standard SLA):
 * 1. Lifts naturally expired 30-day suspensions.
 * 2. Atomically claims each expired online offer (prevents double strikes).
 * 3. Increments consecutiveMissedOffers; auto-suspends for 30 days on 5 consecutive misses.
 * 4. Reassigns the booking to the next eligible online technician (or alerts Business if none left).
 */
export async function runBookingOfferSlaSweep(options?: {
  businessId?: mongoose.Types.ObjectId | string;
  bookingId?: mongoose.Types.ObjectId | string;
}) {
  const now = new Date();
  const liftedSuspensions = await liftExpiredSlaSuspensions();

  const expiredFilter: Record<string, unknown> = {
    status: "offer_sent",
    offerStatus: "pending",
    offerSentWhileOnline: true,
    offerExpiresAt: { $ne: null,$lte: now },
    technicianProfileId: { $ne: null },
  };
  if (options?.businessId) expiredFilter.businessId = options.businessId;
  if (options?.bookingId) expiredFilter._id = options.bookingId;

  const expiredCandidates = await Booking.find(expiredFilter)
    .select(
      "_id bookingNumber businessId technicianProfileId technicianUserId missedTechnicianProfileIds isWarrantyRevisit slaPriority"
    )
    .limit(100)
    .lean();

  let timedOutOffers = 0;
  let reassignedBookings = 0;
  let unassignedNoTechAvailable = 0;
  let newlySuspendedTechs = 0;

  for (const cand of expiredCandidates) {
    if (!cand.technicianProfileId) continue;

    const isWarrantyUrgent = Boolean(
      cand.isWarrantyRevisit || cand.slaPriority === "warranty_urgent"
    );
    const effectiveTimeoutMins = isWarrantyUrgent
      ? WARRANTY_TECH_OFFER_TIMEOUT_MINS
      : OFFER_TIMEOUT_MINUTES;

    // Atomic idempotency gate: ONLY one worker can claim this expired offer
    const claimed = await Booking.findOneAndUpdate(
      {
        _id: cand._id,
        status: "offer_sent",
        offerStatus: "pending",
        technicianProfileId: cand.technicianProfileId,
        offerExpiresAt: { $lte: now },
      },
      {
        $set: {
          status: "confirmed",
          offerStatus: "timed_out",
          technicianProfileId: null,
          technicianUserId: null,
          offerExpiresAt: null,
          offerSentWhileOnline: false,
        },
        $addToSet: {
          missedTechnicianProfileIds: cand.technicianProfileId,
        },
      },
      { new: false }
    );

    if (!claimed) continue;
    timedOutOffers += 1;

    // Mark the pending offerHistory entry as timed_out
    await Booking.updateOne(
      {
        _id: claimed._id,
        "offerHistory.technicianProfileId": cand.technicianProfileId,
        "offerHistory.outcome": "pending",
      },
      {
        $set: {
          "offerHistory.$.outcome": "timed_out",
          "offerHistory.$.resolvedAt": now,
        },
      }
    );

    const [timedOutProfile, business] = await Promise.all([
      TechnicianProfile.findById(cand.technicianProfileId).populate(
        "userId",
        "name email status"
      ),
      Business.findById(claimed.businessId)
        .select("name ownerId contactEmail")
        .lean(),
    ]);

    const timedOutUser = timedOutProfile?.userId as unknown as {
      _id?: mongoose.Types.ObjectId;
      name?: string;
      email?: string;
    } | null;

    let techSuspendedNow = false;

    if (timedOutProfile) {
      const updatedProfile = await TechnicianProfile.findByIdAndUpdate(
        timedOutProfile._id,
        {
          $inc: { consecutiveMissedOffers: 1, totalMissedOffers: 1, },$set: { lastMissedOfferAt: now },
        },
        { new: true }
      );

      const strikeCount = updatedProfile?.consecutiveMissedOffers ?? 1;

      if (strikeCount >= MAX_CONSECUTIVE_MISSED_OFFERS && updatedProfile) {
        const suspendedUntil = addDays(now, SLA_SUSPENSION_DAYS);
        const reason = `Auto-suspended for ${SLA_SUSPENSION_DAYS} days after missing ${strikeCount} consecutive booking offers (${effectiveTimeoutMins}-min SLA timeout while online). Revocable by Platform Admin only.`;

        await Promise.all([
          TechnicianProfile.updateOne(
            { _id: updatedProfile._id },
            {
              $set: {
                isActive: false,
                availabilityStatus: "offline",
                isSlaSuspended: true,
                slaSuspendedAt: now,
                slaSuspendedUntil: suspendedUntil,
                slaSuspensionReason: reason,
              },
            }
          ),
          User.updateOne(
            { _id: updatedProfile.userId },
            { $set: { status: "suspended" } }
          ),
        ]);

        techSuspendedNow = true;
        newlySuspendedTechs += 1;

        const alerts: NotifyPayload[] = [];
        if (timedOutUser?._id) {
          alerts.push({
            recipientUserId: timedOutUser._id,
            portal: "technician",
            businessId: claimed.businessId,
            category: "moderation",
            title: `Account suspended for ${SLA_SUSPENSION_DAYS} days`,
            message: `You missed ${MAX_CONSECUTIVE_MISSED_OFFERS} consecutive booking offers while online. Suspended until ${suspendedUntil.toLocaleDateString("en-IN")}. Only Platform Admin can revoke.`,
            href: "/technician",
          });
        }
        if (business?.ownerId) {
          alerts.push({
            recipientUserId: business.ownerId,
            portal: "business",
            businessId: claimed.businessId,
            category: "moderation",
            title: `Technician auto-suspended (30d) · ${timedOutUser?.name || "Technician"}`,
            message: `${timedOutUser?.name || "Technician"} missed ${MAX_CONSECUTIVE_MISSED_OFFERS} consecutive booking offers and was auto-suspended until ${suspendedUntil.toLocaleDateString("en-IN")}. Only Platform Admin can revoke.`,
            href: `/business/${claimed.businessId.toString()}/technicians`,
          });
        }
        await notifyUsers(alerts).catch(() => {});

        if (timedOutUser?.email) {
          sendEmail({
            to: timedOutUser.email,
            subject: `Account Suspended for ${SLA_SUSPENSION_DAYS} Days — Missed Booking Offers`,
            heading: `Technician Account Auto-Suspended (${SLA_SUSPENSION_DAYS} Days)`,
            bodyHtml: `
              <p>Hi ${timedOutUser.name || "Technician"},</p>
              <p>Your technician account has been automatically suspended for <strong>${SLA_SUSPENSION_DAYS} days</strong> (until <strong>${suspendedUntil.toLocaleDateString("en-IN")}</strong>) after missing ${MAX_CONSECUTIVE_MISSED_OFFERS} consecutive booking offers within the ${effectiveTimeoutMins}-minute response window while online.</p>
              <p><strong>Important:</strong> This suspension can only be revoked early by <strong>Platform Administration</strong>.</p>
            `,
          }).catch(() => {});
        }
      } else if (timedOutUser?._id) {
        await notifyUsers([
          {
            recipientUserId: timedOutUser._id,
            portal: "technician",
            businessId: claimed.businessId,
            category: "booking",
            title: `Missed Offer Warning (${strikeCount}/${MAX_CONSECUTIVE_MISSED_OFFERS}) · ${claimed.bookingNumber}`,
            message: `Booking ${claimed.bookingNumber} expired after ${effectiveTimeoutMins} mins and was reassigned. ${MAX_CONSECUTIVE_MISSED_OFFERS - strikeCount} more consecutive miss(es) will trigger a ${SLA_SUSPENSION_DAYS}-day suspension.`,
            href: "/technician",
          },
        ]).catch(() => {});
      }
    }

    // Reassign to next available, non-suspended technician who hasn't missed/declined this booking
    const excludeIds: mongoose.Types.ObjectId[] = [
      ...(claimed.missedTechnicianProfileIds || []),
      cand.technicianProfileId,
    ];

    const nextTech = await findNextEligibleOnlineTechnician({
      businessId: claimed.businessId,
      excludeProfileIds: excludeIds,
    });

    if (nextTech) {
      const sent = await sendBookingOfferToTechnician({
        bookingId: claimed._id,
        technicianProfileId: nextTech._id,
        businessName: business?.name,
        isAutoReassign: true,
      });

      if (sent.ok) {
        reassignedBookings += 1;
        if (business?.ownerId) {
          await notifyUsers([
            {
              recipientUserId: business.ownerId,
              portal: "business",
              businessId: claimed.businessId,
              category: "booking",
              title: isWarrantyUrgent
                ? `Warranty Re-Visit auto-reassigned · ${claimed.bookingNumber}`
                : `Booking auto-reassigned · ${claimed.bookingNumber}`,
              message: `${timedOutUser?.name || "Previous technician"} missed the ${effectiveTimeoutMins}-min SLA${techSuspendedNow ? " (auto-suspended 30d)" : ""}. Offer forwarded to ${sent.technicianName}.`,
              href: `/business/${claimed.businessId.toString()}/bookings`,
            },
          ]).catch(() => {});
        }
      }
    } else {
      unassignedNoTechAvailable += 1;

      if (business?.ownerId) {
        await notifyUsers([
          {
            recipientUserId: business.ownerId,
            portal: "business",
            businessId: claimed.businessId,
            category: "booking",
            title: `Urgent: No online technician left · ${claimed.bookingNumber}`,
            message: `${timedOutUser?.name || "Technician"} did not accept within ${effectiveTimeoutMins} mins and no other online technicians are available. Please assign manually.`,
            href: `/business/${claimed.businessId.toString()}/bookings`,
          },
        ]).catch(() => {});
      }
    }
  }

  return {
    liftedSuspensions,
    timedOutOffers,
    reassignedBookings,
    unassignedNoTechAvailable,
    newlySuspendedTechs,
  };
}
