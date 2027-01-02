"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Link2,
  Loader2,
  MessageCircle,
  QrCode,
  RefreshCw,
  Share2,
  Users,
} from "lucide-react";
import {
  buildWhatsAppShareUrl,
  copyTextSafely,
  downloadBrandedQrPosterPng,
  downloadRawQrPng,
  StorefrontQrPreview,
  trackStorefrontEvent,
  type ShareChannel,
} from "@/components/store/StorefrontQrPoster";

interface StorefrontShareKitProps {
  businessId: string;
  businessName: string;
  slug: string;
  city?: string;
  sectorName?: string;
  kycApproved: boolean;
}

interface AnalyticsData {
  windowDays: number;
  partnerBadgeLabel: string;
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

export function StorefrontShareKit({
  businessId,
  businessName,
  slug,
  city,
  sectorName,
  kycApproved,
}: StorefrontShareKitProps) {
  const [origin, setOrigin] = useState("");
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState<"poster" | "raw" | null>(null);

  const [windowDays, setWindowDays] = useState<7 | 30 | 90>(30);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);

  useEffect(() => {
    setOrigin(window.location.origin);
    setCanNativeShare(
      typeof navigator !== "undefined" && typeof navigator.share === "function"
    );
  }, []);

  const storeUrl = origin ? `${origin}/store/${slug}` : `/store/${slug}`;

  const loadAnalytics = useCallback(async () => {
    if (!businessId || !kycApproved) {
      setLoadingStats(false);
      return;
    }
    setLoadingStats(true);
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/storefront-analytics?days=${windowDays}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (res.ok && json.success) {
        setAnalytics(json.data);
      }
    } catch {
      // non-blocking
    } finally {
      setLoadingStats(false);
    }
  }, [businessId, kycApproved, windowDays]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const recordAndRefresh = useCallback(
    (channel: ShareChannel) => {
      trackStorefrontEvent(slug, { eventType: "share", channel });
      setTimeout(() => {
        loadAnalytics();
      }, 400);
    },
    [slug, loadAnalytics]
  );

  async function handleCopy() {
    const ok = await copyTextSafely(storeUrl);
    if (!ok) return;
    setCopied(true);
    recordAndRefresh("copy_link");
    setTimeout(() => setCopied(false), 2000);
  }

  function handleWhatsApp() {
    const waUrl = buildWhatsAppShareUrl({
      businessName,
      sectorName,
      city,
      storeUrl,
    });
    recordAndRefresh("whatsapp");
    window.open(waUrl, "_blank", "noopener,noreferrer");
  }

  async function handleNativeShare() {
    if (typeof navigator === "undefined" || !navigator.share) return;
    try {
      await navigator.share({
        title: `${businessName} — Verified Services & Store`,
        text: `Book verified services or shop genuine parts from ${businessName}${
          city ? ` in ${city}` : ""
        }.`,
        url: storeUrl,
      });
      recordAndRefresh("native_share");
    } catch {
      // user dismissed share sheet
    }
  }

  async function handleDownloadPoster() {
    if (!origin || downloading) return;
    setDownloading("poster");
    try {
      await downloadBrandedQrPosterPng({
        storeUrl,
        slug,
        businessName,
        sectorName,
        city,
        partnerBadgeLabel: analytics?.partnerBadgeLabel || "",
      });
      recordAndRefresh("qr_download");
    } finally {
      setDownloading(null);
    }
  }

  async function handleDownloadRawQr() {
    if (!origin || downloading) return;
    setDownloading("raw");
    try {
      await downloadRawQrPng(storeUrl, slug);
      recordAndRefresh("qr_download");
    } finally {
      setDownloading(null);
    }
  }

  const maxDailyVal = useMemo(
    () =>
      Math.max(
        1,
        ...(analytics?.dailySeries ?? []).map((d) => Math.max(d.views, d.shares))
      ),
    [analytics?.dailySeries]
  );

  if (!slug) return null;

  return (
    <div className="border-2 border-[#09090b] bg-white shadow-[5px_5px_0px_#09090b]">
      {/* Obsidian Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#b3fc00] bg-[#09090b] px-5 py-3.5 text-white">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
            <QrCode className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-white">
              Public Storefront Share Kit &amp; Traffic
            </h2>
            <p className="text-[11px] text-zinc-400">
              Share on WhatsApp Business, Instagram bios, or print your QR
              counter poster.
            </p>
          </div>
        </div>

        {kycApproved && (
          <div className="flex items-center gap-2">
            <div className="inline-flex border border-zinc-700 bg-zinc-950 p-0.5 font-mono text-[10px] font-bold">
              {([7, 30, 90] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setWindowDays(d)}
                  className={`px-2 py-1 uppercase ${
                    windowDays === d
                      ? "bg-[#b3fc00] font-extrabold text-[#09090b]"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={loadingStats}
              onClick={loadAnalytics}
              aria-label="Refresh storefront stats"
              className="border border-zinc-700 bg-zinc-900 p-1.5 text-zinc-300 hover:border-[#b3fc00] hover:text-[#b3fc00]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingStats ? "animate-spin" : ""}`}
              />
            </button>
          </div>
        )}
      </div>

      {!kycApproved ? (
        <div className="p-6 text-xs text-zinc-700">
          <p className="font-mono text-[11px] font-extrabold uppercase text-amber-800">
            Unlocks Upon KYC Approval
          </p>
          <p className="mt-1">
            Your public SEO storefront URL (
            <code className="border border-zinc-300 bg-[#f5f6f2] px-1.5 py-0.5 font-mono font-bold text-zinc-950">
              /store/{slug}
            </code>
            ), 1-tap WhatsApp share link, printable QR poster, and live view
            analytics activate automatically once Platform Administration
            approves your KYC.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 p-5 lg:grid-cols-12">
          {/* Left: Share Link, Actions & Traffic Metrics */}
          <div className="space-y-5 lg:col-span-8">
            {/* Shareable URL Input */}
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#486500]" />
                <input
                  type="text"
                  readOnly
                  value={storeUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label="Public storefront URL"
                  className="w-full border border-[#09090b] bg-[#f5f6f2] py-2.5 pl-9 pr-3 font-mono text-xs font-bold text-zinc-950 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 font-mono text-xs font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 stroke-[3]" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy URL
                  </>
                )}
              </button>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleWhatsApp}
                className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-4 py-2 font-mono text-[11px] font-extrabold uppercase text-[#b3fc00] hover:bg-zinc-800"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Share on WhatsApp
              </button>

              {canNativeShare && (
                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-4 py-2 font-mono text-[11px] font-bold uppercase text-zinc-950 hover:bg-[#f7ffe6]"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Share...
                </button>
              )}

              <Link
                href={`/store/${slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-4 py-2 font-mono text-[11px] font-bold uppercase text-zinc-950 hover:bg-[#f7ffe6]"
              >
                Open Live Page
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>

            {/* KPI Strip */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="border border-zinc-300 bg-[#f5f6f2] p-3.5">
                <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-zinc-500">
                  <Eye className="h-3.5 w-3.5 text-[#486500]" />
                  Views ({windowDays}d)
                </p>
                <p className="mt-1.5 font-mono text-2xl font-extrabold text-zinc-950">
                  {analytics?.kpis.totalViews.toLocaleString("en-IN") ?? "0"}
                </p>
                <p className="font-mono text-[10px] text-zinc-500">
                  {analytics?.kpis.viewsToday ?? 0} today
                </p>
              </div>

              <div className="border border-zinc-300 bg-[#f5f6f2] p-3.5">
                <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-zinc-500">
                  <Users className="h-3.5 w-3.5 text-[#486500]" />
                  Unique Visitors
                </p>
                <p className="mt-1.5 font-mono text-2xl font-extrabold text-zinc-950">
                  {analytics?.kpis.uniqueViews.toLocaleString("en-IN") ?? "0"}
                </p>
                <p className="font-mono text-[10px] text-zinc-500">
                  Daily deduplicated
                </p>
              </div>

              <div className="col-span-2 border border-zinc-300 bg-[#f7ffe6] p-3.5 sm:col-span-1">
                <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-[#364c00]">
                  <Share2 className="h-3.5 w-3.5" />
                  Share Clicks
                </p>
                <p className="mt-1.5 font-mono text-2xl font-extrabold text-[#121900]">
                  {analytics?.kpis.totalShares.toLocaleString("en-IN") ?? "0"}
                </p>
                <p className="font-mono text-[10px] text-zinc-700">
                  WA {analytics?.shareChannels.whatsapp ?? 0} · Link{" "}
                  {analytics?.shareChannels.copy_link ?? 0} · QR{" "}
                  {analytics?.shareChannels.qr_download ?? 0}
                </p>
              </div>
            </div>

            {/* Compact 14-Day Activity Spark Bars */}
            {analytics && (
              <div className="border border-zinc-200 bg-white p-3.5">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-mono text-[10px] font-extrabold uppercase text-zinc-700">
                    <BarChart3 className="h-3.5 w-3.5 text-[#486500]" />
                    Daily Storefront Traffic (Last {analytics.dailySeries.length}{" "}
                    Days)
                  </span>
                  <span className="flex items-center gap-2.5 font-mono text-[9px] font-bold uppercase text-zinc-500">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 bg-[#09090b]" /> Views
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 border border-[#09090b] bg-[#b3fc00]" />{" "}
                      Shares
                    </span>
                  </span>
                </div>

                <div className="flex h-20 items-end gap-1 overflow-x-auto">
                  {analytics.dailySeries.map((pt) => {
                    const vPct =
                      pt.views > 0
                        ? Math.max(8, Math.round((pt.views / maxDailyVal) * 100))
                        : 3;
                    const sPct =
                      pt.shares > 0
                        ? Math.max(
                            8,
                            Math.round((pt.shares / maxDailyVal) * 100)
                          )
                        : 0;
                    return (
                      <div
                        key={pt.date}
                        title={`${pt.date}: ${pt.views} views (${pt.uniqueViews} unique), ${pt.shares} shares`}
                        className="flex min-w-[20px] flex-1 flex-col items-center gap-1"
                      >
                        <div className="flex h-14 w-full items-end justify-center gap-0.5">
                          <div
                            style={{ height: `${vPct}%` }}
                            className={`w-2 ${
                              pt.views > 0 ? "bg-[#09090b]" : "bg-zinc-200"
                            }`}
                          />
                          {sPct > 0 && (
                            <div
                              style={{ height: `${sPct}%` }}
                              className="w-2 border border-[#09090b] bg-[#b3fc00]"
                            />
                          )}
                        </div>
                        <span className="font-mono text-[8px] text-zinc-500">
                          {pt.date.slice(8)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Right: Live QR Preview & PNG Download Studio */}
          <div className="flex flex-col items-center justify-between border border-[#09090b] bg-[#f5f6f2] p-4 text-center lg:col-span-4">
            <div>
              <p className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-700">
                Storefront QR Code
              </p>
              <div className="mx-auto mt-3 inline-block border-2 border-[#09090b] bg-white p-2.5 shadow-[4px_4px_0px_#b3fc00]">
                {origin ? (
                  <StorefrontQrPreview url={storeUrl} size={156} />
                ) : (
                  <div className="flex h-[156px] w-[156px] items-center justify-center">
                    <Loader2 className="h-5 w-5 animate-spin text-zinc-500" />
                  </div>
                )}
              </div>
              <p className="mt-2.5 font-mono text-[10px] text-zinc-600">
                /store/{slug}
              </p>
            </div>

            <div className="mt-4 w-full space-y-2">
              <button
                type="button"
                disabled={!origin || Boolean(downloading)}
                onClick={handleDownloadPoster}
                className="flex w-full items-center justify-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-50"
              >
                {downloading === "poster" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                Download QR Poster
              </button>

              <button
                type="button"
                disabled={!origin || Boolean(downloading)}
                onClick={handleDownloadRawQr}
                className="flex w-full items-center justify-center gap-1.5 border border-[#09090b] bg-white px-3 py-2 font-mono text-[10px] font-bold uppercase text-zinc-900 hover:bg-[#f7ffe6] disabled:opacity-50"
              >
                {downloading === "raw" ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <QrCode className="h-3 w-3 text-[#486500]" />
                )}
                Raw Square QR (PNG)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
