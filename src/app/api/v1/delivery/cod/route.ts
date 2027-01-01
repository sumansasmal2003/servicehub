import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { round2 } from "@/lib/billing-math";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { notifyUser } from "@/lib/notifications";
import { DeliveryPartnerProfile } from "@/models/DeliveryPartnerProfile";
import { CodSettlement } from "@/models/CodSettlement";
import { Order } from "@/models/Order";
import "@/models/Business";

const submitCodSettlementSchema = z.object({
  profileId: z.string().trim().min(1),
  amount: z.number().positive("Remittance amount must be greater than 0."),
  method: z.enum([
    "cash_handover",
    "upi_transfer",
    "bank_deposit",
    "wallet_offset",
  ]),
  referenceNumber: z.string().trim().max(120).optional().default(""),
  notes: z.string().trim().max(500).optional().default(""),
});

function generateSettlementNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `COD-${datePart}-${rand}`;
}

export async function GET() {
  try {
    const session = await getSession();
    if (!session || session.role !== "delivery_partner") {
      return fail("Delivery Partner authentication required.", 401);
    }

    await connectDB();

    const profiles = await DeliveryPartnerProfile.find({
      userId: session.userId,
      approvalStatus: "approved",
    })
      .populate("businessId", "name contactPhone address.city")
      .lean();

    const profileIds = profiles.map((p) => p._id);

    const [settlements, pendingAgg, recentCodOrders] = await Promise.all([
      CodSettlement.find({ riderUserId: session.userId })
        .populate("businessId", "name")
        .sort({ createdAt: -1 })
        .limit(80)
        .lean(),
      profileIds.length > 0
        ? CodSettlement.aggregate([
            {
              $match: {
                deliveryPartnerProfileId: { $in: profileIds },
                status: "submitted",
              },
            },
            {
              $group: {
                _id: "$deliveryPartnerProfileId",
                pendingAmount: { $sum: "$amount" },
                count: { $sum: 1 },
              },
            },
          ])
        : Promise.resolve([]),
      profileIds.length > 0
        ? Order.find({
            deliveryPartnerProfileId: { $in: profileIds },
            paymentMethod: "cod",
            fulfillmentStatus: "delivered",
          })
            .populate("businessId", "name")
            .select("orderNumber businessId pricing.grandTotal deliveredAt")
            .sort({ deliveredAt: -1 })
            .limit(25)
            .lean()
        : Promise.resolve([]),
    ]);

    const pendingByProfile = new Map<string, number>(
      pendingAgg.map((r: { _id: { toString(): string }; pendingAmount: number }) => [
        r._id.toString(),
        round2(r.pendingAmount || 0),
      ])
    );

    const profileRows = profiles.map((p) => {
      const biz = p.businessId as unknown as {
        _id?: { toString(): string };
        name?: string;
        contactPhone?: string;
        address?: { city?: string };
      } | null;
      const pid = p._id.toString();
      const cashInHand = round2(Number(p.codCashInHand ?? 0));
      const pendingSubmitted = pendingByProfile.get(pid) ?? 0;
      const cashLimit = round2(Number(p.codCashLimit ?? 5000));

      return {
        profileId: pid,
        businessId: biz?._id?.toString() || "",
        businessName: biz?.name || "Business",
        businessPhone: biz?.contactPhone || "",
        businessCity: biz?.address?.city || "",
        codCashInHand: cashInHand,
        codCashLimit: cashLimit,
        pendingSubmitted,
        availableToSubmit: round2(Math.max(0, cashInHand - pendingSubmitted)),
        walletBalance: round2(Number(p.walletBalance ?? 0)),
        totalCodCollected: round2(Number(p.totalCodCollected ?? 0)),
        totalCodRemitted: round2(Number(p.totalCodRemitted ?? 0)),
        lastCodRemittedAt: p.lastCodRemittedAt || null,
        isOverLimit: cashLimit > 0 && cashInHand >= cashLimit,
      };
    });

    const summary = {
      totalCashInHand: round2(
        profileRows.reduce((s, r) => s + r.codCashInHand, 0)
      ),
      totalPendingVerification: round2(
        profileRows.reduce((s, r) => s + r.pendingSubmitted, 0)
      ),
      totalCollected: round2(
        profileRows.reduce((s, r) => s + r.totalCodCollected, 0)
      ),
      totalRemitted: round2(
        profileRows.reduce((s, r) => s + r.totalCodRemitted, 0)
      ),
      storesOverLimit: profileRows.filter((r) => r.isOverLimit).length,
    };

    return NextResponse.json(
      {
        success: true,
        data: {
          summary,
          profiles: profileRows,
          recentCodOrders: recentCodOrders.map((o) => {
            const biz = o.businessId as unknown as { name?: string } | null;
            return {
              id: o._id.toString(),
              orderNumber: o.orderNumber,
              businessName: biz?.name || "Store",
              codAmount: round2(Number(o.pricing?.grandTotal ?? 0)),
              deliveredAt: o.deliveredAt,
            };
          }),
          settlements: settlements.map((s) => {
            const biz = s.businessId as unknown as { name?: string } | null;
            return {
              id: s._id.toString(),
              settlementNumber: s.settlementNumber,
              businessName: biz?.name || "Store",
              amount: s.amount,
              method: s.method,
              referenceNumber: s.referenceNumber,
              notes: s.notes,
              status: s.status,
              initiatedBy: s.initiatedBy,
              rejectionReason: s.rejectionReason,
              verifiedAt: s.verifiedAt,
              createdAt: s.createdAt,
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

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || session.role !== "delivery_partner") {
      return fail("Delivery Partner authentication required.", 401);
    }

    await connectDB();
    const body = await request.json();
    const parsed = submitCodSettlementSchema.parse(body);

    if (!mongoose.Types.ObjectId.isValid(parsed.profileId)) {
      return fail("Invalid store profile ID.", 400);
    }

    if (
      (parsed.method === "upi_transfer" || parsed.method === "bank_deposit") &&
      parsed.referenceNumber.length < 4
    ) {
      return fail(
        "Enter the UPI UTR or Bank deposit reference (min 4 characters).",
        400
      );
    }

    const profile = await DeliveryPartnerProfile.findOne({
      _id: parsed.profileId,
      userId: session.userId,
      approvalStatus: "approved",
    }).populate("businessId", "name ownerId");

    if (!profile) {
      return fail("Approved delivery partner profile not found.", 404);
    }

    const cashInHand = round2(Number(profile.codCashInHand ?? 0));
    if (cashInHand <= 0) {
      return fail("You have ₹0 unremitted COD cash for this store.", 400);
    }

    const pendingAgg = await CodSettlement.aggregate([
      {
        $match: {
          deliveryPartnerProfileId: profile._id,
          status: "submitted",
        },
      },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]);
    const alreadyPending = round2(pendingAgg[0]?.total || 0);
    const maxSubmittable = round2(Math.max(0, cashInHand - alreadyPending));

    const amount = round2(parsed.amount);
    if (amount > maxSubmittable) {
      return fail(
        `Amount exceeds remaining unsubmitted COD cash (₹${maxSubmittable.toLocaleString("en-IN")}).`,
        400
      );
    }

    if (parsed.method === "wallet_offset") {
      const walletBal = round2(Number(profile.walletBalance ?? 0));
      if (amount > walletBal) {
        return fail(
          `Insufficient delivery wallet balance (₹${walletBal.toLocaleString("en-IN")}) for wallet offset.`,
          400
        );
      }
    }

    const biz = profile.businessId as unknown as {
      _id: mongoose.Types.ObjectId;
      name: string;
      ownerId: mongoose.Types.ObjectId;
    };

    const settlement = await CodSettlement.create({
      settlementNumber: generateSettlementNumber(),
      businessId: biz._id,
      deliveryPartnerProfileId: profile._id,
      riderUserId: new mongoose.Types.ObjectId(session.userId),
      amount,
      method: parsed.method,
      referenceNumber: parsed.referenceNumber,
      notes: parsed.notes,
      status: "submitted",
      initiatedBy: "delivery_partner",
      cashBalanceBefore: cashInHand,
    });

    await notifyUser({
      recipientUserId: biz.ownerId,
      portal: "business",
      businessId: biz._id,
      category: "payout",
      title: `COD handover submitted (${settlement.settlementNumber})`,
      message: `${session.name} submitted ₹${amount.toLocaleString("en-IN")} via ${parsed.method.replace(/_/g, " ")} for verification.`,
      href: `/business/${biz._id.toString()}/cod`,
    });

    return ok({
      message: `COD remittance ${settlement.settlementNumber} (₹${amount.toLocaleString("en-IN")}) submitted to ${biz.name} for verification.`,
      settlementId: settlement._id.toString(),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
