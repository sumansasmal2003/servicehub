import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { round2 } from "@/lib/billing-math";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { notifyUser } from "@/lib/notifications";
import { Business } from "@/models/Business";
import { DeliveryPartnerProfile } from "@/models/DeliveryPartnerProfile";
import { CodSettlement } from "@/models/CodSettlement";
import "@/models/User";

const directHandoverSchema = z.object({
  profileId: z.string().trim().min(1),
  amount: z.number().positive("Amount must be greater than 0."),
  method: z.enum([
    "cash_handover",
    "upi_transfer",
    "bank_deposit",
    "wallet_offset",
  ]),
  referenceNumber: z.string().trim().max(120).optional().default(""),
  notes: z.string().trim().max(500).optional().default(""),
});

const updateLimitSchema = z.object({
  profileId: z.string().trim().min(1),
  codCashLimit: z.number().min(0).max(500000),
});

function generateSettlementNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `COD-${datePart}-${rand}`;
}

async function authorizeBusinessOwner(businessId: string) {
  const session = await getSession();
  if (!session || session.role !== "business_owner") {
    return { error: fail("Business Owner authentication required.", 401) };
  }
  if (!mongoose.Types.ObjectId.isValid(businessId)) {
    return { error: fail("Invalid business ID.", 400) };
  }
  await connectDB();
  const business = await Business.findOne({
    _id: businessId,
    ownerId: session.userId,
  })
    .select("name ownerId")
    .lean();

  if (!business) {
    return { error: fail("Business workspace not found.", 404) };
  }
  return { session, business };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const { businessId } = await context.params;
    const auth = await authorizeBusinessOwner(businessId);
    if ("error" in auth) return auth.error;

    const { searchParams } = new URL(request.url);
    const statusFilter = searchParams.get("status") || "all";

    const settlementQuery: Record<string, unknown> = {
      businessId: auth.business._id,
    };
    if (
      statusFilter === "submitted" ||
      statusFilter === "verified" ||
      statusFilter === "rejected"
    ) {
      settlementQuery.status = statusFilter;
    }

    const [profiles, settlements, pendingAgg] = await Promise.all([
      DeliveryPartnerProfile.find({
        businessId: auth.business._id,
        approvalStatus: { $in: ["approved", "suspended"] },
      })
        .populate("userId", "name email phone")
        .sort({ codCashInHand: -1 })
        .lean(),
      CodSettlement.find(settlementQuery)
        .populate("riderUserId", "name phone email")
        .populate("verifiedByUserId", "name")
        .sort({ createdAt: -1 })
        .limit(120)
        .lean(),
      CodSettlement.aggregate([
        {
          $match: {
            businessId: auth.business._id,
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
      ]),
    ]);

    const pendingMap = new Map<string, { amount: number; count: number }>(
      pendingAgg.map(
        (r: { _id: { toString(): string }; pendingAmount: number; count: number }) => [
          r._id.toString(),
          { amount: round2(r.pendingAmount || 0), count: r.count || 0 },
        ]
      )
    );

    const riders = profiles.map((p) => {
      const user = p.userId as unknown as {
        _id?: { toString(): string };
        name?: string;
        email?: string;
        phone?: string;
      } | null;
      const pid = p._id.toString();
      const cashInHand = round2(Number(p.codCashInHand ?? 0));
      const cashLimit = round2(Number(p.codCashLimit ?? 5000));
      const pend = pendingMap.get(pid) ?? { amount: 0, count: 0 };

      return {
        profileId: pid,
        userId: user?._id?.toString() || "",
        name: user?.name || "Delivery Partner",
        email: user?.email || "",
        phone: user?.phone || "",
        vehicleNumber: p.vehicle?.vehicleNumber || "",
        approvalStatus: p.approvalStatus,
        availabilityStatus: p.availabilityStatus,
        codCashInHand: cashInHand,
        codCashLimit: cashLimit,
        pendingVerificationAmount: pend.amount,
        pendingVerificationCount: pend.count,
        walletBalance: round2(Number(p.walletBalance ?? 0)),
        totalCodCollected: round2(Number(p.totalCodCollected ?? 0)),
        totalCodRemitted: round2(Number(p.totalCodRemitted ?? 0)),
        lastCodRemittedAt: p.lastCodRemittedAt || null,
        isOverLimit: cashLimit > 0 && cashInHand >= cashLimit,
      };
    });

    const summary = {
      totalCashWithRiders: round2(
        riders.reduce((s, r) => s + r.codCashInHand, 0)
      ),
      pendingVerificationAmount: round2(
        riders.reduce((s, r) => s + r.pendingVerificationAmount, 0)
      ),
      pendingVerificationCount: riders.reduce(
        (s, r) => s + r.pendingVerificationCount,
        0
      ),
      totalCodCollected: round2(
        riders.reduce((s, r) => s + r.totalCodCollected, 0)
      ),
      totalCodRemitted: round2(
        riders.reduce((s, r) => s + r.totalCodRemitted, 0)
      ),
      ridersOverLimitCount: riders.filter((r) => r.isOverLimit).length,
    };

    return NextResponse.json(
      {
        success: true,
        data: {
          summary,
          riders,
          settlements: settlements.map((s) => {
            const rider = s.riderUserId as unknown as {
              name?: string;
              phone?: string;
            } | null;
            const verifier = s.verifiedByUserId as unknown as {
              name?: string;
            } | null;

            return {
              id: s._id.toString(),
              settlementNumber: s.settlementNumber,
              riderName: rider?.name || "Delivery Partner",
              riderPhone: rider?.phone || "",
              amount: s.amount,
              method: s.method,
              referenceNumber: s.referenceNumber,
              notes: s.notes,
              status: s.status,
              initiatedBy: s.initiatedBy,
              verifiedByName: verifier?.name || null,
              verifiedAt: s.verifiedAt,
              rejectionReason: s.rejectionReason,
              cashBalanceBefore: s.cashBalanceBefore,
              cashBalanceAfter: s.cashBalanceAfter,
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

export async function POST(
  request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const { businessId } = await context.params;
    const auth = await authorizeBusinessOwner(businessId);
    if ("error" in auth) return auth.error;

    const body = await request.json();
    const parsed = directHandoverSchema.parse(body);

    if (!mongoose.Types.ObjectId.isValid(parsed.profileId)) {
      return fail("Invalid delivery partner profile ID.", 400);
    }

    const amount = round2(parsed.amount);

    const filter: Record<string, unknown> = {
      _id: parsed.profileId,
      businessId: auth.business._id,
      codCashInHand: { $gte: amount },
    };

    const incUpdate: Record<string, number> = {
      codCashInHand: -amount,
      totalCodRemitted: amount,
    };

    if (parsed.method === "wallet_offset") {
      filter.walletBalance = { $gte: amount };
      incUpdate.walletBalance = -amount;
    }

    const updatedProfile = await DeliveryPartnerProfile.findOneAndUpdate(
      filter,
      {
        $inc: incUpdate,
        $set: { lastCodRemittedAt: new Date() },
      },
      { new: true }
    ).populate("userId", "name");

    if (!updatedProfile) {
      return fail(
        parsed.method === "wallet_offset"
          ? "Amount exceeds rider's COD cash-in-hand or available delivery wallet balance."
          : "Amount exceeds rider's current COD cash-in-hand.",
        400
      );
    }

    const rider = updatedProfile.userId as unknown as {
      _id: mongoose.Types.ObjectId;
      name?: string;
    };

    const balanceAfter = round2(Number(updatedProfile.codCashInHand ?? 0));
    const balanceBefore = round2(balanceAfter + amount);

    const settlement = await CodSettlement.create({
      settlementNumber: generateSettlementNumber(),
      businessId: auth.business._id,
      deliveryPartnerProfileId: updatedProfile._id,
      riderUserId: rider._id,
      amount,
      method: parsed.method,
      referenceNumber: parsed.referenceNumber,
      notes: parsed.notes,
      status: "verified",
      initiatedBy: "business_owner",
      verifiedByUserId: new mongoose.Types.ObjectId(auth.session.userId),
      verifiedAt: new Date(),
      cashBalanceBefore: balanceBefore,
      cashBalanceAfter: balanceAfter,
    });

    await notifyUser({
      recipientUserId: rider._id,
      portal: "delivery",
      businessId: auth.business._id,
      category: "payout",
      title: `COD cash cleared (${settlement.settlementNumber})`,
      message: `${auth.business.name} recorded ₹${amount.toLocaleString("en-IN")} COD handover. Remaining cash-in-hand: ₹${balanceAfter.toLocaleString("en-IN")}.`,
      href: "/delivery/cod",
    });

    return ok({
      message: `Recorded ₹${amount.toLocaleString("en-IN")} COD receipt from ${rider.name || "rider"} (${settlement.settlementNumber}).`,
      settlementId: settlement._id.toString(),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const { businessId } = await context.params;
    const auth = await authorizeBusinessOwner(businessId);
    if ("error" in auth) return auth.error;

    const body = await request.json();
    const parsed = updateLimitSchema.parse(body);

    if (!mongoose.Types.ObjectId.isValid(parsed.profileId)) {
      return fail("Invalid delivery partner profile ID.", 400);
    }

    const updated = await DeliveryPartnerProfile.findOneAndUpdate(
      { _id: parsed.profileId, businessId: auth.business._id },
      { $set: { codCashLimit: round2(parsed.codCashLimit) } },
      { new: true }
    );

    if (!updated) {
      return fail("Delivery partner profile not found.", 404);
    }

    return ok({
      message: `Updated COD cash holding limit to ₹${round2(parsed.codCashLimit).toLocaleString("en-IN")}.`,
      codCashLimit: updated.codCashLimit,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
