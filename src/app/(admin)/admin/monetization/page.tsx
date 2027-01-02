"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Ban,
  BarChart3,
  CheckCircle2,
  Crown,
  Eye,
  FileText,
  Gift,
  Loader2,
  RefreshCw,
  Rocket,
  Save,
  Settings2,
  SlidersHorizontal,
  TrendingUp,
  X,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

type AdminTab = "campaigns" | "subscriptions" | "config";

interface AdminCampaign {
  id: string;
  campaignNumber: string;
  businessId: string;
  businessName: string;
  businessCity: string;
  targetType: "service" | "product";
  targetTitleSnapshot: string;
  targetPincodes: string[];
  durationDays: number;
  status:
    | "pending_payment"
    | "active"
    | "paused"
    | "expired"
    | "revoked_by_admin"
    | "cancelled";
  paymentStatus: "unpaid" | "paid" | "waived";
  grandTotal: number;
  platformInvoiceNumber: string;
  startsAt: string | null;
  endsAt: string | null;
  revokedReason: string;
  totals: {
    impressions: number;
    clicks: number;
    ctr: number;
    conversions: number;
    conversionRevenue: number;
  };
  createdAt: string;
}

interface AdminCampaignKpis {
  activeCampaigns: number;
  totalAdRevenue: number;
  totalImpressions: number;
  totalClicks: number;
  avgCtr: number;
  totalConversions: number;
}

interface AdminPlanItem {
  id: string;
  code: "starter" | "pro" | "enterprise";
  name: string;
  tagline: string;
  monthlyPrice: number;
  annualPrice: number;
  taxRate: number;
  commissionRateCap: number | null;
  entitlements: {
    priorityDispatchAnalytics: boolean;
    brandedPdf: boolean;
    boostDiscountPercent: number;
    monthlyFreeBoosts: number;
    partnerBadgeLabel: string;
  };
  isActive: boolean;
}

interface AdminPackageItem {
  id: string;
  code: string;
  label: string;
  targetType: "service" | "product";
  durationDays: 7 | 15 | 30;
  basePrice: number;
  taxRate: number;
  isActive: boolean;
}

interface AdminSubscriptionRow {
  id: string;
  subscriptionNumber: string;
  businessId: string;
  businessName: string;
  businessCity: string;
  planCode: string;
  planName: string;
  billingCycle: string;
  status: string;
  paymentStatus: string;
  grandTotal: number;
  commissionRateCap: number | null;
  platformInvoiceNumber: string;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  adminNote: string;
  createdAt: string;
}

interface AdminBusinessOption {
  id: string;
  name: string;
  city: string;
  planCode: string;
  status: string;
}

interface AdminPlanPayload {
  kpis: {
    activePaidBusinesses: number;
    graceBusinesses: number;
    estimatedMrr: number;
    totalSubscriptionRevenue: number;
  };
  plans: AdminPlanItem[];
  packages: AdminPackageItem[];
  subscriptions: AdminSubscriptionRow[];
  businesses: AdminBusinessOption[];
}

interface PlanDraft {
  name: string;
  tagline: string;
  monthlyPrice: string;
  annualPrice: string;
  taxRate: string;
  commissionRateCap: string;
  boostDiscountPercent: string;
  partnerBadgeLabel: string;
  priorityDispatchAnalytics: boolean;
  brandedPdf: boolean;
  isActive: boolean;
}

interface PackageDraft {
  label: string;
  basePrice: string;
  taxRate: string;
  isActive: boolean;
}

const CAMPAIGN_FILTER_OPTIONS: DropdownOption[] = [
  { value: "all", label: "All Campaigns" },
  { value: "active", label: "Active Only" },
  { value: "paused", label: "Paused" },
  { value: "pending_payment", label: "Pending Payment" },
  { value: "expired", label: "Expired" },
  { value: "revoked_by_admin", label: "Revoked by Admin" },
];

const GRANT_PLAN_OPTIONS: DropdownOption[] = [
  {
    value: "pro",
    label: "Pro Seller",
    description: "6% cap · Analytics · Branded PDFs",
  },
  {
    value: "enterprise",
    label: "Enterprise Partner",
    description: "3% cap · White-label PDFs · CSV Export",
  },
  {
    value: "starter",
    label: "Revert to Starter",
    description: "Revoke active paid plan immediately",
  },
];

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

function campaignStatusClass(status: AdminCampaign["status"]): string {
  switch (status) {
    case "active":
      return "border-[#09090b] bg-[#b3fc00] text-[#09090b]";
    case "paused":
      return "border-amber-600 bg-amber-50 text-amber-900";
    case "revoked_by_admin":
      return "border-red-600 bg-red-50 text-red-700";
    case "pending_payment":
      return "border-[#09090b] bg-[#09090b] text-[#b3fc00]";
    default:
      return "border-zinc-400 bg-zinc-200 text-zinc-700";
  }
}

export default function AdminMonetizationPage() {
  const [tab, setTab] = useState<AdminTab>("campaigns");
  const [campaignStatusFilter, setCampaignStatusFilter] = useState("all");

  const [campaignKpis, setCampaignKpis] = useState<AdminCampaignKpis | null>(
    null
  );
  const [campaigns, setCampaigns] = useState<AdminCampaign[]>([]);
  const [planPayload, setPlanPayload] = useState<AdminPlanPayload | null>(null);

  const [planDrafts, setPlanDrafts] = useState<Record<string, PlanDraft>>({});
  const [pkgDrafts, setPkgDrafts] = useState<Record<string, PackageDraft>>({});

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Revoke Campaign Modal
  const [revokeTarget, setRevokeTarget] = useState<AdminCampaign | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [revoking, setRevoking] = useState(false);

  // Manual Subscription Grant / Revoke Modal
  const [grantOpen, setGrantOpen] = useState(false);
  const [grantBusinessId, setGrantBusinessId] = useState("");
  const [grantPlanCode, setGrantPlanCode] = useState("pro");
  const [grantDurationDays, setGrantDurationDays] = useState("30");
  const [grantNote, setGrantNote] = useState("");
  const [granting, setGranting] = useState(false);

  const loadAll = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);

      try {
        const [campRes, plansRes] = await Promise.all([
          fetch(
            `/api/v1/admin/monetization/campaigns?status=${encodeURIComponent(
              campaignStatusFilter
            )}`,
            { cache: "no-store" }
          ),
          fetch("/api/v1/admin/monetization/plans", { cache: "no-store" }),
        ]);

        const [campJson, plansJson] = await Promise.all([
          campRes.json(),
          plansRes.json(),
        ]);

        if (!campRes.ok || !campJson.success) {
          setError(campJson.message || "Failed to load sponsored campaigns.");
          return;
        }
        if (!plansRes.ok || !plansJson.success) {
          setError(plansJson.message || "Failed to load subscription plans.");
          return;
        }

        setCampaignKpis(campJson.data.kpis);
        setCampaigns(campJson.data.campaigns || []);

        const pp: AdminPlanPayload = plansJson.data;
        setPlanPayload(pp);

        const nextPlanDrafts: Record<string, PlanDraft> = {};
        for (const p of pp.plans) {
          nextPlanDrafts[p.id] = {
            name: p.name,
            tagline: p.tagline || "",
            monthlyPrice: String(p.monthlyPrice),
            annualPrice: String(p.annualPrice),
            taxRate: String(p.taxRate),
            commissionRateCap:
              p.commissionRateCap === null ? "" : String(p.commissionRateCap),
            boostDiscountPercent: String(
              p.entitlements?.boostDiscountPercent ?? 0
            ),
            partnerBadgeLabel: p.entitlements?.partnerBadgeLabel || "",
            priorityDispatchAnalytics: Boolean(
              p.entitlements?.priorityDispatchAnalytics
            ),
            brandedPdf: Boolean(p.entitlements?.brandedPdf),
            isActive: Boolean(p.isActive),
          };
        }
        setPlanDrafts(nextPlanDrafts);

        const nextPkgDrafts: Record<string, PackageDraft> = {};
        for (const pkg of pp.packages) {
          nextPkgDrafts[pkg.id] = {
            label: pkg.label,
            basePrice: String(pkg.basePrice),
            taxRate: String(pkg.taxRate),
            isActive: Boolean(pkg.isActive),
          };
        }
        setPkgDrafts(nextPkgDrafts);
        setError("");
      } catch {
        setError("Network error while loading monetization console.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [campaignStatusFilter]
  );

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  const businessOptions: DropdownOption[] = useMemo(
    () =>
      (planPayload?.businesses ?? []).map((b) => ({
        value: b.id,
        label: b.name,
        description: `${b.city || "India"} · Current: ${b.planCode.toUpperCase()}`,
      })),
    [planPayload?.businesses]
  );

  async function handleRevokeSubmit(e: FormEvent) {
    e.preventDefault();
    if (!revokeTarget || revoking) return;
    setRevoking(true);
    setError("");
    setNotice("");

    try {
      const res = await fetch("/api/v1/admin/monetization/campaigns", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaignId: revokeTarget.id,
          reason: revokeReason.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not revoke campaign.");
        return;
      }

      setRevokeTarget(null);
      setRevokeReason("");
      setNotice(json.data.message);
      await loadAll(true);
    } catch {
      setError("Network error while revoking campaign.");
    } finally {
      setRevoking(false);
    }
  }

  async function handleGrantSubmit(e: FormEvent) {
    e.preventDefault();
    if (!grantBusinessId || granting) return;
    setGranting(true);
    setError("");
    setNotice("");

    try {
      const res = await fetch("/api/v1/admin/monetization/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: grantBusinessId,
          planCode: grantPlanCode,
          durationDays:
            grantPlanCode === "starter"
              ? 30
              : Math.max(1, Number(grantDurationDays || 30)),
          adminNote: grantNote.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update business subscription.");
        return;
      }

      setGrantOpen(false);
      setGrantNote("");
      setNotice(json.data.message);
      await loadAll(true);
    } catch {
      setError("Network error while updating business subscription.");
    } finally {
      setGranting(false);
    }
  }

  async function handleSavePlan(planId: string) {
    const draft = planDrafts[planId];
    if (!draft || savingKey) return;
    setSavingKey(`plan:${planId}`);
    setError("");
    setNotice("");

    try {
      const capVal =
        draft.commissionRateCap.trim() === ""
          ? null
          : Number(draft.commissionRateCap);

      const res = await fetch("/api/v1/admin/monetization/plans", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity: "plan",
          planId,
          name: draft.name.trim(),
          tagline: draft.tagline.trim(),
          monthlyPrice: Number(draft.monthlyPrice),
          annualPrice: Number(draft.annualPrice),
          taxRate: Number(draft.taxRate),
          commissionRateCap: capVal,
          boostDiscountPercent: Number(draft.boostDiscountPercent),
          partnerBadgeLabel: draft.partnerBadgeLabel.trim(),
          priorityDispatchAnalytics: draft.priorityDispatchAnalytics,
          brandedPdf: draft.brandedPdf,
          isActive: draft.isActive,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update subscription plan.");
        return;
      }
      setNotice(json.data.message);
      await loadAll(true);
    } catch {
      setError("Network error while saving plan.");
    } finally {
      setSavingKey(null);
    }
  }

  async function handleSavePackage(packageId: string) {
    const draft = pkgDrafts[packageId];
    if (!draft || savingKey) return;
    setSavingKey(`pkg:${packageId}`);
    setError("");
    setNotice("");

    try {
      const res = await fetch("/api/v1/admin/monetization/plans", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity: "package",
          packageId,
          label: draft.label.trim(),
          basePrice: Number(draft.basePrice),
          taxRate: Number(draft.taxRate),
          isActive: draft.isActive,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update boost package.");
        return;
      }
      setNotice(json.data.message);
      await loadAll(true);
    } catch {
      setError("Network error while saving boost package.");
    } finally {
      setSavingKey(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
        Loading Ads &amp; Pro Plans Console...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            PLATFORM MONETIZATION
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Sponsored Ads &amp; Pro Seller Subscriptions
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Track B2B ad revenue &amp; SaaS MRR, moderate active sponsored
            campaigns, grant complimentary Pro plans, and tune pricing tiers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadAll(true)}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2.5 font-mono text-xs font-bold uppercase hover:bg-[#f7ffe6] disabled:opacity-55"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            Refresh
          </button>

          <button
            type="button"
            onClick={() => {
              setGrantBusinessId(planPayload?.businesses[0]?.id ?? "");
              setGrantPlanCode("pro");
              setGrantDurationDays("30");
              setGrantNote("");
              setGrantOpen(true);
            }}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300]"
          >
            <Gift className="h-4 w-4" />
            Grant / Adjust Plan
          </button>
        </div>
      </div>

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

      {/* Platform Revenue & Growth KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Subscription MRR
            </p>
            <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
              <Crown className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-[#b3fc00]">
            ₹{(planPayload?.kpis.estimatedMrr ?? 0).toLocaleString("en-IN")}
          </p>
          <p className="mt-1 font-mono text-[11px] text-zinc-400">
            {planPayload?.kpis.activePaidBusinesses ?? 0} active paid ·{" "}
            {planPayload?.kpis.graceBusinesses ?? 0} in grace
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Total Ad Revenue
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f7ffe6] text-[#364c00]">
              <Rocket className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            ₹{(campaignKpis?.totalAdRevenue ?? 0).toLocaleString("en-IN")}
          </p>
          <p className="mt-1 font-mono text-[11px] text-zinc-600">
            {campaignKpis?.activeCampaigns ?? 0} live campaigns right now
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Total SaaS Revenue
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
              <TrendingUp className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            ₹
            {(planPayload?.kpis.totalSubscriptionRevenue ?? 0).toLocaleString(
              "en-IN"
            )}
          </p>
          <p className="mt-1 font-mono text-[11px] text-zinc-600">
            Incl. B2B GST (SAC 998314)
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Platform Ad CTR
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
              <Eye className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {campaignKpis?.avgCtr ?? 0}%
          </p>
          <p className="mt-1 font-mono text-[11px] text-zinc-600">
            {(campaignKpis?.totalImpressions ?? 0).toLocaleString("en-IN")}{" "}
            views · {campaignKpis?.totalClicks ?? 0} clicks ·{" "}
            {campaignKpis?.totalConversions ?? 0} conv
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-zinc-300 pb-3">
        {(
          [
            {
              id: "campaigns",
              label: `Sponsored Campaigns (${campaigns.length})`,
              icon: BarChart3,
            },
            {
              id: "subscriptions",
              label: `Business Subscriptions (${planPayload?.subscriptions.length ?? 0})`,
              icon: Crown,
            },
            {
              id: "config",
              label: "Plans & Boost Packages",
              icon: Settings2,
            },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 border px-4 py-2 font-mono text-xs font-extrabold uppercase tracking-wider transition-colors ${
                active
                  ? "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
                  : "border-[#09090b] bg-white text-zinc-900 hover:bg-[#f7ffe6]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ===================================================================
          TAB 1: SPONSORED CAMPAIGNS MODERATION
         =================================================================== */}
      {tab === "campaigns" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border border-[#09090b] bg-white p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-zinc-700">
              <SlidersHorizontal className="h-4 w-4 text-[#486500]" />
              <span>Filter Sponsored Campaigns</span>
            </div>
            <div className="w-60">
              <AnimatedDropdown
                options={CAMPAIGN_FILTER_OPTIONS}
                value={campaignStatusFilter}
                onChange={setCampaignStatusFilter}
              />
            </div>
          </div>

          <div className="border border-[#09090b] bg-white">
            {campaigns.length === 0 ? (
              <p className="p-12 text-center text-xs text-zinc-500">
                No sponsored campaigns found for this filter.
              </p>
            ) : (
              <>
                <div className="hidden overflow-x-auto lg:block">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-300 bg-[#f5f6f2] font-mono text-[10px] uppercase text-zinc-600">
                      <tr>
                        <th className="px-4 py-3">Campaign &amp; Business</th>
                        <th className="px-4 py-3">Listing</th>
                        <th className="px-4 py-3">Status / Window</th>
                        <th className="px-4 py-3 text-right">
                          Views / Clicks / CTR
                        </th>
                        <th className="px-4 py-3 text-right">Paid</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {campaigns.map((c) => (
                        <tr key={c.id} className="hover:bg-[#f5f6f2]/60">
                          <td className="px-4 py-3.5">
                            <p className="font-mono text-[11px] font-extrabold text-zinc-950">
                              {c.campaignNumber}
                            </p>
                            <p className="mt-0.5 font-bold text-zinc-800">
                              {c.businessName}
                            </p>
                            <p className="text-[10px] text-zinc-500">
                              {c.businessCity}
                            </p>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="border border-[#09090b] bg-white px-1.5 py-0.5 font-mono text-[9px] font-extrabold uppercase">
                              {c.targetType} · {c.durationDays}d
                            </span>
                            <p className="mt-1 font-bold text-zinc-950">
                              {c.targetTitleSnapshot}
                            </p>
                            {c.revokedReason && (
                              <p className="mt-1 text-[11px] text-red-700">
                                Revoked: {c.revokedReason}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-block border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${campaignStatusClass(
                                c.status
                              )}`}
                            >
                              {c.status.replace(/_/g, " ")}
                            </span>
                            <p className="mt-1 font-mono text-[10px] text-zinc-600">
                              {c.startsAt
                                ? `${fmtDate(c.startsAt)} → ${fmtDate(c.endsAt)}`
                                : "Unpaid"}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono">
                            <p className="font-extrabold text-zinc-950">
                              {c.totals.impressions} / {c.totals.clicks}
                            </p>
                            <p className="text-[10px] font-bold text-[#364c00]">
                              {c.totals.ctr}% CTR · {c.totals.conversions} conv
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono font-extrabold text-zinc-950">
                            ₹{c.grandTotal.toLocaleString("en-IN")}
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <div className="inline-flex flex-wrap justify-end gap-1.5">
                              {c.paymentStatus === "paid" && (
                                <a
                                  href={`/api/v1/documents/growth-invoice/sponsored_campaign/${c.id}/pdf`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase hover:bg-[#f7ffe6]"
                                >
                                  <FileText className="h-3 w-3 text-[#486500]" />
                                  GST PDF
                                </a>
                              )}
                              {(c.status === "active" ||
                                c.status === "paused") && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRevokeTarget(c);
                                    setRevokeReason("");
                                  }}
                                  className="inline-flex items-center gap-1 border border-red-600 bg-white px-2.5 py-1.5 font-mono text-[10px] font-extrabold uppercase text-red-600 hover:bg-red-50"
                                >
                                  <Ban className="h-3 w-3" />
                                  Revoke
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Campaign Cards */}
                <div className="divide-y divide-zinc-200 lg:hidden">
                  {campaigns.map((c) => (
                    <div key={c.id} className="space-y-2.5 p-4 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[10px] font-extrabold text-zinc-950">
                              {c.campaignNumber}
                            </span>
                            <span
                              className={`border px-1.5 py-0.5 font-mono text-[9px] font-extrabold uppercase ${campaignStatusClass(
                                c.status
                              )}`}
                            >
                              {c.status.replace(/_/g, " ")}
                            </span>
                          </div>
                          <p className="mt-1 font-extrabold text-zinc-950">
                            {c.targetTitleSnapshot}
                          </p>
                          <p className="text-[11px] text-zinc-600">
                            {c.businessName} · {c.durationDays}d {c.targetType}
                          </p>
                        </div>
                        <p className="font-mono text-sm font-extrabold">
                          ₹{c.grandTotal.toLocaleString("en-IN")}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border border-zinc-200 bg-[#f5f6f2] px-3 py-2 font-mono text-[10px]">
                        <span>
                          {c.totals.impressions} views · {c.totals.clicks} clicks
                          ({c.totals.ctr}%)
                        </span>
                        <span>
                          {c.startsAt
                            ? `${fmtDate(c.startsAt)} → ${fmtDate(c.endsAt)}`
                            : "Unpaid"}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2">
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
                        {(c.status === "active" || c.status === "paused") && (
                          <button
                            type="button"
                            onClick={() => {
                              setRevokeTarget(c);
                              setRevokeReason("");
                            }}
                            className="inline-flex items-center gap-1 border border-red-600 bg-white px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-red-600"
                          >
                            <Ban className="h-3 w-3" />
                            Revoke
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================
          TAB 2: BUSINESS SUBSCRIPTIONS
         =================================================================== */}
      {tab === "subscriptions" && planPayload && (
        <div className="border border-[#09090b] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#09090b] bg-[#f5f6f2] px-5 py-3.5">
            <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
              All Subscription Records ({planPayload.subscriptions.length})
            </h2>
            <span className="font-mono text-[10px] font-bold uppercase text-zinc-500">
              Cron: /api/v1/cron/monetization-lifecycle
            </span>
          </div>

          {planPayload.subscriptions.length === 0 ? (
            <p className="p-12 text-center text-xs text-zinc-500">
              No business subscriptions created yet.
            </p>
          ) : (
            <>
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-200 bg-[#f5f6f2] font-mono text-[10px] uppercase text-zinc-600">
                    <tr>
                      <th className="px-4 py-3">Sub # / Business</th>
                      <th className="px-4 py-3">Plan &amp; Cap</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Period</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3 text-right">Invoice</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200">
                    {planPayload.subscriptions.map((s) => (
                      <tr key={s.id} className="hover:bg-[#f5f6f2]/60">
                        <td className="px-4 py-3.5">
                          <p className="font-mono text-[11px] font-extrabold text-zinc-950">
                            {s.subscriptionNumber}
                          </p>
                          <p className="mt-0.5 font-bold text-zinc-800">
                            {s.businessName}
                          </p>
                          {s.adminNote && (
                            <p className="mt-0.5 text-[10px] text-zinc-500">
                              Note: {s.adminNote}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-extrabold text-zinc-950">
                            {s.planName} ({s.billingCycle})
                          </p>
                          <p className="font-mono text-[10px] text-[#364c00]">
                            Commission cap:{" "}
                            {s.commissionRateCap !== null
                              ? `${s.commissionRateCap}%`
                              : "Sector default"}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-block border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                              s.status === "active"
                                ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                                : s.status === "grace_period"
                                ? "border-red-600 bg-red-50 text-red-700"
                                : "border-zinc-400 bg-zinc-200 text-zinc-700"
                            }`}
                          >
                            {s.status.replace(/_/g, " ")}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-[11px] text-zinc-600">
                          {fmtDate(s.currentPeriodStart)} →{" "}
                          {fmtDate(s.currentPeriodEnd)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-extrabold">
                          {s.paymentStatus === "waived"
                            ? "ADMIN GRANT"
                            : `₹${s.grandTotal.toLocaleString("en-IN")}`}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          {s.paymentStatus === "paid" ? (
                            <a
                              href={`/api/v1/documents/growth-invoice/business_subscription/${s.id}/pdf`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase hover:bg-[#f7ffe6]"
                            >
                              <FileText className="h-3 w-3 text-[#486500]" />
                              GST PDF
                            </a>
                          ) : (
                            <span className="font-mono text-[10px] text-zinc-400">
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Subscription Cards */}
              <div className="divide-y divide-zinc-200 lg:hidden">
                {planPayload.subscriptions.map((s) => (
                  <div key={s.id} className="space-y-2 p-4 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-[10px] font-extrabold text-zinc-950">
                          {s.subscriptionNumber}
                        </p>
                        <p className="font-extrabold text-zinc-900">
                          {s.businessName}
                        </p>
                        <p className="text-[11px] text-zinc-600">
                          {s.planName} ({s.billingCycle})
                        </p>
                      </div>
                      <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase">
                        {s.status.replace(/_/g, " ")}
                      </span>
                    </div>
                    <div className="flex items-center justify-between font-mono text-[10px] text-zinc-600">
                      <span>
                        {fmtDate(s.currentPeriodStart)} →{" "}
                        {fmtDate(s.currentPeriodEnd)}
                      </span>
                      <strong className="text-zinc-950">
                        {s.paymentStatus === "waived"
                          ? "ADMIN GRANT"
                          : `₹${s.grandTotal.toLocaleString("en-IN")}`}
                      </strong>
                    </div>
                    {s.paymentStatus === "paid" && (
                      <a
                        href={`/api/v1/documents/growth-invoice/business_subscription/${s.id}/pdf`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[10px] font-bold uppercase"
                      >
                        <FileText className="h-3 w-3 text-[#486500]" />
                        GST PDF
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* ===================================================================
          TAB 3: LIVE PLANS & BOOST PACKAGES CONFIGURATOR
         =================================================================== */}
      {tab === "config" && planPayload && (
        <div className="space-y-6">
          {/* Subscription Plans */}
          <div className="space-y-3">
            <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
              Pro Seller Subscription Plans (Prices Excl. GST)
            </h2>
            <div className="grid gap-5 lg:grid-cols-3">
              {planPayload.plans.map((plan) => {
                const draft = planDrafts[plan.id];
                if (!draft) return null;
                const isSaving = savingKey === `plan:${plan.id}`;
                return (
                  <div
                    key={plan.id}
                    className="space-y-3.5 border border-[#09090b] bg-white p-5 text-xs"
                  >
                    <div className="flex items-center justify-between border-b border-zinc-200 pb-2.5">
                      <span className="border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#b3fc00]">
                        {plan.code}
                      </span>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[10px] font-bold uppercase">
                        <input
                          type="checkbox"
                          checked={draft.isActive}
                          onChange={(e) =>
                            setPlanDrafts((prev) => ({
                              ...prev,
                              [plan.id]: {
                                ...draft,
                                isActive: e.target.checked,
                              },
                            }))
                          }
                          className="accent-[#09090b]"
                        />
                        Active
                      </label>
                    </div>

                    <div>
                      <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-600">
                        Plan Name
                      </label>
                      <input
                        type="text"
                        value={draft.name}
                        onChange={(e) =>
                          setPlanDrafts((prev) => ({
                            ...prev,
                            [plan.id]: { ...draft, name: e.target.value },
                          }))
                        }
                        className="w-full border border-zinc-300 px-3 py-2 font-bold text-zinc-950"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-600">
                          Monthly (₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={draft.monthlyPrice}
                          onChange={(e) =>
                            setPlanDrafts((prev) => ({
                              ...prev,
                              [plan.id]: {
                                ...draft,
                                monthlyPrice: e.target.value,
                              },
                            }))
                          }
                          className="w-full border border-zinc-300 px-2.5 py-2 font-mono"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-600">
                          Annual (₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={draft.annualPrice}
                          onChange={(e) =>
                            setPlanDrafts((prev) => ({
                              ...prev,
                              [plan.id]: {
                                ...draft,
                                annualPrice: e.target.value,
                              },
                            }))
                          }
                          className="w-full border border-zinc-300 px-2.5 py-2 font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-600">
                          Comm. Cap (%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={50}
                          step="0.5"
                          placeholder="Default"
                          value={draft.commissionRateCap}
                          onChange={(e) =>
                            setPlanDrafts((prev) => ({
                              ...prev,
                              [plan.id]: {
                                ...draft,
                                commissionRateCap: e.target.value,
                              },
                            }))
                          }
                          className="w-full border border-zinc-300 px-2.5 py-2 font-mono"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-600">
                          Boost Disc (%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={50}
                          value={draft.boostDiscountPercent}
                          onChange={(e) =>
                            setPlanDrafts((prev) => ({
                              ...prev,
                              [plan.id]: {
                                ...draft,
                                boostDiscountPercent: e.target.value,
                              },
                            }))
                          }
                          className="w-full border border-zinc-300 px-2.5 py-2 font-mono"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-600">
                        Marketplace Partner Badge
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. PRO PARTNER"
                        value={draft.partnerBadgeLabel}
                        onChange={(e) =>
                          setPlanDrafts((prev) => ({
                            ...prev,
                            [plan.id]: {
                              ...draft,
                              partnerBadgeLabel: e.target.value,
                            },
                          }))
                        }
                        className="w-full border border-zinc-300 px-2.5 py-2 font-mono text-[11px] uppercase"
                      />
                    </div>

                    <div className="space-y-1.5 border border-zinc-200 bg-[#f5f6f2] p-2.5">
                      <label className="flex cursor-pointer items-center gap-2 font-semibold">
                        <input
                          type="checkbox"
                          checked={draft.priorityDispatchAnalytics}
                          onChange={(e) =>
                            setPlanDrafts((prev) => ({
                              ...prev,
                              [plan.id]: {
                                ...draft,
                                priorityDispatchAnalytics: e.target.checked,
                              },
                            }))
                          }
                          className="accent-[#09090b]"
                        />
                        Priority Dispatch Analytics
                      </label>
                      <label className="flex cursor-pointer items-center gap-2 font-semibold">
                        <input
                          type="checkbox"
                          checked={draft.brandedPdf}
                          onChange={(e) =>
                            setPlanDrafts((prev) => ({
                              ...prev,
                              [plan.id]: {
                                ...draft,
                                brandedPdf: e.target.checked,
                              },
                            }))
                          }
                          className="accent-[#09090b]"
                        />
                        Branded PDF Invoices &amp; Quotes
                      </label>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(savingKey)}
                      onClick={() => handleSavePlan(plan.id)}
                      className="flex w-full items-center justify-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-50"
                    >
                      {isSaving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      Save {plan.code}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sponsored Boost Packages */}
          <div className="space-y-3">
            <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
              Sponsored Boost Packages (7 / 15 / 30 Days · Excl. GST)
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {planPayload.packages.map((pkg) => {
                const draft = pkgDrafts[pkg.id];
                if (!draft) return null;
                const isSaving = savingKey === `pkg:${pkg.id}`;
                return (
                  <div
                    key={pkg.id}
                    className="space-y-3 border border-[#09090b] bg-white p-4 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#121900]">
                        {pkg.code}
                      </span>
                      <span className="font-mono text-[10px] font-bold uppercase text-zinc-500">
                        {pkg.targetType} · {pkg.durationDays}d
                      </span>
                    </div>

                    <div>
                      <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-600">
                        Display Label
                      </label>
                      <input
                        type="text"
                        value={draft.label}
                        onChange={(e) =>
                          setPkgDrafts((prev) => ({
                            ...prev,
                            [pkg.id]: { ...draft, label: e.target.value },
                          }))
                        }
                        className="w-full border border-zinc-300 px-2.5 py-2 font-bold"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-600">
                          Base Price (₹)
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={draft.basePrice}
                          onChange={(e) =>
                            setPkgDrafts((prev) => ({
                              ...prev,
                              [pkg.id]: { ...draft, basePrice: e.target.value },
                            }))
                          }
                          className="w-full border border-zinc-300 px-2.5 py-2 font-mono"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-600">
                          GST (%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={28}
                          value={draft.taxRate}
                          onChange={(e) =>
                            setPkgDrafts((prev) => ({
                              ...prev,
                              [pkg.id]: { ...draft, taxRate: e.target.value },
                            }))
                          }
                          className="w-full border border-zinc-300 px-2.5 py-2 font-mono"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[10px] font-bold uppercase">
                        <input
                          type="checkbox"
                          checked={draft.isActive}
                          onChange={(e) =>
                            setPkgDrafts((prev) => ({
                              ...prev,
                              [pkg.id]: {
                                ...draft,
                                isActive: e.target.checked,
                              },
                            }))
                          }
                          className="accent-[#09090b]"
                        />
                        Active
                      </label>

                      <button
                        type="button"
                        disabled={Boolean(savingKey)}
                        onClick={() => handleSavePackage(pkg.id)}
                        className="inline-flex items-center gap-1 border border-[#09090b] bg-[#b3fc00] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-50"
                      >
                        {isSaving ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Save className="h-3 w-3" />
                        )}
                        Save
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Revoke Campaign Modal */}
      <AnimatePresence>
        {revokeTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !revoking && setRevokeTarget(null)}
              className="fixed inset-0 bg-zinc-950/75"
            />
            <motion.form
              initial={{ opacity: 0, scale: 0.98, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 8 }}
              onSubmit={handleRevokeSubmit}
              className="relative z-10 w-full max-w-md overflow-hidden border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#dc2626]"
            >
              <div className="flex items-start justify-between gap-3 border-b-2 border-red-600 bg-[#09090b] px-5 py-4 text-white">
                <div>
                  <p className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-red-400">
                    REVOKE CAMPAIGN · {revokeTarget.campaignNumber}
                  </p>
                  <h2 className="mt-1 text-base font-extrabold">
                    Remove from Sponsored Search Slots
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={revoking}
                  onClick={() => setRevokeTarget(null)}
                  className="border border-zinc-700 bg-zinc-900 p-1.5 text-zinc-300"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-4 p-5 text-xs">
                <p className="text-zinc-700">
                  Revoking <strong>{revokeTarget.targetTitleSnapshot}</strong> (
                  {revokeTarget.businessName}) immediately removes it from
                  sponsored slots, notifies the owner, and writes an Audit Log
                  entry.
                </p>
                <div>
                  <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                    Revocation Reason *
                  </label>
                  <textarea
                    rows={3}
                    required
                    minLength={5}
                    maxLength={500}
                    value={revokeReason}
                    onChange={(e) => setRevokeReason(e.target.value)}
                    placeholder="Explain policy violation or compliance issue..."
                    className="w-full border border-[#09090b] px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-zinc-200 bg-[#f5f6f2] px-5 py-3.5">
                <button
                  type="button"
                  disabled={revoking}
                  onClick={() => setRevokeTarget(null)}
                  className="border border-[#09090b] bg-white px-4 py-2 font-mono text-[10px] font-bold uppercase"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={revoking || revokeReason.trim().length < 5}
                  className="inline-flex items-center gap-1.5 border border-red-700 bg-red-600 px-4 py-2 font-mono text-[10px] font-extrabold uppercase text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {revoking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Confirm Revoke
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Manual Subscription Grant / Adjust Modal */}
      <AnimatePresence>
        {grantOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !granting && setGrantOpen(false)}
              className="fixed inset-0 bg-zinc-950/75"
            />
            <motion.form
              initial={{ opacity: 0, scale: 0.98, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 8 }}
              onSubmit={handleGrantSubmit}
              className="relative z-10 w-full max-w-md overflow-hidden border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#b3fc00]"
            >
              <div className="flex items-start justify-between gap-3 border-b-2 border-[#b3fc00] bg-[#09090b] px-5 py-4 text-white">
                <div>
                  <p className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#b3fc00]">
                    ADMIN OVERRIDE
                  </p>
                  <h2 className="mt-1 text-base font-extrabold">
                    Grant or Adjust Business Plan
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={granting}
                  onClick={() => setGrantOpen(false)}
                  className="border border-zinc-700 bg-zinc-900 p-1.5 text-zinc-300"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-4 p-5 text-xs">
                <div>
                  <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                    Select Business *
                  </label>
                  <AnimatedDropdown
                    options={businessOptions}
                    value={grantBusinessId}
                    onChange={setGrantBusinessId}
                    placeholder="Choose active business"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                    Target Plan *
                  </label>
                  <AnimatedDropdown
                    options={GRANT_PLAN_OPTIONS}
                    value={grantPlanCode}
                    onChange={setGrantPlanCode}
                  />
                </div>

                {grantPlanCode !== "starter" && (
                  <div>
                    <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                      Complimentary Duration (Days) *
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={730}
                      required
                      value={grantDurationDays}
                      onChange={(e) => setGrantDurationDays(e.target.value)}
                      className="w-full border border-zinc-300 px-3 py-2 font-mono text-sm"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                    Admin Note (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={grantNote}
                    onChange={(e) => setGrantNote(e.target.value)}
                    placeholder="e.g. Launch partner complimentary 60-day Pro trial"
                    className="w-full border border-zinc-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-zinc-200 bg-[#f5f6f2] px-5 py-3.5">
                <button
                  type="button"
                  disabled={granting}
                  onClick={() => setGrantOpen(false)}
                  className="border border-[#09090b] bg-white px-4 py-2 font-mono text-[10px] font-bold uppercase"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={granting || !grantBusinessId}
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-50"
                >
                  {granting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Apply Plan
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
