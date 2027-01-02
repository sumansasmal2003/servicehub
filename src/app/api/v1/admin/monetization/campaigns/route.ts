import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-guard";
import { round2 } from "@/lib/billing-math";
import { notifyUsers } from "@/lib/notifications";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { AuditLog } from "@/models/AuditLog";
import { SponsoredCampaign } from "@/models/SponsoredCampaign";
import "@/models/Business";

const revokeCampaignSchema = z.object({
  campaignId: z.string().trim().min(1),
  reason: z
    .string()
    .trim()
    .min(5, "Provide a clear revocation reason (min 5 characters)")
    .max(500),
});

export async function GET(request: Request) {
  try {
    const guard = await requireAdmin(request, { permission: "manage_payouts" });
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(request.url);
    const status = (searchParams.get("status") || "all").trim();

    const filter: Record<string, unknown> = {};
    if (
      [
        "active",
        "paused",
        "expired",
        "revoked_by_admin",
        "pending_payment",
      ].includes(status)
    ) {
      filter.status = status;
    }

    const campaigns = await SponsoredCampaign.find(filter)
      .populate("businessId", "name slug address.city contactEmail")
      .sort({ createdAt: -1 })
      .limit(120)
      .lean();

    const nowMs = Date.now();
    let activeCampaigns = 0;
    let totalAdRevenue = 0;
    let totalImpressions = 0;
    let totalClicks = 0;
    let totalConversions = 0;

    const serialized = campaigns.map((c) => {
      const biz = c.businessId as unknown as {
        _id?: { toString(): string };
        name?: string;
        address?: { city?: string };
      } | null;

      if (
        c.status === "active" &&
        c.endsAt &&
        new Date(c.endsAt).getTime() > nowMs
      ) {
        activeCampaigns += 1;
      }
      if (c.paymentStatus === "paid") {
        totalAdRevenue = round2(totalAdRevenue + Number(c.grandTotal || 0));
      }

      const imp = Number(c.totals?.impressions || 0);
      const clk = Number(c.totals?.clicks || 0);
      const conv = Number(c.totals?.conversions || 0);
      totalImpressions += imp;
      totalClicks += clk;
      totalConversions += conv;

      return {
        id: c._id.toString(),
        campaignNumber: c.campaignNumber,
        businessId: biz?._id?.toString() ?? "",
        businessName: biz?.name || "Business",
        businessCity: biz?.address?.city || "",
        targetType: c.targetType,
        targetTitleSnapshot: c.targetTitleSnapshot,
        targetPincodes: c.targetPincodes || [],
        durationDays: c.durationDays,
        status: c.status,
        paymentStatus: c.paymentStatus,
        grandTotal: c.grandTotal,
        platformInvoiceNumber: c.platformInvoiceNumber || "",
        startsAt: c.startsAt ?? null,
        endsAt: c.endsAt ?? null,
        revokedReason: c.revokedReason || "",
        totals: {
          impressions: imp,
          clicks: clk,
          ctr: imp > 0 ? round2((clk / imp) * 100) : 0,
          conversions: conv,
          conversionRevenue: round2(Number(c.totals?.conversionRevenue || 0)),
        },
        createdAt: c.createdAt,
      };
    });

    return NextResponse.json(
      {
        success: true,
        data: {
          kpis: {
            activeCampaigns,
            totalAdRevenue,
            totalImpressions,
            totalClicks,
            avgCtr:
              totalImpressions > 0
                ? round2((totalClicks / totalImpressions) * 100)
                : 0,
            totalConversions,
          },
          campaigns: serialized,
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const guard = await requireAdmin(request, { permission: "manage_payouts" });
    if (!guard.ok) return guard.response;

    const parsed = revokeCampaignSchema.parse(await request.json());
    if (!mongoose.Types.ObjectId.isValid(parsed.campaignId)) {
      return fail("Invalid campaign ID.", 400);
    }

    const campaign = await SponsoredCampaign.findById(parsed.campaignId);
    if (!campaign) return fail("Campaign not found.", 404);

    if (campaign.status !== "active" && campaign.status !== "paused") {
      return fail(
        `Cannot revoke campaign from status "${campaign.status}".`,
        400
      );
    }

    const prevStatus = campaign.status;
    campaign.status = "revoked_by_admin";
    campaign.revokedReason = parsed.reason;
    campaign.revokedByAdminId = new mongoose.Types.ObjectId(guard.actor.userId);
    campaign.revokedAt = new Date();
    await campaign.save();

    await Promise.allSettled([
      AuditLog.create({
        actorId: new mongoose.Types.ObjectId(guard.actor.userId),
        actorEmail: guard.actor.email,
        actorRole: guard.actor.role,
        actorName: guard.actor.name,
        action: "revoke_sponsored_campaign",
        targetCollection: "SponsoredCampaign",
        targetId: campaign._id.toString(),
        summary: `Revoked campaign ${campaign.campaignNumber} ("${campaign.targetTitleSnapshot}")`,
        changes: { previousStatus: prevStatus, reason: parsed.reason },
        ipAddress: guard.ipAddress,
      }),
      notifyUsers([
        {
          recipientUserId: campaign.ownerUserId,
          portal: "business",
          businessId: campaign.businessId,
          category: "moderation",
          title: `Sponsored Campaign Revoked · ${campaign.campaignNumber}`,
          message: `Admin removed "${campaign.targetTitleSnapshot}" from sponsored slots. Reason: ${parsed.reason}`,
          href: `/business/${campaign.businessId.toString()}/promotions`,
        },
      ]),
    ]);

    return ok({
      message: `Campaign ${campaign.campaignNumber} revoked and removed from search slots.`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
