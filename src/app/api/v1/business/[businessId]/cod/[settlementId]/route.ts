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

const settlementDecisionSchema = z.object({
  action: z.enum(["verify", "reject"]),
  rejectionReason: z.string().trim().max(500).optional().default(""),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ businessId: string; settlementId: string }> }
) {
  try {
    const session = await getSession();
    if (!session || session.role !== "business_owner") {
      return fail("Business Owner authentication required.", 401);
    }

    const { businessId, settlementId } = await context.params;
    if (
      !mongoose.Types.ObjectId.isValid(businessId) ||
      !mongoose.Types.ObjectId.isValid(settlementId)
    ) {
      return fail("Invalid business or settlement ID.", 400);
    }

    await connectDB();

    const business = await Business.findOne({
      _id: businessId,
      ownerId: session.userId,
    })
      .select("name")
      .lean();

    if (!business) {
      return fail("Business workspace not found.", 404);
    }

    const body = await request.json();
    const parsed = settlementDecisionSchema.parse(body);

    const settlement = await CodSettlement.findOne({
      _id: settlementId,
      businessId: business._id,
    });

    if (!settlement) {
      return fail("COD settlement record not found.", 404);
    }

    if (settlement.status !== "submitted") {
      return fail(
        `Settlement ${settlement.settlementNumber} is already ${settlement.status}.`,
        400
      );
    }

    if (parsed.action === "reject") {
      if (parsed.rejectionReason.length < 4) {
        return fail(
          "Provide a clear rejection reason (min 4 characters).",
          400
        );
      }

      settlement.status = "rejected";
      settlement.rejectionReason = parsed.rejectionReason;
      settlement.verifiedByUserId = new mongoose.Types.ObjectId(session.userId);
      settlement.verifiedAt = new Date();
      await settlement.save();

      await notifyUser({
        recipientUserId: settlement.riderUserId,
        portal: "delivery",
        businessId: business._id,
        category: "payout",
        title: `COD remittance ${settlement.settlementNumber} rejected`,
        message: `${business.name} could not verify ₹${settlement.amount.toLocaleString("en-IN")}. Reason: ${parsed.rejectionReason}`,
        href: "/delivery/cod",
      });

      return ok({
        message: `Rejected COD submission ${settlement.settlementNumber}. Rider's cash-in-hand remains unchanged.`,
      });
    }

    // action === "verify" — atomically clear cash-in-hand (and wallet if offset)
    const amount = round2(settlement.amount);
    const updateFilter: Record<string, unknown> = {
      _id: settlement.deliveryPartnerProfileId,
      businessId: business._id,
      codCashInHand: { $gte: amount },
    };

    const incFields: Record<string, number> = {
      codCashInHand: -amount,
      totalCodRemitted: amount,
    };

    if (settlement.method === "wallet_offset") {
      updateFilter.walletBalance = { $gte: amount };
      incFields.walletBalance = -amount;
    }

    const updatedProfile = await DeliveryPartnerProfile.findOneAndUpdate(
      updateFilter,
      {
        $inc: incFields,
        $set: { lastCodRemittedAt: new Date() },
      },
      { new: true }
    );

    if (!updatedProfile) {
      return fail(
        settlement.method === "wallet_offset"
          ? "Cannot verify: rider no longer has enough COD balance or delivery wallet funds for wallet offset."
          : "Cannot verify: settlement amount exceeds rider's current COD cash-in-hand.",
        409
      );
    }

    const afterBal = round2(Number(updatedProfile.codCashInHand ?? 0));

    settlement.status = "verified";
    settlement.verifiedByUserId = new mongoose.Types.ObjectId(session.userId);
    settlement.verifiedAt = new Date();
    settlement.cashBalanceAfter = afterBal;
    await settlement.save();

    await notifyUser({
      recipientUserId: settlement.riderUserId,
      portal: "delivery",
      businessId: business._id,
      category: "payout",
      title: `COD remittance ${settlement.settlementNumber} verified`,
      message: `${business.name} verified ₹${amount.toLocaleString("en-IN")}. Remaining COD cash-in-hand: ₹${afterBal.toLocaleString("en-IN")}.`,
      href: "/delivery/cod",
    });

    return ok({
      message: `Verified ${settlement.settlementNumber} (₹${amount.toLocaleString("en-IN")}) and updated rider COD balance.`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
