import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-guard";
import { fail, handleApiError } from "@/lib/api-response";
import { DeliveryPartnerProfile } from "@/models/DeliveryPartnerProfile";
import "@/models/Business";
import "@/models/User";

export async function GET(request: Request) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;

    const isSuper = guard.actor.role === "super_admin";
    const perms = new Set(guard.actor.permissions || []);
    if (!isSuper && !perms.has("manage_kyc") && !perms.has("manage_moderation")) {
      return fail(
        "Insufficient permissions to view delivery partners.",
        403
      );
    }

    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status") || "all";
    const availabilityParam = searchParams.get("availability") || "all";
    const q = (searchParams.get("q") || "").trim().toLowerCase();

    const query: Record<string, unknown> = {};
    if (
      statusParam === "pending" ||
      statusParam === "approved" ||
      statusParam === "rejected" ||
      statusParam === "suspended"
    ) {
      query.approvalStatus = statusParam;
    }

    if (
      availabilityParam === "online" ||
      availabilityParam === "busy" ||
      availabilityParam === "offline"
    ) {
      query.availabilityStatus = availabilityParam;
    }

    const [docs, total, pending, approved, onlineNow, suspended] =
      await Promise.all([
        DeliveryPartnerProfile.find(query)
          .populate("userId", "name email phone status isEmailVerified")
          .populate("businessId", "name address.city")
          .sort({ createdAt: -1 })
          .limit(150)
          .lean(),
        DeliveryPartnerProfile.countDocuments(),
        DeliveryPartnerProfile.countDocuments({ approvalStatus: "pending" }),
        DeliveryPartnerProfile.countDocuments({ approvalStatus: "approved" }),
        DeliveryPartnerProfile.countDocuments({
          approvalStatus: "approved",
          availabilityStatus: "online",
        }),
        DeliveryPartnerProfile.countDocuments({ approvalStatus: "suspended" }),
      ]);

    const nowMs = Date.now();
    const GPS_FRESH_WINDOW_MS = 15 * 60 * 1000;

    let partners = docs.map((doc) => {
      const user = doc.userId as unknown as {
        _id?: { toString(): string };
        name?: string;
        email?: string;
        phone?: string;
        status?: "active" | "suspended" | "pending";
      } | null;

      const biz = doc.businessId as unknown as {
        _id?: { toString(): string };
        name?: string;
        address?: { city?: string };
      } | null;

      const locDate =
        (doc as { locationUpdatedAt?: Date | string }).locationUpdatedAt ??
        (doc as { currentLocation?: { updatedAt?: Date | string } })
          .currentLocation?.updatedAt;
      const lastLocMs = locDate ? new Date(locDate).getTime() : 0;

      return {
        id: doc._id.toString(),
        userId: user?._id?.toString() || "",
        name: user?.name || "Delivery Partner",
        email: user?.email || "",
        phone: user?.phone || "",
        userStatus: user?.status || "active",
        business: {
          id: biz?._id?.toString() || "",
          name: biz?.name || "Business",
          city: biz?.address?.city || "",
        },
        approvalStatus: doc.approvalStatus || "pending",
        rejectionReason: doc.rejectionReason || "",
        kyc: {
          panMasked: doc.kyc?.panMasked || "",
          aadhaarMasked: doc.kyc?.aadhaarMasked || "",
          drivingLicenseNumber: doc.kyc?.drivingLicenseNumber || "",
        },
        vehicle: {
          vehicleType: doc.vehicle?.vehicleType || "two_wheeler",
          vehicleNumber: doc.vehicle?.vehicleNumber || "",
          vehicleModel: doc.vehicle?.vehicleModel || "",
        },
        bankDetails: {
          bankName: doc.bankDetails?.bankName || "",
          accountNumberMasked: doc.bankDetails?.accountNumberMasked || "",
          ifscCode: doc.bankDetails?.ifscCode || "",
          upiId: doc.bankDetails?.upiId || "",
          preferredMethod: doc.bankDetails?.preferredMethod || "bank_transfer",
        },
        servicePincodes: Array.isArray(doc.servicePincodes)
          ? doc.servicePincodes
          : [],
        maxRadiusKm: Number(doc.maxRadiusKm ?? 12),
        availabilityStatus: doc.availabilityStatus || "offline",
        gpsFresh:
          Boolean(lastLocMs) && nowMs - lastLocMs <= GPS_FRESH_WINDOW_MS,
        activeOrderCount: Number(doc.activeOrderCount ?? 0),
        maxConcurrentOrders: Number(doc.maxConcurrentOrders ?? 3),
        payoutType: doc.payoutType || "fixed_per_delivery",
        basePayoutAmount: Number(doc.basePayoutAmount ?? 40),
        perKmRate: Number(doc.perKmRate ?? 6),
        walletBalance: Number(doc.walletBalance ?? 0),
        totalDeliveriesCompleted: Number(doc.totalDeliveriesCompleted ?? 0),
        ratingAvg: Number(doc.ratingAvg ?? 0),
        ratingCount: Number(doc.ratingCount ?? 0),
        createdAt: doc.createdAt,
      };
    });

    if (q) {
      partners = partners.filter((p) =>
        [
          p.name,
          p.email,
          p.phone,
          p.vehicle.vehicleNumber,
          p.business.name,
          p.business.city,
          ...p.servicePincodes,
        ]
          .join(" ")
          .toLowerCase()
          .includes(q)
      );
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          summary: { total, pending, approved, onlineNow, suspended },
          partners,
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
