import { createHash } from "crypto";
import mongoose from "mongoose";
import { round2 } from "@/lib/billing-math";
import { Booking } from "@/models/Booking";
import { Business } from "@/models/Business";
import { Product } from "@/models/Product";
import { Service } from "@/models/Service";
import {
  SponsoredCampaign,
  type ISponsoredCampaign,
} from "@/models/SponsoredCampaign";
import {
  SponsoredEventDedup,
  type SponsoredEventType,
} from "@/models/SponsoredEventDedup";
import { SponsoredMetricDaily } from "@/models/SponsoredMetricDaily";
import type { SponsoredTargetType } from "@/models/SponsoredPackage";

export const MAX_SPONSORED_SLOTS = 3;
const ROTATION_WINDOW_MS = 15 * 60 * 1000; // 15-minute fair rotation buckets
const IMPRESSION_DEDUP_MS = 30 * 60 * 1000; // 30-minute sliding window
const CLICK_DEDUP_MS = 15 * 60 * 1000; // 15-minute dedup window
const ATTRIBUTION_WINDOW_MS = 24 * 60 * 60 * 1000; // 24-hour conversion attribution

const BOT_UA_REGEX =
  /bot|crawler|spider|headless|lighthouse|pingdom|uptime|curl|wget|python-requests|axios/i;

export function isBotUserAgent(ua?: string | null): boolean {
  if (!ua) return false;
  return BOT_UA_REGEX.test(ua);
}

export function getIstDateString(date = new Date()): string {
  // Shift UTC +5:30 for IST daily buckets
  const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

export function computeViewerHash(params: {
  userId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}): string {
  const salt = process.env.JWT_SECRET || "servicehub-ad-salt";
  const raw = params.userId
    ? `u:${params.userId}`
    : `a:${(params.ip || "unknown").trim()}|${(params.userAgent || "").slice(0, 120)}`;
  return createHash("sha256")
    .update(`${salt}:${raw}`)
    .digest("hex")
    .slice(0, 24);
}

function stableHashScore(seed: string): number {
  const hex = createHash("sha256").update(seed).digest("hex").slice(0, 8);
  return parseInt(hex, 16);
}

export function resolveBusinessPartnerBadge(business?: {
  subscription?: {
    planCode?: string;
    status?: string;
    entitlements?: { partnerBadgeLabel?: string };
  };
} | null): string {
  const sub = business?.subscription;
  if (!sub || sub.planCode === "starter") return "";
  if (sub.status !== "active" && sub.status !== "grace_period") return "";
  return (sub.entitlements?.partnerBadgeLabel || "").trim();
}

export interface RankableListing {
  id: string;
  ratingAvg?: number;
}

/**
 * Pins up to 3 eligible active sponsored listings to the top of marketplace results:
 * - Respects pincode targeting (exact pincode match prioritized)
 * - Fairly rotates campaigns every 15 minutes when > 3 match
 * - Deduplicates pinned items from the organic list below
 */
export function pinSponsoredListings<T extends RankableListing>(params: {
  organicItems: T[];
  extraSponsoredItems?: T[];
  campaigns: Array<
    Pick<
      ISponsoredCampaign,
      "_id" | "targetId" | "targetPincodes" | "businessId"
    >
  >;
  pincode?: string;
  maxSlots?: number;
}): Array<T & { isSponsored: boolean; sponsoredCampaignId: string | null }> {
  const maxSlots = params.maxSlots ?? MAX_SPONSORED_SLOTS;
  const cleanPin = (params.pincode || "").trim();

  // Map every eligible candidate item by id
  const itemMap = new Map<string, T>();
  for (const item of params.organicItems) {
    itemMap.set(item.id, item);
  }
  for (const extra of params.extraSponsoredItems || []) {
    if (!itemMap.has(extra.id)) {
      itemMap.set(extra.id, extra);
    }
  }

  // Deduplicate campaigns per targetId and keep only those matching current search filters & pincode
  const matchedCampaigns: Array<{
    campaignId: string;
    targetId: string;
    exactPinMatch: boolean;
    ratingAvg: number;
  }> = [];
  const seenTargets = new Set<string>();

  for (const camp of params.campaigns) {
    const tid = camp.targetId.toString();
    if (seenTargets.has(tid)) continue;
    const item = itemMap.get(tid);
    if (!item) continue;

    const pins = camp.targetPincodes || [];
    const exactPinMatch = Boolean(cleanPin && pins.includes(cleanPin));

    // If campaign restricted targeting to specific pincodes and customer filtered by a different pincode, skip
    if (cleanPin && pins.length > 0 && !exactPinMatch) {
      continue;
    }

    seenTargets.add(tid);
    matchedCampaigns.push({
      campaignId: camp._id.toString(),
      targetId: tid,
      exactPinMatch,
      ratingAvg: Number(item.ratingAvg || 0),
    });
  }

  const rotationBucket = Math.floor(Date.now() / ROTATION_WINDOW_MS);

  matchedCampaigns.sort((a, b) => {
    if (a.exactPinMatch !== b.exactPinMatch) {
      return a.exactPinMatch ? -1 : 1;
    }
    const scoreA = stableHashScore(`${rotationBucket}:${a.campaignId}`);
    const scoreB = stableHashScore(`${rotationBucket}:${b.campaignId}`);
    if (scoreA !== scoreB) return scoreA - scoreB;
    return b.ratingAvg - a.ratingAvg;
  });

  const pinned = matchedCampaigns.slice(0, maxSlots);
  const pinnedIds = new Set(pinned.map((p) => p.targetId));

  const pinnedResults = pinned.map((p) => ({
    ...itemMap.get(p.targetId)!,
    isSponsored: true,
    sponsoredCampaignId: p.campaignId,
  }));

  const organicResults = params.organicItems
    .filter((item) => !pinnedIds.has(item.id))
    .map((item) => ({
      ...item,
      isSponsored: false,
      sponsoredCampaignId: null,
    }));

  return [...pinnedResults, ...organicResults];
}

function isDuplicateKeyError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: number }).code === 11000
  );
}

/**
 * Records deduplicated impression & click events for active sponsored campaigns.
 * - Ignores inactive/expired/paused campaigns and self-views by the owning business.
 * - Uses MongoDB TTL dedup documents to keep M0 storage flat.
 */
export async function recordSponsoredEvents(params: {
  events: Array<{ campaignId: string; eventType: SponsoredEventType }>;
  viewerUserId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}) {
  if (isBotUserAgent(params.userAgent) || params.events.length === 0) {
    return { recorded: 0, deduplicated: 0 };
  }

  const validCampaignIds = Array.from(
    new Set(
      params.events
        .map((e) => e.campaignId)
        .filter((id) => mongoose.Types.ObjectId.isValid(id))
    )
  );
  if (validCampaignIds.length === 0) {
    return { recorded: 0, deduplicated: 0 };
  }

  const now = new Date();
  const campaigns = await SponsoredCampaign.find({
    _id: { $in: validCampaignIds },
    status: "active",
    paymentStatus: "paid",
    endsAt: { $gt: now },
  })
    .select("_id businessId ownerUserId targetType targetId")
    .lean();

  if (campaigns.length === 0) {
    return { recorded: 0, deduplicated: 0 };
  }

  const campMap = new Map(campaigns.map((c) => [c._id.toString(), c]));
  const viewerHash = computeViewerHash({
    userId: params.viewerUserId,
    ip: params.ip,
    userAgent: params.userAgent,
  });
  const viewerObjectId =
    params.viewerUserId && mongoose.Types.ObjectId.isValid(params.viewerUserId)
      ? new mongoose.Types.ObjectId(params.viewerUserId)
      : null;

  const today = getIstDateString(now);
  const nowMs = now.getTime();
  const impBucket = Math.floor(nowMs / IMPRESSION_DEDUP_MS);
  const clickBucket = Math.floor(nowMs / CLICK_DEDUP_MS);

  let recorded = 0;
  let deduplicated = 0;

  for (const ev of params.events) {
    const camp = campMap.get(ev.campaignId);
    if (!camp) continue;

    // Never count self-impressions or self-clicks by the owning business account
    if (
      params.viewerUserId &&
      camp.ownerUserId.toString() === params.viewerUserId
    ) {
      continue;
    }

    const bucket = ev.eventType === "click" ? clickBucket : impBucket;
    const dedupKey = `${ev.campaignId}:${ev.eventType}:${viewerHash}:${bucket}`;
    // Keep click dedup docs for 24h so conversion attribution can query them cleanly
    const expiresAt = new Date(
      nowMs +
        (ev.eventType === "click"
          ? ATTRIBUTION_WINDOW_MS
          : IMPRESSION_DEDUP_MS + 5 * 60 * 1000)
    );

    const priorExists =
      viewerObjectId !== null
        ? await SponsoredEventDedup.exists({
            campaignId: camp._id,
            eventType: ev.eventType,
            viewerUserId: viewerObjectId,
          })
        : null;

    try {
      await SponsoredEventDedup.create({
        dedupKey,
        campaignId: camp._id,
        businessId: camp.businessId,
        eventType: ev.eventType,
        targetType: camp.targetType,
        targetId: camp.targetId,
        viewerUserId: viewerObjectId,
        expiresAt,
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        deduplicated += 1;
        continue;
      }
      throw err;
    }

    const isUnique = !priorExists;
    const incCampaign: Record<string, number> =
      ev.eventType === "click"
        ? {
            "totals.clicks": 1,
            ...(isUnique ? { "totals.uniqueClicks": 1 } : {}),
          }
        : {
            "totals.impressions": 1,
            ...(isUnique ? { "totals.uniqueImpressions": 1 } : {}),
          };

    const incDaily: Record<string, number> =
      ev.eventType === "click"
        ? {
            clicks: 1,
            ...(isUnique ? { uniqueClicks: 1 } : {}),
          }
        : {
            impressions: 1,
            ...(isUnique ? { uniqueImpressions: 1 } : {}),
          };

    await Promise.all([
      SponsoredCampaign.updateOne({ _id: camp._id }, { $inc: incCampaign }),
      SponsoredMetricDaily.updateOne(
        { campaignId: camp._id, date: today },
        {
          $setOnInsert: {
            campaignId: camp._id,
            businessId: camp.businessId,
            date: today,
          },
          $inc: incDaily,
        },
        { upsert: true }
      ),
    ]);

    recorded += 1;
  }

  return { recorded, deduplicated };
}

/**
 * Attributes a newly created service booking or product order to a Sponsored Campaign
 * if the customer clicked that boosted listing within the last 24 hours.
 */
export async function attributeSponsoredConversion(params: {
  customerUserId: string;
  targetType: SponsoredTargetType;
  targetId: string | mongoose.Types.ObjectId;
  revenueAmount: number;
}): Promise<boolean> {
  if (!mongoose.Types.ObjectId.isValid(params.customerUserId)) return false;

  const targetObjId =
    typeof params.targetId === "string"
      ? new mongoose.Types.ObjectId(params.targetId)
      : params.targetId;
  const userObjId = new mongoose.Types.ObjectId(params.customerUserId);
  const now = new Date();
  const cutoff = new Date(now.getTime() - ATTRIBUTION_WINDOW_MS);

  const recentClick = await SponsoredEventDedup.findOne({
    viewerUserId: userObjId,
    targetType: params.targetType,
    targetId: targetObjId,
    eventType: "click",
    createdAt: { $gte: cutoff },
  })
    .sort({ createdAt: -1 })
    .select("campaignId businessId")
    .lean();

  if (!recentClick) return false;

  const revenue = round2(Math.max(0, Number(params.revenueAmount || 0)));
  const today = getIstDateString(now);

  await Promise.all([
    SponsoredCampaign.updateOne(
      { _id: recentClick.campaignId },
      {
        $inc: {
          "totals.conversions": 1,
          "totals.conversionRevenue": revenue,
        },
      }
    ),
    SponsoredMetricDaily.updateOne(
      { campaignId: recentClick.campaignId, date: today },
      {
        $setOnInsert: {
          campaignId: recentClick.campaignId,
          businessId: recentClick.businessId,
          date: today,
        },
        $inc: {
          conversions: 1,
          conversionRevenue: revenue,
        },
      },
      { upsert: true }
    ),
  ]);

  return true;
}

// Re-export unused model guards cleanly for type clarity
export type { Booking, Business, Product, Service };
