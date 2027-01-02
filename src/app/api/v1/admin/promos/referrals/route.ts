import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-guard";
import { round2 } from "@/lib/billing-math";
import {
  MAX_CREDIT_REDEEM_RATIO,
  REFEREE_WELCOME_BONUS_INR,
  REFERRER_REWARD_INR,
} from "@/lib/promo-engine";
import { handleApiError } from "@/lib/api-response";
import { ReferralCreditLedger } from "@/models/ReferralCreditLedger";
import { User } from "@/models/User";

export async function GET(request: Request) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(request.url);
    const typeFilter = searchParams.get("type") || "all";

    const ledgerQuery: Record<string, unknown> = {};
    if (
      typeFilter === "signup_bonus" ||
      typeFilter === "referral_reward" ||
      typeFilter === "checkout_redeem" ||
      typeFilter === "refund_restore"
    ) {
      ledgerQuery.type = typeFilter;
    }

    const [
      walletLiabilityAgg,
      ledgerTotalsAgg,
      referredSignupsCount,
      convertedReferralsCount,
      topReferrerAgg,
      recentLedger,
    ] = await Promise.all([
      User.aggregate([
        { $match: { referralCreditBalance: { $gt: 0 } } },
        {
          $group: {
            _id: null,
            totalBalance: { $sum: "$referralCreditBalance" },
            holdersCount: { $sum: 1 },
          },
        },
      ]),
      ReferralCreditLedger.aggregate([
        {
          $group: {
            _id: "$type",
            totalAmount: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
      ]),
      User.countDocuments({ referredByUserId: { $ne: null } }),
      User.countDocuments({
        referredByUserId: { $ne: null },
        firstPurchaseRewarded: true,
      }),
      User.aggregate([
        { $match: { referredByUserId: { $ne: null } } },
        {
          $group: {
            _id: "$referredByUserId",
            invitedCount: { $sum: 1 },
            convertedCount: {
              $sum: { $cond: [{ $eq: ["$firstPurchaseRewarded", true] }, 1, 0] },
            },
          },
        },
        { $sort: { convertedCount: -1, invitedCount: -1 } },
        { $limit: 15 },
      ]),
      ReferralCreditLedger.find(ledgerQuery)
        .populate("userId", "name email referralCode")
        .populate("counterpartyUserId", "name email")
        .sort({ createdAt: -1 })
        .limit(60)
        .lean(),
    ]);

    const referrerIds = topReferrerAgg
      .map((r: { _id: mongoose.Types.ObjectId }) => r._id)
      .filter(Boolean);

    const referrerDocs =
      referrerIds.length > 0
        ? await User.find({ _id: { $in: referrerIds } })
            .select("name email phone referralCode referralCreditBalance")
            .lean()
        : [];
    const referrerMap = new Map(
      referrerDocs.map((u) => [u._id.toString(), u])
    );

    let totalReferralRewardsPaid = 0;
    let totalSignupBonusesPaid = 0;
    let totalCreditsRedeemed = 0;
    let totalRefundRestores = 0;

    for (const row of ledgerTotalsAgg as Array<{
      _id: string;
      totalAmount: number;
    }>) {
      if (row._id === "referral_reward") {
        totalReferralRewardsPaid = round2(row.totalAmount || 0);
      } else if (row._id === "signup_bonus") {
        totalSignupBonusesPaid = round2(row.totalAmount || 0);
      } else if (row._id === "checkout_redeem") {
        totalCreditsRedeemed = round2(Math.abs(row.totalAmount || 0));
      } else if (row._id === "refund_restore") {
        totalRefundRestores = round2(row.totalAmount || 0);
      }
    }

    const totalCreditsIssued = round2(
      totalReferralRewardsPaid + totalSignupBonusesPaid
    );
    const outstandingWalletLiability = round2(
      Number(walletLiabilityAgg[0]?.totalBalance || 0)
    );
    const walletHoldersCount = Number(
      walletLiabilityAgg[0]?.holdersCount || 0
    );
    const conversionRatePct =
      referredSignupsCount > 0
        ? round2((convertedReferralsCount / referredSignupsCount) * 100)
        : 0;

    return NextResponse.json(
      {
        success: true,
        data: {
          summary: {
            outstandingWalletLiability,
            walletHoldersCount,
            totalCreditsIssued,
            totalReferralRewardsPaid,
            totalSignupBonusesPaid,
            totalCreditsRedeemed,
            totalRefundRestores,
            referredSignupsCount,
            convertedReferralsCount,
            conversionRatePct,
          },
          rules: {
            referrerRewardInr: REFERRER_REWARD_INR,
            refereeWelcomeBonusInr: REFEREE_WELCOME_BONUS_INR,
            maxRedeemPercent: Math.round(MAX_CREDIT_REDEEM_RATIO * 100),
          },
          topReferrers: topReferrerAgg.map(
            (r: {
              _id: mongoose.Types.ObjectId;
              invitedCount: number;
              convertedCount: number;
            }) => {
              const u = referrerMap.get(r._id.toString());
              return {
                userId: r._id.toString(),
                name: u?.name || "Customer",
                email: u?.email || "",
                referralCode: u?.referralCode || "—",
                invitedCount: r.invitedCount,
                convertedCount: r.convertedCount,
                estimatedRewardsEarned: round2(
                  r.convertedCount * REFERRER_REWARD_INR
                ),
                currentCreditBalance: round2(
                  Number(u?.referralCreditBalance || 0)
                ),
              };
            }
          ),
          ledger: recentLedger.map((entry) => {
            const u = entry.userId as unknown as {
              name?: string;
              email?: string;
              referralCode?: string;
            } | null;
            const cp = entry.counterpartyUserId as unknown as {
              name?: string;
              email?: string;
            } | null;

            return {
              id: entry._id.toString(),
              type: entry.type,
              amount: entry.amount,
              balanceAfter: entry.balanceAfter,
              referenceType: entry.referenceType,
              referenceId: entry.referenceId,
              note: entry.note,
              userName: u?.name || "Customer",
              userEmail: u?.email || "",
              counterpartyName: cp?.name || "",
              createdAt: entry.createdAt,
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
