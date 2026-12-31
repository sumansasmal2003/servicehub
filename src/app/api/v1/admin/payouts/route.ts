import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-guard";
import { round2 } from "@/lib/billing-math";
import { handleApiError } from "@/lib/api-response";
import { PayoutRequest } from "@/models/PayoutRequest";
import { Booking } from "@/models/Booking";
import { Order } from "@/models/Order";
import { Business } from "@/models/Business";
import { TechnicianProfile } from "@/models/TechnicianProfile";
import { DeliveryPartnerProfile } from "@/models/DeliveryPartnerProfile";
import { Sector } from "@/models/Sector";
import "@/models/User";

export async function GET(request: Request) {
  try {
    const guard = await requireAdmin(request, { permission: "manage_payouts" });
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || "all";
    const recipientType = searchParams.get("recipientType") || "all";

    const query: Record<string, unknown> = {};
    if (
      status === "pending" ||
      status === "approved" ||
      status === "paid" ||
      status === "rejected"
    ) {
      query.status = status;
    }
    if (
      recipientType === "business" ||
      recipientType === "technician" ||
      recipientType === "delivery_partner"
    ) {
      query.recipientType = recipientType;
    }

    const [
      payouts,
      bookingAgg,
      orderAgg,
      bizWalletAgg,
      techWalletAgg,
      deliveryWalletAgg,
      payoutSummaryAgg,
      sectorBookingAgg,
      sectorOrderAgg,
      sectors,
    ] = await Promise.all([
      PayoutRequest.find(query)
        .populate("businessId", "name")
        .populate("requestedByUserId", "name email phone")
        .populate("processedBy", "name")
        .sort({ createdAt: -1 })
        .limit(120)
        .lean(),
      Booking.aggregate([
        { $match: { status: "completed" } },
        {
          $group: {
            _id: null,
            gmv: { $sum: "$pricing.totalAmount" },
            commission: { $sum: "$pricing.platformCommissionAmount" },
            count: { $sum: 1 },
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
            count: { $sum: 1 },
          },
        },
      ]),
      Business.aggregate([
        { $group: { _id: null, total: { $sum: "$walletBalance" } } },
      ]),
      TechnicianProfile.aggregate([
        { $group: { _id: null, total: { $sum: "$walletBalance" } } },
      ]),
      DeliveryPartnerProfile.aggregate([
        { $group: { _id: null, total: { $sum: "$walletBalance" } } },
      ]),
      PayoutRequest.aggregate([
        {
          $group: {
            _id: "$status",
            total: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
      ]),
      Booking.aggregate([
        { $match: { status: "completed" } },
        {
          $group: {
            _id: "$sectorId",
            gmv: { $sum: "$pricing.totalAmount" },
            commission: { $sum: "$pricing.platformCommissionAmount" },
            transactions: { $sum: 1 },
          },
        },
      ]),
      Order.aggregate([
        { $match: { fulfillmentStatus: "delivered" } },
        {
          $group: {
            _id: "$sectorId",
            gmv: { $sum: "$pricing.grandTotal" },
            commission: { $sum: "$pricing.platformCommissionAmount" },
            transactions: { $sum: 1 },
          },
        },
      ]),
      Sector.find().select("name").lean(),
    ]);

    const serviceGmv = round2(bookingAgg[0]?.gmv || 0);
    const serviceCommission = round2(bookingAgg[0]?.commission || 0);
    const completedBookingsCount = bookingAgg[0]?.count || 0;

    const orderGmv = round2(orderAgg[0]?.gmv || 0);
    const orderCommission = round2(orderAgg[0]?.commission || 0);
    const deliveredOrdersCount = orderAgg[0]?.count || 0;

    const heldBusinessWallets = round2(bizWalletAgg[0]?.total || 0);
    const heldTechWallets = round2(techWalletAgg[0]?.total || 0);
    const heldDeliveryWallets = round2(deliveryWalletAgg[0]?.total || 0);

    const payoutByStatus = new Map<string, { total: number; count: number }>();
    for (const row of payoutSummaryAgg) {
      payoutByStatus.set(String(row._id), {
        total: round2(row.total || 0),
        count: row.count || 0,
      });
    }

    const pendingQueue = payoutByStatus.get("pending") ?? { total: 0, count: 0 };
    const approvedQueue = payoutByStatus.get("approved") ?? {
      total: 0,
      count: 0,
    };
    const paidQueue = payoutByStatus.get("paid") ?? { total: 0, count: 0 };

    // Merge Service + Product GMV per sector
    const sectorNameMap = new Map(
      sectors.map((s) => [s._id.toString(), s.name])
    );
    const sectorTotals = new Map<
      string,
      {
        sectorName: string;
        gmv: number;
        commission: number;
        transactions: number;
      }
    >();

    for (const row of [...sectorBookingAgg, ...sectorOrderAgg]) {
      const key = row._id?.toString();
      if (!key) continue;
      const existing = sectorTotals.get(key) ?? {
        sectorName: sectorNameMap.get(key) ?? "Other Sector",
        gmv: 0,
        commission: 0,
        transactions: 0,
      };
      existing.gmv = round2(existing.gmv + (row.gmv || 0));
      existing.commission = round2(
        existing.commission + (row.commission || 0)
      );
      existing.transactions += row.transactions || 0;
      sectorTotals.set(key, existing);
    }

    const sectorRevenue = Array.from(sectorTotals.values()).sort(
      (a, b) => b.gmv - a.gmv
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          analytics: {
            serviceGmv,
            orderGmv,
            totalGmv: round2(serviceGmv + orderGmv),
            serviceCommission,
            orderCommission,
            totalPlatformRevenue: round2(serviceCommission + orderCommission),
            completedBookingsCount,
            deliveredOrdersCount,
            heldWalletLiability: round2(
              heldBusinessWallets + heldTechWallets + heldDeliveryWallets
            ),
            heldBusinessWallets,
            heldTechWallets,
            heldDeliveryWallets,
            pendingPayoutsCount: pendingQueue.count + approvedQueue.count,
            pendingPayoutsAmount: round2(
              pendingQueue.total + approvedQueue.total
            ),
            totalPaidOutAmount: paidQueue.total,
            totalPaidOutCount: paidQueue.count,
            sectorRevenue,
          },
          payouts: payouts.map((p) => {
            const biz = p.businessId as unknown as { name?: string } | null;
            const reqUser = p.requestedByUserId as unknown as {
              name?: string;
              email?: string;
              phone?: string;
            } | null;
            const procBy = p.processedBy as unknown as { name?: string } | null;

            return {
              id: p._id.toString(),
              payoutNumber: p.payoutNumber,
              recipientType: p.recipientType,
              recipientName: p.recipientName,
              recipientEmail: p.recipientEmail,
              businessName: biz?.name ?? "Business",
              requestedBy: reqUser?.name ?? p.recipientName,
              requestedByPhone: reqUser?.phone ?? "",
              amount: p.amount,
              method: p.method,
              payoutDetails: p.payoutDetails,
              status: p.status,
              transactionReference: p.transactionReference,
              adminNotes: p.adminNotes,
              rejectionReason: p.rejectionReason,
              processedByName: procBy?.name ?? null,
              paidAt: p.paidAt,
              createdAt: p.createdAt,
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
