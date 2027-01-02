import type mongoose from "mongoose";
import {
  computeViewerHash,
  getIstDateString,
  isBotUserAgent,
} from "@/lib/sponsored-tracking";
import {
  StorefrontEventDedup,
  type StorefrontEventType,
  type StorefrontShareChannel,
} from "@/models/StorefrontEventDedup";
import { StorefrontMetricDaily } from "@/models/StorefrontMetricDaily";

const VIEW_DEDUP_MS = 30 * 60 * 1000; // 30-min sliding bucket per viewer
const SHARE_DEDUP_MS = 60 * 1000; // 60-sec anti-double-click bucket per channel
const DEDUP_TTL_MS = 26 * 60 * 60 * 1000; // ~26h so IST same-day unique views stay accurate

function isDuplicateKeyError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: number }).code === 11000
  );
}

export async function recordStorefrontEvent(params: {
  businessId: mongoose.Types.ObjectId;
  ownerId?: mongoose.Types.ObjectId | null;
  eventType: StorefrontEventType;
  channel?: StorefrontShareChannel;
  viewerUserId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}): Promise<{ recorded: boolean; reason?: string }> {
  if (isBotUserAgent(params.userAgent)) {
    return { recorded: false, reason: "bot_ignored" };
  }

  // Exclude owners viewing their own storefront (still allow owners sharing from Business Hub)
  if (
    params.eventType === "view" &&
    params.viewerUserId &&
    params.ownerId &&
    params.ownerId.toString() === params.viewerUserId
  ) {
    return { recorded: false, reason: "owner_self_view" };
  }

  const now = new Date();
  const nowMs = now.getTime();
  const today = getIstDateString(now);
  const viewerHash = computeViewerHash({
    userId: params.viewerUserId,
    ip: params.ip,
    userAgent: params.userAgent,
  });

  const channel =
    params.eventType === "share"
      ? params.channel || "copy_link"
      : "page";

  const bucket =
    params.eventType === "share"
      ? Math.floor(nowMs / SHARE_DEDUP_MS)
      : Math.floor(nowMs / VIEW_DEDUP_MS);

  const dedupKey = `${params.businessId.toString()}:${params.eventType}:${channel}:${viewerHash}:${bucket}`;

  let isUniqueView = false;
  if (params.eventType === "view") {
    const priorViewToday = await StorefrontEventDedup.exists({
      businessId: params.businessId,
      eventType: "view",
      viewerHash,
      date: today,
    });
    isUniqueView = !priorViewToday;
  }

  try {
    await StorefrontEventDedup.create({
      dedupKey,
      businessId: params.businessId,
      eventType: params.eventType,
      channel,
      viewerHash,
      date: today,
      expiresAt: new Date(
        nowMs + (params.eventType === "view" ? DEDUP_TTL_MS : 10 * 60 * 1000)
      ),
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      return { recorded: false, reason: "deduplicated" };
    }
    throw err;
  }

  const incOps: Record<string, number> =
    params.eventType === "view"
      ? {
          views: 1,
          ...(isUniqueView ? { uniqueViews: 1 } : {}),
        }
      : {
          shares: 1,
          [`shareChannels.${channel}`]: 1,
        };

  await StorefrontMetricDaily.updateOne(
    { businessId: params.businessId, date: today },
    {
      $setOnInsert: {
        businessId: params.businessId,
        date: today,
      },
      $inc: incOps,
    },
    { upsert: true }
  );

  return { recorded: true };
}

export interface StorefrontAnalyticsSummary {
  windowDays: number;
  kpis: {
    totalViews: number;
    uniqueViews: number;
    totalShares: number;
    viewsToday: number;
    sharesToday: number;
  };
  shareChannels: {
    copy_link: number;
    whatsapp: number;
    native_share: number;
    qr_download: number;
  };
  dailySeries: Array<{
    date: string;
    views: number;
    uniqueViews: number;
    shares: number;
  }>;
}

export async function getStorefrontAnalyticsSummary(
  businessId: mongoose.Types.ObjectId,
  requestedDays = 30
): Promise<StorefrontAnalyticsSummary> {
  const windowDays =
    requestedDays === 7 || requestedDays === 90 ? requestedDays : 30;
  const now = new Date();
  const todayStr = getIstDateString(now);
  const startDate = new Date(now.getTime() - (windowDays - 1) * 86_400_000);
  const startStr = getIstDateString(startDate);

  const docs = await StorefrontMetricDaily.find({
    businessId,
    date: { $gte: startStr, $lte: todayStr },
  })
    .sort({ date: 1 })
    .lean();

  const byDate = new Map(docs.map((d) => [d.date, d]));

  let totalViews = 0;
  let uniqueViews = 0;
  let totalShares = 0;
  const shareChannels = {
    copy_link: 0,
    whatsapp: 0,
    native_share: 0,
    qr_download: 0,
  };

  for (const d of docs) {
    totalViews += Number(d.views || 0);
    uniqueViews += Number(d.uniqueViews || 0);
    totalShares += Number(d.shares || 0);
    shareChannels.copy_link += Number(d.shareChannels?.copy_link || 0);
    shareChannels.whatsapp += Number(d.shareChannels?.whatsapp || 0);
    shareChannels.native_share += Number(d.shareChannels?.native_share || 0);
    shareChannels.qr_download += Number(d.shareChannels?.qr_download || 0);
  }

  const todayDoc = byDate.get(todayStr);

  // Fill the last min(windowDays, 14) days continuously for crisp mini bar charts
  const chartDays = Math.min(windowDays, 14);
  const dailySeries: StorefrontAnalyticsSummary["dailySeries"] = [];
  for (let i = chartDays - 1; i >= 0; i--) {
    const dt = new Date(now.getTime() - i * 86_400_000);
    const key = getIstDateString(dt);
    const row = byDate.get(key);
    dailySeries.push({
      date: key,
      views: Number(row?.views || 0),
      uniqueViews: Number(row?.uniqueViews || 0),
      shares: Number(row?.shares || 0),
    });
  }

  return {
    windowDays,
    kpis: {
      totalViews,
      uniqueViews,
      totalShares,
      viewsToday: Number(todayDoc?.views || 0),
      sharesToday: Number(todayDoc?.shares || 0),
    },
    shareChannels,
    dailySeries,
  };
}
