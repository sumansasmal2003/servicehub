import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { round2 } from "@/lib/billing-math";
import { isBusinessEntitled } from "@/lib/monetization-service";
import { fail, handleApiError } from "@/lib/api-response";
import { Booking } from "@/models/Booking";
import { Business } from "@/models/Business";
import { Order } from "@/models/Order";
import { TechnicianProfile } from "@/models/TechnicianProfile";
import { WarrantyClaim } from "@/models/WarrantyClaim";
import "@/models/User";

const ALLOWED_WINDOWS = new Set([7, 30, 90]);

export async function GET(
  request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return fail("Authentication required.", 401);

    const { businessId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(businessId)) {
      return fail("Invalid business ID.", 400);
    }

    await connectDB();
    const business = await Business.findById(businessId)
      .select("ownerId name subscription")
      .lean();
    if (!business) return fail("Business not found.", 404);

    const isAdmin = session.role === "admin" || session.role === "super_admin";
    if (!isAdmin && business.ownerId.toString() !== session.userId) {
      return fail("Access denied.", 403);
    }

    const { searchParams } = new URL(request.url);
    const requestedDays = Number(searchParams.get("days") || 30);
    const windowDays = ALLOWED_WINDOWS.has(requestedDays) ? requestedDays : 30;
    const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);
    const bizObjectId = business._id;

    // Server-side Starter gate: expose only high-level teaser counts
    if (!isBusinessEntitled(business, "priorityDispatchAnalytics")) {
      const [totalBookings, totalOrders, activeTechnicians] = await Promise.all(
        [
          Booking.countDocuments({
            businessId: bizObjectId,
            createdAt: { $gte: since },
          }),
          Order.countDocuments({
            businessId: bizObjectId,
            createdAt: { $gte: since },
          }),
          TechnicianProfile.countDocuments({
            businessId: bizObjectId,
            isActive: true,
          }),
        ]
      );

      return NextResponse.json(
        {
          success: true,
          data: {
            locked: true,
            requiredPlan: "pro",
            planCode: business.subscription?.planCode || "starter",
            windowDays,
            teaser: {
              totalBookings,
              totalOrders,
              activeTechnicians,
            },
          },
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    // Pro / Enterprise full analytics query
    const [bookings, orders, techProfiles, warrantyClaims] = await Promise.all([
      Booking.find({
        businessId: bizObjectId,
        createdAt: { $gte: since },
      })
        .select(
          "status offerStatus offerHistory offerReassignmentCount scheduledSlot address.pincode pricing.totalAmount technicianProfileId startedAt completedAt cancellationReason isWarrantyRevisit createdAt"
        )
        .lean(),
      Order.find({
        businessId: bizObjectId,
        createdAt: { $gte: since },
      })
        .select(
          "fulfillmentStatus deliveryStatus paymentMethod paymentStatus pricing.grandTotal shippingAddress.pincode pickedUpAt deliveredAt createdAt"
        )
        .lean(),
      TechnicianProfile.find({ businessId: bizObjectId })
        .populate("userId", "name email status")
        .select(
          "_id userId isActive availabilityStatus ratingAvg totalJobsCompleted consecutiveMissedOffers totalMissedOffers isSlaSuspended"
        )
        .lean(),
      WarrantyClaim.find({
        businessId: bizObjectId,
        createdAt: { $gte: since },
      })
        .select("sourceType status slaResponseDueAt slaMetAt resolvedAt createdAt")
        .lean(),
    ]);

    // 1. Booking Funnel & Cancellation Breakdown
    const funnel = {
      placed: bookings.length,
      confirmedOrOffered: 0,
      assignedOrEnRoute: 0,
      inProgress: 0,
      completed: 0,
      cancelled: 0,
    };

    const cancelReasonCounts = new Map<string, number>();
    let completionDurationSumMins = 0;
    let completionDurationCount = 0;
    let bookingRevenue = 0;

    // 2. Technician Offer SLA & Per-Tech Metrics
    let totalOffersSent = 0;
    let acceptedOffers = 0;
    let declinedOffers = 0;
    let timedOutOffers = 0;
    let pendingOffers = 0;
    let responseMinsSum = 0;
    let responseMinsCount = 0;
    let totalReassignments = 0;

    const techStatsMap = new Map<
      string,
      {
        offersSent: number;
        accepted: number;
        declined: number;
        timedOut: number;
        completedInWindow: number;
        responseMinsSum: number;
        responseMinsCount: number;
      }
    >();

    const ensureTechBucket = (id: string) => {
      let bucket = techStatsMap.get(id);
      if (!bucket) {
        bucket = {
          offersSent: 0,
          accepted: 0,
          declined: 0,
          timedOut: 0,
          completedInWindow: 0,
          responseMinsSum: 0,
          responseMinsCount: 0,
        };
        techStatsMap.set(id, bucket);
      }
      return bucket;
    };

    // 3. Pincode & Time-Slot Demand
    const pincodeMap = new Map<
      string,
      { pincode: string; bookings: number; orders: number; revenue: number }
    >();
    const slotMap = new Map<string, number>();

    const touchPincode = (pinRaw?: string) => {
      const pin = (pinRaw || "Unknown").trim() || "Unknown";
      let entry = pincodeMap.get(pin);
      if (!entry) {
        entry = { pincode: pin, bookings: 0, orders: 0, revenue: 0 };
        pincodeMap.set(pin, entry);
      }
      return entry;
    };

    for (const b of bookings) {
      const status = b.status;
      if (status === "completed") {
        funnel.completed += 1;
        funnel.inProgress += 1;
        funnel.assignedOrEnRoute += 1;
        funnel.confirmedOrOffered += 1;
        if (b.startedAt && b.completedAt) {
          const mins =
            (new Date(b.completedAt).getTime() -
              new Date(b.startedAt).getTime()) /
            60_000;
          if (mins >= 0 && mins <= 1440) {
            completionDurationSumMins += mins;
            completionDurationCount += 1;
          }
        }
        if (b.technicianProfileId) {
          ensureTechBucket(b.technicianProfileId.toString()).completedInWindow +=
            1;
        }
      } else if (status === "in_progress") {
        funnel.inProgress += 1;
        funnel.assignedOrEnRoute += 1;
        funnel.confirmedOrOffered += 1;
      } else if (status === "assigned" || status === "en_route") {
        funnel.assignedOrEnRoute += 1;
        funnel.confirmedOrOffered += 1;
      } else if (status === "confirmed" || status === "offer_sent") {
        funnel.confirmedOrOffered += 1;
      } else if (status === "cancelled") {
        funnel.cancelled += 1;
        const reason =
          (b.cancellationReason || "Cancelled without reason").trim().slice(0, 80);
        cancelReasonCounts.set(reason, (cancelReasonCounts.get(reason) || 0) + 1);
      }

      if (status !== "cancelled" && !b.isWarrantyRevisit) {
        bookingRevenue = round2(
          bookingRevenue + Number(b.pricing?.totalAmount || 0)
        );
      }

      totalReassignments += Number(b.offerReassignmentCount || 0);

      // Pincode & slot demand
      const pinBucket = touchPincode(b.address?.pincode);
      pinBucket.bookings += 1;
      if (status !== "cancelled") {
        pinBucket.revenue = round2(
          pinBucket.revenue + Number(b.pricing?.totalAmount || 0)
        );
      }

      if (b.scheduledSlot) {
        slotMap.set(b.scheduledSlot, (slotMap.get(b.scheduledSlot) || 0) + 1);
      }

      // Offer history SLA stats
      const history = Array.isArray(b.offerHistory) ? b.offerHistory : [];
      for (const h of history) {
        totalOffersSent += 1;
        const tid = h.technicianProfileId?.toString();
        const tb = tid ? ensureTechBucket(tid) : null;
        if (tb) tb.offersSent += 1;

        if (h.outcome === "accepted") {
          acceptedOffers += 1;
          if (tb) tb.accepted += 1;
          if (h.sentAt && h.resolvedAt) {
            const diffMins =
              (new Date(h.resolvedAt).getTime() -
                new Date(h.sentAt).getTime()) /
              60_000;
            if (diffMins >= 0 && diffMins <= 1440) {
              responseMinsSum += diffMins;
              responseMinsCount += 1;
              if (tb) {
                tb.responseMinsSum += diffMins;
                tb.responseMinsCount += 1;
              }
            }
          }
        } else if (h.outcome === "declined") {
          declinedOffers += 1;
          if (tb) tb.declined += 1;
        } else if (h.outcome === "timed_out") {
          timedOutOffers += 1;
          if (tb) tb.timedOut += 1;
        } else {
          pendingOffers += 1;
        }
      }
    }

    // 4. Delivery & Order Metrics
    let deliveredOrders = 0;
    let codOrders = 0;
    let prepaidOrders = 0;
    let orderRevenue = 0;
    let deliveryMinsSum = 0;
    let deliveryMinsCount = 0;

    for (const o of orders) {
      const isCancelled = o.fulfillmentStatus === "cancelled";
      if (o.fulfillmentStatus === "delivered") {
        deliveredOrders += 1;
        if (o.pickedUpAt && o.deliveredAt) {
          const mins =
            (new Date(o.deliveredAt).getTime() -
              new Date(o.pickedUpAt).getTime()) /
            60_000;
          if (mins >= 0 && mins <= 2880) {
            deliveryMinsSum += mins;
            deliveryMinsCount += 1;
          }
        }
      }
      if (!isCancelled) {
        if (o.paymentMethod === "online") prepaidOrders += 1;
        else codOrders += 1;
        const amt = Number(o.pricing?.grandTotal || 0);
        orderRevenue = round2(orderRevenue + amt);
        const pinBucket = touchPincode(o.shippingAddress?.pincode);
        pinBucket.orders += 1;
        pinBucket.revenue = round2(pinBucket.revenue + amt);
      }
    }

    // 5. Warranty SLA Compliance
    const nowMs = Date.now();
    let warrantySlaMet = 0;
    let warrantySlaBreached = 0;
    let openWarrantyClaims = 0;

    for (const wc of warrantyClaims) {
      const isOpen = !["resolved", "rejected"].includes(wc.status);
      if (isOpen) openWarrantyClaims += 1;

      const dueMs = wc.slaResponseDueAt
        ? new Date(wc.slaResponseDueAt).getTime()
        : null;
      if (wc.slaMetAt && dueMs !== null) {
        if (new Date(wc.slaMetAt).getTime() <= dueMs) warrantySlaMet += 1;
        else warrantySlaBreached += 1;
      } else if (isOpen && dueMs !== null && nowMs > dueMs) {
        warrantySlaBreached += 1;
      }
    }

    const warrantyEvaluated = warrantySlaMet + warrantySlaBreached;
    const warrantySlaComplianceRate =
      warrantyEvaluated > 0
        ? round2((warrantySlaMet / warrantyEvaluated) * 100)
        : 100;

    const totalCompletedSources = funnel.completed + deliveredOrders;
    const warrantyClaimRate =
      totalCompletedSources > 0
        ? round2((warrantyClaims.length / totalCompletedSources) * 100)
        : 0;

    // 6. Technician Leaderboard
    const technicianLeaderboard = techProfiles
      .map((tp) => {
        const uid = tp.userId as unknown as {
          name?: string;
          email?: string;
          status?: string;
        } | null;
        const stats = techStatsMap.get(tp._id.toString());
        const offers = stats?.offersSent || 0;
        const accepted = stats?.accepted || 0;
        const acceptanceRate =
          offers > 0 ? round2((accepted / offers) * 100) : 0;
        const avgResponseMins =
          stats && stats.responseMinsCount > 0
            ? round2(stats.responseMinsSum / stats.responseMinsCount)
            : null;

        return {
          technicianProfileId: tp._id.toString(),
          name: uid?.name || "Technician",
          availabilityStatus: tp.availabilityStatus || "offline",
          isSlaSuspended: Boolean(tp.isSlaSuspended),
          ratingAvg: round2(Number(tp.ratingAvg || 0)),
          totalJobsCompleted: Number(tp.totalJobsCompleted || 0),
          completedInWindow: stats?.completedInWindow || 0,
          offersSent: offers,
          acceptedOffers: accepted,
          timedOutOffers: stats?.timedOut || 0,
          consecutiveMissedOffers: Number(tp.consecutiveMissedOffers || 0),
          acceptanceRate,
          avgResponseMins,
        };
      })
      .sort((a, b) => {
        if (b.completedInWindow !== a.completedInWindow) {
          return b.completedInWindow - a.completedInWindow;
        }
        return b.acceptanceRate - a.acceptanceRate;
      });

    const topPincodes = Array.from(pincodeMap.values())
      .sort((a, b) => b.revenue - a.revenue || b.bookings - a.bookings)
      .slice(0, 10);

    const topTimeSlots = Array.from(slotMap.entries())
      .map(([slot, count]) => ({ slot, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const topCancellationReasons = Array.from(cancelReasonCounts.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const resolvedOffers = acceptedOffers + declinedOffers + timedOutOffers;
    const nonCancelledCount = bookings.length - funnel.cancelled;

    return NextResponse.json(
      {
        success: true,
        data: {
          locked: false,
          planCode: business.subscription?.planCode || "pro",
          csvExportUnlocked:
            business.subscription?.planCode === "enterprise",
          windowDays,
          sla: {
            totalOffersSent,
            acceptedOffers,
            declinedOffers,
            timedOutOffers,
            pendingOffers,
            totalReassignments,
            acceptanceRate:
              resolvedOffers > 0
                ? round2((acceptedOffers / resolvedOffers) * 100)
                : 0,
            timeoutRate:
              resolvedOffers > 0
                ? round2((timedOutOffers / resolvedOffers) * 100)
                : 0,
            avgAcceptanceMins:
              responseMinsCount > 0
                ? round2(responseMinsSum / responseMinsCount)
                : null,
          },
          funnel: {
            ...funnel,
            completionRate:
              bookings.length > 0
                ? round2((funnel.completed / bookings.length) * 100)
                : 0,
            cancellationRate:
              bookings.length > 0
                ? round2((funnel.cancelled / bookings.length) * 100)
                : 0,
            avgJobDurationMins:
              completionDurationCount > 0
                ? round2(completionDurationSumMins / completionDurationCount)
                : null,
            avgBookingTicket:
              nonCancelledCount > 0
                ? round2(bookingRevenue / nonCancelledCount)
                : 0,
            bookingRevenue,
            topCancellationReasons,
          },
          deliveryAndWarranty: {
            totalOrders: orders.length,
            deliveredOrders,
            orderRevenue,
            codOrders,
            prepaidOrders,
            avgDeliveryMins:
              deliveryMinsCount > 0
                ? round2(deliveryMinsSum / deliveryMinsCount)
                : null,
            totalWarrantyClaims: warrantyClaims.length,
            openWarrantyClaims,
            warrantyClaimRate,
            warrantySlaComplianceRate,
          },
          topPincodes,
          topTimeSlots,
          technicianLeaderboard,
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
