import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-guard";
import { handleApiError } from "@/lib/api-response";
import { User } from "@/models/User";
import { Business } from "@/models/Business";
import { TechnicianProfile } from "@/models/TechnicianProfile";
import { DeliveryPartnerProfile } from "@/models/DeliveryPartnerProfile";
import { Booking } from "@/models/Booking";
import { Order } from "@/models/Order";

export async function GET(request: Request) {
  try {
    const guard = await requireAdmin(request, {
      permission: "manage_moderation",
    });
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(request.url);
    const portal = searchParams.get("portal") || "all";
    const status = searchParams.get("status") || "all";
    const q = (searchParams.get("q") || "").trim();

    const query: Record<string, unknown> = {
      portal: { $in: ["customer", "business", "technician", "delivery"] },
    };

    if (
      portal === "customer" ||
      portal === "business" ||
      portal === "technician" ||
      portal === "delivery"
    ) {
      query.portal = portal;
    }

    if (status === "active" || status === "suspended" || status === "pending") {
      query.status = status;
    }

    if (q) {
      const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      query.$or = [{ name: regex }, { email: regex }, { phone: regex }];
    }

    const users = await User.find(query)
      .select(
        "name email phone portal role status isEmailVerified lastLoginAt createdAt"
      )
      .sort({ createdAt: -1 })
      .limit(120)
      .lean();

    const customerIds = users
      .filter((u) => u.portal === "customer")
      .map((u) => u._id);
    const ownerIds = users
      .filter((u) => u.portal === "business")
      .map((u) => u._id);
    const techIds = users
      .filter((u) => u.portal === "technician")
      .map((u) => u._id);
    const deliveryIds = users
      .filter((u) => u.portal === "delivery")
      .map((u) => u._id);

    const [
      customerBookingsAgg,
      customerOrdersAgg,
      ownerBusinessesAgg,
      techProfiles,
      deliveryProfiles,
    ] = await Promise.all([
      customerIds.length > 0
        ? Booking.aggregate([
            { $match: { customerId: { $in: customerIds } } },
            { $group: { _id: "$customerId", count: { $sum: 1 } } },
          ])
        : Promise.resolve([]),
      customerIds.length > 0
        ? Order.aggregate([
            { $match: { customerId: { $in: customerIds } } },
            { $group: { _id: "$customerId", count: { $sum: 1 } } },
          ])
        : Promise.resolve([]),
      ownerIds.length > 0
        ? Business.aggregate([
            { $match: { ownerId: { $in: ownerIds } } },
            { $group: { _id: "$ownerId", count: { $sum: 1 } } },
          ])
        : Promise.resolve([]),
      techIds.length > 0
        ? TechnicianProfile.find({ userId: { $in: techIds } })
            .populate("businessId", "name")
            .select(
              "userId businessId designation availabilityStatus totalJobsCompleted ratingAvg isActive"
            )
            .lean()
        : Promise.resolve([]),
      deliveryIds.length > 0
        ? DeliveryPartnerProfile.find({ userId: { $in: deliveryIds } })
            .populate("businessId", "name")
            .select(
              "userId businessId vehicle approvalStatus availabilityStatus totalDeliveriesCompleted ratingAvg"
            )
            .lean()
        : Promise.resolve([]),
    ]);

    const bookingCountMap = new Map(
      customerBookingsAgg.map((r) => [String(r._id), Number(r.count)])
    );
    const orderCountMap = new Map(
      customerOrdersAgg.map((r) => [String(r._id), Number(r.count)])
    );
    const bizCountMap = new Map(
      ownerBusinessesAgg.map((r) => [String(r._id), Number(r.count)])
    );

    const techProfilesByUser = new Map<
      string,
      Array<{
        profileId: string;
        businessName: string;
        designation: string;
        availabilityStatus: string;
        totalJobsCompleted: number;
        ratingAvg: number;
        isActive: boolean;
      }>
    >();

    for (const tp of techProfiles) {
      const uid = tp.userId.toString();
      const biz = tp.businessId as unknown as { name?: string } | null;
      const list = techProfilesByUser.get(uid) ?? [];
      list.push({
        profileId: tp._id.toString(),
        businessName: biz?.name ?? "Business",
        designation: tp.designation,
        availabilityStatus: tp.availabilityStatus,
        totalJobsCompleted: tp.totalJobsCompleted,
        ratingAvg: tp.ratingAvg,
        isActive: tp.isActive,
      });
      techProfilesByUser.set(uid, list);
    }

    const deliveryProfilesByUser = new Map<
      string,
      Array<{
        profileId: string;
        businessName: string;
        vehicleType: string;
        vehicleNumber: string;
        approvalStatus: string;
        availabilityStatus: string;
        totalDeliveriesCompleted: number;
        ratingAvg: number;
      }>
    >();

    for (const dp of deliveryProfiles) {
      const uid = dp.userId.toString();
      const biz = dp.businessId as unknown as { name?: string } | null;
      const list = deliveryProfilesByUser.get(uid) ?? [];
      list.push({
        profileId: dp._id.toString(),
        businessName: biz?.name ?? "Business",
        vehicleType: dp.vehicle?.vehicleType ?? "two_wheeler",
        vehicleNumber: dp.vehicle?.vehicleNumber ?? "",
        approvalStatus: dp.approvalStatus ?? "pending",
        availabilityStatus: dp.availabilityStatus ?? "offline",
        totalDeliveriesCompleted: Number(dp.totalDeliveriesCompleted ?? 0),
        ratingAvg: Number(dp.ratingAvg ?? 0),
      });
      deliveryProfilesByUser.set(uid, list);
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          users: users.map((u) => {
            const id = u._id.toString();
            return {
              id,
              name: u.name,
              email: u.email,
              phone: u.phone || "",
              portal: u.portal,
              role: u.role,
              status: u.status,
              isEmailVerified: u.isEmailVerified,
              lastLoginAt: u.lastLoginAt,
              createdAt: u.createdAt,
              customerStats:
                u.portal === "customer"
                  ? {
                      bookingsCount: bookingCountMap.get(id) ?? 0,
                      ordersCount: orderCountMap.get(id) ?? 0,
                    }
                  : null,
              ownerStats:
                u.portal === "business"
                  ? { businessesCount: bizCountMap.get(id) ?? 0 }
                  : null,
              technicianProfiles:
                u.portal === "technician"
                  ? techProfilesByUser.get(id) ?? []
                  : [],
              deliveryProfiles:
                u.portal === "delivery"
                  ? deliveryProfilesByUser.get(id) ?? []
                  : [],
            };
          }),
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
