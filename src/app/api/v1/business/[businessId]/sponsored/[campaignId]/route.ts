import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Business } from "@/models/Business";
import { SponsoredCampaign } from "@/models/SponsoredCampaign";

const patchCampaignSchema = z.object({
  action: z.enum(["pause", "resume", "update_pincodes"]),
  targetPincodes: z.array(z.string().trim().min(4).max(12)).optional(),
});

async function authorizeCampaign(businessId: string, campaignId: string) {
  const session = await getSession();
  if (!session) {
    return { ok: false as const, response: fail("Authentication required.", 401) };
  }
  if (
    !mongoose.Types.ObjectId.isValid(businessId) ||
    !mongoose.Types.ObjectId.isValid(campaignId)
  ) {
    return { ok: false as const, response: fail("Invalid identifier.", 400) };
  }

  await connectDB();
  const [business, campaign] = await Promise.all([
    Business.findById(businessId).select("_id ownerId servicePincodes").lean(),
    SponsoredCampaign.findOne({ _id: campaignId, businessId }),
  ]);

  if (!business) {
    return { ok: false as const, response: fail("Business not found.", 404) };
  }

  const isAdmin = session.role === "admin" || session.role === "super_admin";
  if (!isAdmin && business.ownerId.toString() !== session.userId) {
    return { ok: false as const, response: fail("Access denied.", 403) };
  }

  if (!campaign) {
    return { ok: false as const, response: fail("Campaign not found.", 404) };
  }

  return { ok: true as const, business, campaign };
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ businessId: string; campaignId: string }> }
) {
  try {
    const { businessId, campaignId } = await context.params;
    const auth = await authorizeCampaign(businessId, campaignId);
    if (!auth.ok) return auth.response;

    const { business, campaign } = auth;
    const parsed = patchCampaignSchema.parse(await request.json());
    const now = new Date();

    if (
      campaign.status === "revoked_by_admin" ||
      campaign.status === "expired" ||
      campaign.status === "cancelled"
    ) {
      return fail(
        `Campaign in "${campaign.status}" state cannot be modified.`,
        400
      );
    }

    if (parsed.action === "pause") {
      if (campaign.status !== "active") {
        return fail("Only active campaigns can be paused.", 400);
      }
      campaign.status = "paused";
      await campaign.save();
      return ok({
        message: `Campaign ${campaign.campaignNumber} paused. Note: expiry date remains unchanged.`,
        status: campaign.status,
      });
    }

    if (parsed.action === "resume") {
      if (campaign.status !== "paused") {
        return fail("Only paused campaigns can be resumed.", 400);
      }
      if (campaign.endsAt && campaign.endsAt.getTime() <= now.getTime()) {
        campaign.status = "expired";
        await campaign.save();
        return fail("This campaign has already reached its expiry date.", 400);
      }
      campaign.status = "active";
      await campaign.save();
      return ok({
        message: `Campaign ${campaign.campaignNumber} resumed and live in search.`,
        status: campaign.status,
      });
    }

    // action === "update_pincodes"
    const allowedSet = new Set(business.servicePincodes || []);
    const incoming = parsed.targetPincodes || [];
    const nextPins =
      incoming.length > 0
        ? Array.from(
            new Set(
              incoming.filter((p) => allowedSet.size === 0 || allowedSet.has(p))
            )
          )
        : business.servicePincodes || [];

    campaign.targetPincodes = nextPins;
    await campaign.save();

    return ok({
      message: `Updated targeted pincodes (${nextPins.length}) for ${campaign.campaignNumber}.`,
      targetPincodes: campaign.targetPincodes,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ businessId: string; campaignId: string }> }
) {
  try {
    const { businessId, campaignId } = await context.params;
    const auth = await authorizeCampaign(businessId, campaignId);
    if (!auth.ok) return auth.response;

    const { campaign } = auth;
    if (campaign.status !== "pending_payment") {
      return fail(
        "Only unpaid draft campaigns can be cancelled. Use Pause for active boosts.",
        400
      );
    }

    campaign.status = "cancelled";
    await campaign.save();

    return ok({
      message: `Unpaid boost draft ${campaign.campaignNumber} cancelled.`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
