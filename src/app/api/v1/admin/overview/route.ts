import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-guard";
import { round2 } from "@/lib/billing-math";
import { handleApiError } from "@/lib/api-response";
import { User } from "@/models/User";
import { Business } from "@/models/Business";
import { DeliveryPartnerProfile } from "@/models/DeliveryPartnerProfile";
import { Service } from "@/models/Service";
import { Product } from "@/models/Product";
import { Booking } from "@/models/Booking";
import { Order } from "@/models/Order";
import { Review } from "@/models/Review";
import { PayoutRequest } from "@/models/PayoutRequest";
import { AuditLog } from "@/models/AuditLog";

export async function GET(request: Request) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;

    const [
      customersCount,
      ownersCount,
      techniciansCount,
      deliveryPartnersCount,
      onlineDeliveryPartnersCount,
      pendingDeliveryKycCount,
      suspendedDeliveryPartnersCount,
      suspendedUsersCount,
      totalBusinesses,
      pendingKycCount,
      suspendedBusinessesCount,
      activeServicesCount,
      activeProductsCount,
      activeBookingsCount,
      openOrdersCount,
      publishedReviewsCount,
      pendingPayoutsAgg,
      bookingRevAgg,
      orderRevAgg,
      recentLogs,
    ] = await Promise.all([
      User.countDocuments({ portal: "customer" }),
      User.countDocuments({ portal: "business" }),
      User.countDocuments({ portal: "technician" }),
      User.countDocuments({ portal: "delivery" }),
      DeliveryPartnerProfile.countDocuments({
        approvalStatus: "approved",
        availabilityStatus: "online",
      }),
      DeliveryPartnerProfile.countDocuments({ approvalStatus: "pending" }),
      DeliveryPartnerProfile.countDocuments({ approvalStatus: "suspended" }),
      User.countDocuments({
        portal: { $in: ["customer", "business", "technician", "delivery"] },
        status: "suspended",
      }),
      Business.countDocuments(),
      Business.countDocuments({ "kyc.status": "pending" }),
      Business.countDocuments({ isActive: false }),
      Service.countDocuments({ isActive: true }),
      Product.countDocuments({ isActive: true }),
      Booking.countDocuments({ status: { $nin: ["completed", "cancelled"] } }),
      Order.countDocuments({
        fulfillmentStatus: { $nin: ["delivered", "cancelled"] },
      }),
      Review.countDocuments({ status: "published" }),
      PayoutRequest.aggregate([
        { $match: { status: { $in: ["pending", "approved"] } } },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            amount: { $sum: "$amount" },
          },
        },
      ]),
      Booking.aggregate([
        { $match: { status: "completed" } },
        {
          $group: {
            _id: null,
            gmv: { $sum: "$pricing.totalAmount" },
            commission: { $sum: "$pricing.platformCommissionAmount" },
          },
        },
      ]),
      Order.aggregate([
        { $match: { fulfillmentStatus: "delivered" } },
        {
          $group: {
            _id: null,
            gmv: { $sum: "$pricing.grandTotal" },
            commission: { $sum: "$pricing.platformCommissionAmount" },
          },
        },
      ]),
      AuditLog.find().sort({ createdAt: -1 }).limit(10).lean(),
    ]);

    const totalGmv = round2(
      (bookingRevAgg[0]?.gmv || 0) + (orderRevAgg[0]?.gmv || 0)
    );
    const totalCommission = round2(
      (bookingRevAgg[0]?.commission || 0) + (orderRevAgg[0]?.commission || 0)
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          actor: {
            name: guard.actor.name,
            role: guard.actor.role,
            permissions: guard.actor.permissions,
          },
          metrics: {
            customersCount,
            ownersCount,
            techniciansCount,
            deliveryPartnersCount,
            onlineDeliveryPartnersCount,
            pendingDeliveryKycCount,
            suspendedDeliveryPartnersCount,
            suspendedUsersCount,
            totalBusinesses,
            pendingKycCount,
            suspendedBusinessesCount,
            activeServicesCount,
            activeProductsCount,
            activeBookingsCount,
            openOrdersCount,
            publishedReviewsCount,
            pendingPayoutsCount: pendingPayoutsAgg[0]?.count || 0,
            pendingPayoutsAmount: round2(pendingPayoutsAgg[0]?.amount || 0),
            totalGmv,
            totalCommission,
          },
          recentLogs: recentLogs.map((l) => ({
            id: l._id.toString(),
            actorName: l.actorName,
            actorRole: l.actorRole,
            action: l.action,
            summary: l.summary,
            createdAt: l.createdAt,
          })),
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
