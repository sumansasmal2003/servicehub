"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  CreditCard,
  Eye,
  FileText,
  Loader2,
  MapPin,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";
import { CustomRazorpayModal } from "@/components/payments/CustomRazorpayModal";

interface BoostPackage {
  id: string;
  code: string;
  label: string;
  targetType: "service" | "product";
  durationDays: 7 | 15 | 30;
  basePrice: number;
  discountPercent: number;
  discountAmount: number;
  taxableAmount: number;
  taxRate: number;
  taxAmount: number;
  grandTotal: number;
  isInterstate: boolean;
  description: string;
}

interface EligibleService {
  id: string;
  title: string;
  pricingType: string;
  basePrice: number;
  totalBookings: number;
}

interface EligibleProduct {
  id: string;
  title: string;
  price: number;
  stockQty: number;
  totalSold: number;
}

interface CampaignItem {
  id: string;
  campaignNumber: string;
  targetType: "service" | "product";
  targetId: string;
  targetTitleSnapshot: string;
  targetPincodes: string[];
  packageCode: string;
  durationDays: number;
  status:
    | "pending_payment"
    | "active"
    | "paused"
    | "expired"
    | "revoked_by_admin"
    | "cancelled";
  paymentStatus: "unpaid" | "paid" | "waived";
  startsAt: string | null;
  endsAt: string | null;
  baseAmount: number;
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  grandTotal: number;
  platformInvoiceNumber: string;
  revokedReason: string;
  totals: {
    impressions: number;
    uniqueImpressions: number;
    clicks: number;
    uniqueClicks: number;
    conversions: number;
    conversionRevenue: number;
    ctr: number;
    cpc: number;
    roas: number;
  };
  createdAt: string;
}

interface DailyPoint {
  date: string;
  impressions: number;
  clicks: number;
  conversions: number;
  conversionRevenue: number;
}

interface SponsoredDashboardData {
  kycApproved: boolean;
  businessState: string;
  servicePincodes: string[];
  planCode: string;
  boostDiscountPercent: number;
  kpis: {
    activeCampaigns: number;
    totalImpressions: number;
    totalClicks: number;
    avgCtr: number;
    totalConversions: number;
    totalConversionRevenue: number;
    totalAdSpend: number;
    overallRoas: number;
  };
  packages: BoostPackage[];
  eligibleServices: EligibleService[];
  eligibleProducts: EligibleProduct[];
  campaigns: CampaignItem[];
  dailySeries: DailyPoint[];
}

function fmtDate(d: string | null): string {
  if (!d) return "—";
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function statusPillStyle(status: CampaignItem["status"]): string {
  switch (status) {
    case "active":
      return "border-[#09090b] bg-[#b3fc00] text-[#09090b]";
    case "paused":
      return "border-amber-600 bg-amber-50 text-amber-900";
    case "pending_payment":
      return "border-[#09090b] bg-[#09090b] text-[#b3fc00]";
    case "revoked_by_admin":
      return "border-red-600 bg-red-50 text-red-700";
    default:
      return "border-zinc-400 bg-zinc-200 text-zinc-700";
  }
}

export default function BusinessPromotionsPage() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;

  const [data, setData] = useState<SponsoredDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Launch / Extend Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [allowExtend, setAllowExtend] = useState(false);
  const [targetType, setTargetType] = useState<"service" | "product">(
    "service"
  );
  const [targetId, setTargetId] = useState("");
  const [packageCode, setPackageCode] = useState("");
  const [selectedPincodes, setSelectedPincodes] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");

  // Razorpay Modal State
  const [payCampaignId, setPayCampaignId] = useState<string | null>(null);

  const loadData = useCallback(
    async (silent = false) => {
      if (!businessId) return;
      if (!silent) setLoading(true);
      else setRefreshing(true);

      try {
        const res = await fetch(`/api/v1/business/${businessId}/sponsored`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          setError(json.message || "Failed to load Sponsored Listings.");
          return;
        }
        setData(json.data);
        setError("");
      } catch {
        setError("Network error while loading Sponsored Listings.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [businessId]
  );

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const filteredPackages = useMemo(
    () => (data?.packages ?? []).filter((p) => p.targetType === targetType),
    [data?.packages, targetType]
  );

  const selectedPackage = useMemo(
    () =>
      filteredPackages.find((p) => p.code === packageCode) ??
      filteredPackages[0] ??
      null,
    [filteredPackages, packageCode]
  );

  const targetOptions: DropdownOption[] = useMemo(() => {
    if (!data) return [];
    if (targetType === "service") {
      return data.eligibleServices.map((s) => ({
        value: s.id,
        label: s.title,
        description:
          s.pricingType === "quote"
            ? `Quote-based · ${s.totalBookings} bookings`
            : `₹${s.basePrice.toLocaleString("en-IN")} · ${s.totalBookings} bookings`,
      }));
    }
    return data.eligibleProducts.map((p) => ({
      value: p.id,
      label: p.title,
      description: `₹${p.price.toLocaleString("en-IN")} · ${p.stockQty} in stock`,
    }));
  }, [data, targetType]);

  function openLaunchModal(preset?: {
    type: "service" | "product";
    id: string;
    extend?: boolean;
  }) {
    setModalError("");
    const nextType =
      preset?.type ??
      ((data?.eligibleServices.length ?? 0) > 0 ? "service" : "product");
    setTargetType(nextType);
    setAllowExtend(Boolean(preset?.extend));

    const matchingPkgs = (data?.packages ?? []).filter(
      (p) => p.targetType === nextType
    );
    setPackageCode(matchingPkgs[0]?.code ?? "");

    if (preset?.id) {
      setTargetId(preset.id);
    } else if (nextType === "service") {
      setTargetId(data?.eligibleServices[0]?.id ?? "");
    } else {
      setTargetId(data?.eligibleProducts[0]?.id ?? "");
    }

    setSelectedPincodes([]);
    setModalOpen(true);
  }

  function handleTypeSwitch(nextType: "service" | "product") {
    setTargetType(nextType);
    setAllowExtend(false);
    setModalError("");
    const matchingPkgs = (data?.packages ?? []).filter(
      (p) => p.targetType === nextType
    );
    setPackageCode(matchingPkgs[0]?.code ?? "");
    setTargetId(
      nextType === "service"
        ? data?.eligibleServices[0]?.id ?? ""
        : data?.eligibleProducts[0]?.id ?? ""
    );
  }

  function togglePincode(pin: string) {
    setSelectedPincodes((prev) =>
      prev.includes(pin) ? prev.filter((p) => p !== pin) : [...prev, pin]
    );
  }

  async function handleCreateCampaign(e: FormEvent) {
    e.preventDefault();
    if (!selectedPackage || !targetId || submitting) return;
    setModalError("");
    setSubmitting(true);

    try {
      const res = await fetch(`/api/v1/business/${businessId}/sponsored`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType,
          targetId,
          packageCode: selectedPackage.code,
          targetPincodes:
            selectedPincodes.length > 0 ? selectedPincodes : undefined,
          allowExtend,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setModalError(json.message || "Could not create boost campaign.");
        return;
      }

      setModalOpen(false);
      setNotice(json.data.message);
      setPayCampaignId(json.data.campaignId);
      await loadData(true);
    } catch {
      setModalError("Network error while creating boost campaign.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCampaignAction(
    campaignId: string,
    action: "pause" | "resume"
  ) {
    setBusyId(campaignId);
    setError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/sponsored/${campaignId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update campaign.");
        return;
      }
      setNotice(json.data.message);
      await loadData(true);
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancelDraft(campaignId: string) {
    setBusyId(campaignId);
    setError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/sponsored/${campaignId}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not cancel boost draft.");
        return;
      }
      setNotice(json.data.message);
      await loadData(true);
    } finally {
      setBusyId(null);
    }
  }

  const maxDailyImpressions = useMemo(
    () =>
      Math.max(
        1,
        ...(data?.dailySeries ?? []).map((d) => d.impressions)
      ),
    [data?.dailySeries]
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
        Loading Sponsored Listings...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            SPONSORED LISTINGS
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Promotions &amp; Search Boosts
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Pin your services or in-stock products into the top 3 Marketplace
            slots across your sector and pincodes with real-time impression,
            click, and conversion tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadData(true)}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2.5 font-mono text-xs font-bold uppercase text-zinc-950 hover:bg-[#f7ffe6] disabled:opacity-55"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            Refresh
          </button>

          <button
            type="button"
            disabled={!data?.kycApproved}
            onClick={() => openLaunchModal()}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-50 disabled:shadow-none"
          >
            <Rocket className="h-4 w-4" />
            Launch Boost
          </button>
        </div>
      </div>

      {/* KYC Gate or Pro Discount Banner */}
      {data && !data.kycApproved && (
        <div className="border-2 border-amber-600 bg-amber-50 p-4 text-xs text-amber-950">
          <strong className="font-mono uppercase">
            KYC Approval Required:
          </strong>{" "}
          Sponsored Listings unlock automatically once Platform Administration
          approves your Business KYC and your storefront is active.
        </div>
      )}

      {data && data.kycApproved && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-[#09090b] bg-[#09090b] px-4 py-3 text-xs text-white">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4 w-4 shrink-0 text-[#b3fc00]" />
            {data.boostDiscountPercent > 0 ? (
              <span>
                <strong className="font-mono uppercase text-[#b3fc00]">
                  {data.planCode.toUpperCase()} PERK ACTIVE:
                </strong>{" "}
                You automatically save{" "}
                <strong>{data.boostDiscountPercent}%</strong> on every 7-, 15-,
                and 30-day Sponsored Boost.
              </span>
            ) : (
              <span>
                Upgrade to{" "}
                <strong className="text-[#b3fc00]">Pro Seller</strong> or{" "}
                <strong className="text-[#b3fc00]">Enterprise Partner</strong>{" "}
                to save 15%–25% on all Sponsored Boosts and cap commissions.
              </span>
            )}
          </div>
          {data.boostDiscountPercent === 0 && (
            <Link
              href={`/business/${businessId}/subscription`}
              className="border border-[#b3fc00] bg-[#b3fc00] px-3 py-1 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
            >
              View Pro Plans →
            </Link>
          )}
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 border border-red-600 bg-red-50 p-3.5 text-xs font-semibold text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2.5 border border-[#09090b] bg-[#f7ffe6] p-3.5 text-xs font-semibold text-[#121900]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#486500]" />
          <span>{notice}</span>
        </div>
      )}

      {/* KPI Strip */}
      {data && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="border border-[#09090b] bg-[#09090b] p-5 text-white">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Active Boosts
              </p>
              <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
                <Rocket className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 font-mono text-3xl font-extrabold text-[#b3fc00]">
              {data.kpis.activeCampaigns}
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              Pinned in top 3 search slots
            </p>
          </div>

          <div className="border border-[#09090b] bg-white p-5">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Verified Views
              </p>
              <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
                <Eye className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
              {data.kpis.totalImpressions.toLocaleString("en-IN")}
            </p>
            <p className="mt-1 font-mono text-[11px] font-bold text-[#364c00]">
              {data.kpis.totalClicks.toLocaleString("en-IN")} clicks ·{" "}
              {data.kpis.avgCtr}% CTR
            </p>
          </div>

          <div className="border border-[#09090b] bg-white p-5">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Attributed Sales
              </p>
              <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f7ffe6] text-[#364c00]">
                <MousePointerClick className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
              ₹{data.kpis.totalConversionRevenue.toLocaleString("en-IN")}
            </p>
            <p className="mt-1 text-xs text-zinc-600">
              {data.kpis.totalConversions} bookings / orders (24h window)
            </p>
          </div>

          <div className="border border-[#09090b] bg-white p-5">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Total Ad Spend
              </p>
              <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
                <TrendingUp className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
              ₹{data.kpis.totalAdSpend.toLocaleString("en-IN")}
            </p>
            <p className="mt-1 font-mono text-[11px] font-bold text-[#364c00]">
              ROAS: {data.kpis.overallRoas}x
            </p>
          </div>
        </div>
      )}

      {/* 30-Day Daily Impressions & Clicks Strip */}
      {data && data.dailySeries.length > 0 && (
        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#486500]" />
              <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                Daily Sponsored Performance (Last 30 Days)
              </h2>
            </div>
            <div className="flex items-center gap-3 font-mono text-[10px] font-bold uppercase text-zinc-600">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 border border-[#09090b] bg-[#09090b]" />
                Impressions
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 border border-[#09090b] bg-[#b3fc00]" />
                Clicks
              </span>
            </div>
          </div>

          <div className="mt-4 flex h-32 items-end gap-1.5 overflow-x-auto pb-1">
            {data.dailySeries.slice(-21).map((pt) => {
              const impPct = Math.max(
                6,
                Math.round((pt.impressions / maxDailyImpressions) * 100)
              );
              const clkPct =
                pt.clicks > 0
                  ? Math.max(
                      6,
                      Math.round((pt.clicks / maxDailyImpressions) * 100)
                    )
                  : 0;
              return (
                <div
                  key={pt.date}
                  title={`${pt.date}: ${pt.impressions} views, ${pt.clicks} clicks, ${pt.conversions} conversions`}
                  className="flex min-w-[28px] flex-1 flex-col items-center gap-1"
                >
                  <div className="flex h-24 w-full items-end justify-center gap-0.5">
                    <div
                      style={{ height: `${impPct}%` }}
                      className="w-2.5 bg-[#09090b]"
                    />
                    {clkPct > 0 && (
                      <div
                        style={{ height: `${clkPct}%` }}
                        className="w-2.5 border border-[#09090b] bg-[#b3fc00]"
                      />
                    )}
                  </div>
                  <span className="font-mono text-[9px] text-zinc-500">
                    {pt.date.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Campaigns List */}
      <div className="border border-[#09090b] bg-white">
        <div className="flex items-center justify-between border-b border-[#09090b] bg-[#f5f6f2] px-5 py-3.5">
          <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
            Your Boost Campaigns ({data?.campaigns.length ?? 0})
          </h2>
          <span className="font-mono text-[10px] font-bold uppercase text-zinc-500">
            B2B GST Invoices Auto-Emailed
          </span>
        </div>

        {!data || data.campaigns.length === 0 ? (
          <div className="p-12 text-center">
            <Rocket className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
            <p className="text-sm font-extrabold text-zinc-950">
              No Sponsored Campaigns yet
            </p>
            <p className="mt-1 text-xs text-zinc-600">
              Boost your top-converting service or product for 7, 15, or 30 days
              to capture high-intent local buyers.
            </p>
            {data?.kycApproved && (
              <button
                type="button"
                onClick={() => openLaunchModal()}
                className="mt-4 inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-xs font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
              >
                <Plus className="h-3.5 w-3.5" />
                Launch First Boost
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-300 bg-[#f5f6f2] font-mono text-[10px] uppercase tracking-wider text-zinc-600">
                  <tr>
                    <th className="px-4 py-3">Campaign &amp; Listing</th>
                    <th className="px-4 py-3">Status / Window</th>
                    <th className="px-4 py-3 text-right">Views / Clicks</th>
                    <th className="px-4 py-3 text-right">CTR / Conv</th>
                    <th className="px-4 py-3 text-right">Paid (incl. GST)</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {data.campaigns.map((c) => {
                    const isBusy = busyId === c.id;
                    return (
                      <tr key={c.id} className="hover:bg-[#f5f6f2]/60">
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-1.5">
                            <span className="border border-zinc-300 bg-[#f5f6f2] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-zinc-950">
                              {c.campaignNumber}
                            </span>
                            <span className="border border-[#09090b] bg-white px-1.5 py-0.5 font-mono text-[9px] font-extrabold uppercase">
                              {c.targetType}
                            </span>
                          </div>
                          <p className="mt-1 font-bold text-zinc-950">
                            {c.targetTitleSnapshot}
                          </p>
                          <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                            {c.durationDays}d ·{" "}
                            {c.targetPincodes.length > 0
                              ? `${c.targetPincodes.length} pincodes`
                              : "All service pincodes"}
                          </p>
                          {c.revokedReason && (
                            <p className="mt-1 text-[11px] font-semibold text-red-700">
                              Revoked: {c.revokedReason}
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-block border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${statusPillStyle(
                              c.status
                            )}`}
                          >
                            {c.status.replace(/_/g, " ")}
                          </span>
                          <p className="mt-1 font-mono text-[10px] text-zinc-600">
                            {c.startsAt
                              ? `${fmtDate(c.startsAt)} → ${fmtDate(c.endsAt)}`
                              : "Awaiting payment"}
                          </p>
                        </td>

                        <td className="px-4 py-3.5 text-right font-mono">
                          <p className="font-extrabold text-zinc-950">
                            {c.totals.impressions.toLocaleString("en-IN")} views
                          </p>
                          <p className="text-[11px] text-zinc-600">
                            {c.totals.clicks.toLocaleString("en-IN")} clicks
                          </p>
                        </td>

                        <td className="px-4 py-3.5 text-right font-mono">
                          <p className="font-extrabold text-[#364c00]">
                            {c.totals.ctr}% CTR
                          </p>
                          <p className="text-[11px] text-zinc-600">
                            {c.totals.conversions} conv · ₹
                            {c.totals.conversionRevenue.toLocaleString("en-IN")}
                          </p>
                        </td>

                        <td className="px-4 py-3.5 text-right font-mono">
                          <p className="font-extrabold text-zinc-950">
                            ₹{c.grandTotal.toLocaleString("en-IN")}
                          </p>
                          {c.totals.roas > 0 && (
                            <p className="text-[10px] font-bold text-[#364c00]">
                              ROAS {c.totals.roas}x
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            {c.status === "pending_payment" && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setPayCampaignId(c.id)}
                                  className="inline-flex items-center gap-1 border border-[#09090b] bg-[#b3fc00] px-2.5 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                                >
                                  <CreditCard className="h-3 w-3" />
                                  Pay Now
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleCancelDraft(c.id)}
                                  className="border border-red-600 bg-white p-1.5 text-red-600 hover:bg-red-50"
                                  title="Cancel Draft"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}

                            {c.status === "active" && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    handleCampaignAction(c.id, "pause")
                                  }
                                  className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase text-zinc-900 hover:bg-amber-50"
                                >
                                  <Pause className="h-3 w-3" />
                                  Pause
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    openLaunchModal({
                                      type: c.targetType,
                                      id: c.targetId,
                                      extend: true,
                                    })
                                  }
                                  className="border border-[#09090b] bg-[#f7ffe6] px-2.5 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#121900] hover:bg-[#b3fc00]"
                                >
                                  + Extend
                                </button>
                              </>
                            )}

                            {c.status === "paused" && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  handleCampaignAction(c.id, "resume")
                                }
                                className="inline-flex items-center gap-1 border border-[#09090b] bg-[#b3fc00] px-2.5 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                              >
                                <Play className="h-3 w-3" />
                                Resume
                              </button>
                            )}

                            {c.paymentStatus === "paid" && (
                              <a
                                href={`/api/v1/documents/growth-invoice/sponsored_campaign/${c.id}/pdf`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase text-zinc-900 hover:bg-[#f7ffe6]"
                              >
                                <FileText className="h-3 w-3 text-[#486500]" />
                                GST PDF
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Layout */}
            <div className="divide-y divide-zinc-200 lg:hidden">
              {data.campaigns.map((c) => {
                const isBusy = busyId === c.id;
                return (
                  <div key={c.id} className="space-y-3 p-4 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="border border-zinc-300 bg-[#f5f6f2] px-1.5 py-0.5 font-mono text-[10px] font-extrabold">
                            {c.campaignNumber}
                          </span>
                          <span
                            className={`border px-1.5 py-0.5 font-mono text-[9px] font-extrabold uppercase ${statusPillStyle(
                              c.status
                            )}`}
                          >
                            {c.status.replace(/_/g, " ")}
                          </span>
                        </div>
                        <p className="mt-1.5 font-extrabold text-zinc-950">
                          {c.targetTitleSnapshot}
                        </p>
                        <p className="font-mono text-[10px] text-zinc-500">
                          {c.durationDays}d {c.targetType} ·{" "}
                          {c.startsAt
                            ? `${fmtDate(c.startsAt)} → ${fmtDate(c.endsAt)}`
                            : "Unpaid"}
                        </p>
                      </div>
                      <p className="font-mono text-sm font-extrabold text-zinc-950">
                        ₹{c.grandTotal.toLocaleString("en-IN")}
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-2 border border-zinc-200 bg-[#f5f6f2] p-2.5 font-mono text-[10px]">
                      <div>
                        <span className="block text-zinc-500">VIEWS</span>
                        <strong>{c.totals.impressions}</strong>
                      </div>
                      <div>
                        <span className="block text-zinc-500">CLICKS/CTR</span>
                        <strong>
                          {c.totals.clicks} ({c.totals.ctr}%)
                        </strong>
                      </div>
                      <div>
                        <span className="block text-zinc-500">SALES</span>
                        <strong>
                          ₹{c.totals.conversionRevenue.toLocaleString("en-IN")}
                        </strong>
                      </div>
                    </div>

                    {c.revokedReason && (
                      <p className="border border-red-300 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-700">
                        Revoked: {c.revokedReason}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2">
                      {c.status === "pending_payment" && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setPayCampaignId(c.id)}
                            className="inline-flex items-center gap-1 border border-[#09090b] bg-[#b3fc00] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b]"
                          >
                            <CreditCard className="h-3 w-3" />
                            Pay Now
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleCancelDraft(c.id)}
                            className="border border-red-600 bg-white px-3 py-1.5 font-mono text-[10px] font-bold uppercase text-red-600"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                      {c.status === "active" && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleCampaignAction(c.id, "pause")}
                            className="border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[10px] font-bold uppercase"
                          >
                            Pause
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              openLaunchModal({
                                type: c.targetType,
                                id: c.targetId,
                                extend: true,
                              })
                            }
                            className="border border-[#09090b] bg-[#f7ffe6] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase"
                          >
                            + Extend
                          </button>
                        </>
                      )}
                      {c.status === "paused" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleCampaignAction(c.id, "resume")}
                          className="border border-[#09090b] bg-[#b3fc00] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase"
                        >
                          Resume
                        </button>
                      )}
                      {c.paymentStatus === "paid" && (
                        <a
                          href={`/api/v1/documents/growth-invoice/sponsored_campaign/${c.id}/pdf`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[10px] font-bold uppercase"
                        >
                          <FileText className="h-3 w-3 text-[#486500]" />
                          GST PDF
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Launch / Extend Boost Modal */}
      <AnimatePresence>
        {modalOpen && data && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !submitting && setModalOpen(false)}
              className="fixed inset-0 bg-zinc-950/75"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.98, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 10 }}
              className="relative z-10 flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#b3fc00]"
            >
              <div className="flex items-start justify-between gap-3 border-b-2 border-[#b3fc00] bg-[#09090b] px-6 py-4 text-white">
                <div>
                  <p className="font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#b3fc00]">
                    {allowExtend ? "EXTEND ACTIVE BOOST" : "NEW SPONSORED BOOST"}
                  </p>
                  <h2 className="mt-1 text-lg font-extrabold">
                    Pin Your Listing to Top Search Slots
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setModalOpen(false)}
                  className="border border-zinc-700 bg-zinc-900 p-2 text-zinc-300 hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form
                id="launch-boost-form"
                onSubmit={handleCreateCampaign}
                className="flex-1 space-y-5 overflow-y-auto p-6"
              >
                {modalError && (
                  <div className="flex items-start gap-2 border border-red-600 bg-red-50 p-3 text-xs font-semibold text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{modalError}</span>
                  </div>
                )}

                {/* Target Type Switcher */}
                <div>
                  <p className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                    1. Choose Listing Type
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(["service", "product"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        disabled={allowExtend}
                        onClick={() => handleTypeSwitch(t)}
                        className={`border px-3 py-2.5 font-mono text-xs font-extrabold uppercase transition-colors ${
                          targetType === t
                            ? "border-2 border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                            : "border-zinc-300 bg-white text-zinc-700 hover:border-[#09090b]"
                        } disabled:opacity-60`}
                      >
                        {t === "service"
                          ? `Service (${data.eligibleServices.length})`
                          : `Product (${data.eligibleProducts.length})`}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Target Listing Selector */}
                <div>
                  <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                    2. Select {targetType === "service" ? "Service" : "In-Stock Product"} *
                  </label>
                  {targetOptions.length === 0 ? (
                    <p className="border border-amber-500 bg-amber-50 p-3 text-xs text-amber-900">
                      No eligible active{" "}
                      {targetType === "service"
                        ? "services"
                        : "in-stock products"}{" "}
                      found. Publish one first to boost it.
                    </p>
                  ) : (
                    <AnimatedDropdown
                      options={targetOptions}
                      value={targetId}
                      onChange={setTargetId}
                      placeholder={`Select a ${targetType}`}
                    />
                  )}
                </div>

                {/* Package Duration Cards */}
                <div>
                  <p className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                    3. Select Boost Duration (excl. 18% GST)
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    {filteredPackages.map((pkg) => {
                      const active = selectedPackage?.code === pkg.code;
                      return (
                        <button
                          key={pkg.code}
                          type="button"
                          onClick={() => setPackageCode(pkg.code)}
                          className={`border p-3 text-left transition-all ${
                            active
                              ? "border-2 border-[#09090b] bg-[#f7ffe6] shadow-[3px_3px_0px_#09090b]"
                              : "border-zinc-300 bg-white hover:border-[#09090b]"
                          }`}
                        >
                          <p className="font-mono text-[10px] font-extrabold uppercase text-[#364c00]">
                            {pkg.durationDays} Days
                          </p>
                          <p className="mt-1 font-mono text-lg font-black text-zinc-950">
                            ₹{pkg.taxableAmount.toLocaleString("en-IN")}
                          </p>
                          {pkg.discountAmount > 0 && (
                            <p className="font-mono text-[10px] text-zinc-500 line-through">
                              ₹{pkg.basePrice.toLocaleString("en-IN")}
                            </p>
                          )}
                          <p className="mt-1 font-mono text-[9px] text-zinc-500">
                            Total ₹{pkg.grandTotal.toLocaleString("en-IN")} incl.
                            GST
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Optional Pincode Subset */}
                {data.servicePincodes.length > 0 && (
                  <div>
                    <p className="mb-1.5 flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      <MapPin className="h-3.5 w-3.5 text-[#486500]" />
                      4. Pincode Targeting (leave unselected for all{" "}
                      {data.servicePincodes.length} pincodes)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {data.servicePincodes.slice(0, 18).map((pin) => {
                        const active = selectedPincodes.includes(pin);
                        return (
                          <button
                            key={pin}
                            type="button"
                            onClick={() => togglePincode(pin)}
                            className={`border px-2 py-1 font-mono text-[10px] font-bold ${
                              active
                                ? "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
                                : "border-zinc-300 bg-[#f5f6f2] text-zinc-700 hover:border-[#09090b]"
                            }`}
                          >
                            {pin}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* GST Price Breakdown */}
                {selectedPackage && (
                  <div className="space-y-1.5 border border-[#09090b] bg-[#09090b] p-4 font-mono text-xs text-white">
                    <div className="flex justify-between text-zinc-400">
                      <span>{selectedPackage.label}</span>
                      <span>
                        ₹{selectedPackage.basePrice.toLocaleString("en-IN")}
                      </span>
                    </div>
                    {selectedPackage.discountAmount > 0 && (
                      <div className="flex justify-between font-bold text-[#b3fc00]">
                        <span>
                          Pro Discount ({selectedPackage.discountPercent}%)
                        </span>
                        <span>
                          -₹
                          {selectedPackage.discountAmount.toLocaleString("en-IN")}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-zinc-400">
                      <span>
                        {selectedPackage.isInterstate
                          ? `IGST (${selectedPackage.taxRate}%)`
                          : `CGST + SGST (${selectedPackage.taxRate}%)`}
                      </span>
                      <span>
                        ₹{selectedPackage.taxAmount.toLocaleString("en-IN")}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-zinc-800 pt-2 text-sm font-extrabold text-[#b3fc00]">
                      <span>TOTAL PAYABLE</span>
                      <span>
                        ₹{selectedPackage.grandTotal.toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-zinc-500">
                  Note: You can pause/resume an active boost anytime, but
                  voluntary pauses do not extend the fixed expiry date. B2B GST
                  invoice (SAC 998365) is emailed automatically upon payment.
                </p>
              </form>

              <div className="flex justify-end gap-2 border-t border-zinc-200 bg-[#f5f6f2] px-6 py-4">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setModalOpen(false)}
                  className="border border-[#09090b] bg-white px-4 py-2 text-xs font-bold uppercase text-zinc-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="launch-boost-form"
                  disabled={submitting || !selectedPackage || !targetId}
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-5 py-2 font-mono text-xs font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CreditCard className="h-3.5 w-3.5" />
                  )}
                  Proceed to Razorpay
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Razorpay Checkout Modal for Sponsored Campaigns */}
      <CustomRazorpayModal
        open={Boolean(payCampaignId)}
        targetType="sponsored_campaign"
        targetId={payCampaignId || undefined}
        onClose={() => setPayCampaignId(null)}
        onSuccess={(info) => {
          setPayCampaignId(null);
          setNotice(info.message);
          setError("");
          loadData(true);
        }}
        onError={(msg) => setError(msg)}
      />
    </div>
  );
}
