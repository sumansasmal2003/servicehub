"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Clock,
  CreditCard,
  Crown,
  Download,
  FileText,
  Loader2,
  Lock,
  MapPin,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Truck,
  Users,
} from "lucide-react";
import { CustomRazorpayModal } from "@/components/payments/CustomRazorpayModal";

type ActiveTab = "plans" | "branding" | "analytics";

interface PlanQuote {
  baseAmount: number;
  prorationCredit: number;
  taxableAmount: number;
  taxRate: number;
  taxAmount: number;
  grandTotal: number;
  isInterstate: boolean;
  isUpgrade: boolean;
}

interface PlanOption {
  id: string;
  code: "starter" | "pro" | "enterprise";
  name: string;
  tagline: string;
  description: string;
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
  featuresList: string[];
  quotes: {
    monthly: PlanQuote;
    annual: PlanQuote;
  };
}

interface SubHistoryItem {
  id: string;
  subscriptionNumber: string;
  planCode: string;
  planName: string;
  billingCycle: string;
  status: string;
  paymentStatus: string;
  baseAmount: number;
  prorationCredit: number;
  taxAmount: number;
  grandTotal: number;
  platformInvoiceNumber: string;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  paidAt: string | null;
  adminNote: string;
  createdAt: string;
}

interface SubscriptionPayload {
  businessName: string;
  businessState: string;
  sectorName: string;
  sectorDefaultRate: number;
  effectiveCommissionRate: number;
  manualOverrideLocked: boolean;
  currentTier: {
    planCode: "starter" | "pro" | "enterprise";
    planName: string;
    status: string;
    commissionRateCap: number | null;
    currentPeriodEnd: string | null;
    graceEndsAt: string | null;
    daysRemaining: number;
    entitlements: {
      priorityDispatchAnalytics: boolean;
      brandedPdf: boolean;
      boostDiscountPercent: number;
      partnerBadgeLabel: string;
    };
  };
  plans: PlanOption[];
  history: SubHistoryItem[];
}

interface BrandingState {
  unlocked: boolean;
  planCode: string;
  whiteLabelFooter: boolean;
  branding: {
    logoUrl: string;
    primaryColor: string;
    accentColor: string;
    invoiceTagline: string;
    signatoryName: string;
    signatoryTitle: string;
  };
}

interface DispatchAnalyticsPayload {
  locked: boolean;
  planCode: string;
  csvExportUnlocked?: boolean;
  windowDays: number;
  teaser?: {
    totalBookings: number;
    totalOrders: number;
    activeTechnicians: number;
  };
  sla?: {
    totalOffersSent: number;
    acceptedOffers: number;
    declinedOffers: number;
    timedOutOffers: number;
    pendingOffers: number;
    totalReassignments: number;
    acceptanceRate: number;
    timeoutRate: number;
    avgAcceptanceMins: number | null;
  };
  funnel?: {
    placed: number;
    confirmedOrOffered: number;
    assignedOrEnRoute: number;
    inProgress: number;
    completed: number;
    cancelled: number;
    completionRate: number;
    cancellationRate: number;
    avgJobDurationMins: number | null;
    avgBookingTicket: number;
    bookingRevenue: number;
    topCancellationReasons: Array<{ reason: string; count: number }>;
  };
  deliveryAndWarranty?: {
    totalOrders: number;
    deliveredOrders: number;
    orderRevenue: number;
    codOrders: number;
    prepaidOrders: number;
    avgDeliveryMins: number | null;
    totalWarrantyClaims: number;
    openWarrantyClaims: number;
    warrantyClaimRate: number;
    warrantySlaComplianceRate: number;
  };
  topPincodes?: Array<{
    pincode: string;
    bookings: number;
    orders: number;
    revenue: number;
  }>;
  topTimeSlots?: Array<{ slot: string; count: number }>;
  technicianLeaderboard?: Array<{
    technicianProfileId: string;
    name: string;
    availabilityStatus: string;
    isSlaSuspended: boolean;
    ratingAvg: number;
    totalJobsCompleted: number;
    completedInWindow: number;
    offersSent: number;
    acceptedOffers: number;
    timedOutOffers: number;
    consecutiveMissedOffers: number;
    acceptanceRate: number;
    avgResponseMins: number | null;
  }>;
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

export default function BusinessSubscriptionPage() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;

  const [tab, setTab] = useState<ActiveTab>("plans");
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">(
    "monthly"
  );
  const [analyticsDays, setAnalyticsDays] = useState<7 | 30 | 90>(30);

  const [subData, setSubData] = useState<SubscriptionPayload | null>(null);
  const [brandData, setBrandData] = useState<BrandingState | null>(null);
  const [analytics, setAnalytics] = useState<DispatchAnalyticsPayload | null>(
    null
  );

  const [loading, setLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [savingBrand, setSavingBrand] = useState(false);
  const [paySubId, setPaySubId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Branding form state
  const [logoUrl, setLogoUrl] = useState("");
  const [primaryColor, setPrimaryColor] = useState("#09090b");
  const [accentColor, setAccentColor] = useState("#b3fc00");
  const [invoiceTagline, setInvoiceTagline] = useState("");
  const [signatoryName, setSignatoryName] = useState("");
  const [signatoryTitle, setSignatoryTitle] = useState("");

  const loadCore = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    try {
      const [subRes, brRes] = await Promise.all([
        fetch(`/api/v1/business/${businessId}/subscription`, {
          cache: "no-store",
        }),
        fetch(`/api/v1/business/${businessId}/branding`, { cache: "no-store" }),
      ]);
      const [subJson, brJson] = await Promise.all([
        subRes.json(),
        brRes.json(),
      ]);

      if (!subRes.ok || !subJson.success) {
        setError(subJson.message || "Failed to load subscription details.");
        return;
      }
      setSubData(subJson.data);

      if (brRes.ok && brJson.success) {
        const b: BrandingState = brJson.data;
        setBrandData(b);
        setLogoUrl(b.branding.logoUrl);
        setPrimaryColor(b.branding.primaryColor);
        setAccentColor(b.branding.accentColor);
        setInvoiceTagline(b.branding.invoiceTagline);
        setSignatoryName(b.branding.signatoryName);
        setSignatoryTitle(b.branding.signatoryTitle);
      }
      setError("");
    } catch {
      setError("Network error while loading subscription workspace.");
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  const loadAnalytics = useCallback(async () => {
    if (!businessId) return;
    setAnalyticsLoading(true);
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/analytics/dispatch?days=${analyticsDays}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (res.ok && json.success) {
        setAnalytics(json.data);
      }
    } finally {
      setAnalyticsLoading(false);
    }
  }, [businessId, analyticsDays]);

  useEffect(() => {
    loadCore();
  }, [loadCore]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  async function handleSubscribe(planCode: "pro" | "enterprise") {
    setBusyPlan(planCode);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/business/${businessId}/subscription`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planCode, billingCycle }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not create subscription order.");
        return;
      }
      setNotice(json.data.message);
      setPaySubId(json.data.subscriptionId);
    } catch {
      setError("Network error while initiating checkout.");
    } finally {
      setBusyPlan(null);
    }
  }

  async function handleSaveBranding(e: FormEvent) {
    e.preventDefault();
    if (!brandData?.unlocked || savingBrand) return;
    setSavingBrand(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/business/${businessId}/branding`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          logoUrl: logoUrl.trim(),
          primaryColor,
          accentColor,
          invoiceTagline: invoiceTagline.trim(),
          signatoryName: signatoryName.trim(),
          signatoryTitle: signatoryTitle.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not save PDF branding.");
        return;
      }
      setNotice(json.data.message);
      await loadCore();
    } catch {
      setError("Network error while saving branding.");
    } finally {
      setSavingBrand(false);
    }
  }

  function exportAnalyticsCsv() {
    if (!analytics || analytics.locked) return;
    const rows: string[][] = [
      [
        "Technician",
        "Status",
        "Completed (Window)",
        "Offers Sent",
        "Accepted",
        "Timeouts",
        "Acceptance Rate %",
        "Avg Response Mins",
        "Rating",
      ],
      ...(analytics.technicianLeaderboard ?? []).map((t) => [
        t.name,
        t.isSlaSuspended ? "SLA_SUSPENDED" : t.availabilityStatus,
        String(t.completedInWindow),
        String(t.offersSent),
        String(t.acceptedOffers),
        String(t.timedOutOffers),
        String(t.acceptanceRate),
        t.avgResponseMins !== null ? String(t.avgResponseMins) : "",
        String(t.ratingAvg),
      ]),
    ];
    const csv = rows
      .map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dispatch-analytics-${analytics.windowDays}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
        Loading Pro Plan &amp; Analytics...
      </div>
    );
  }

  const currentTier = subData?.currentTier;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            PRO SELLER TIERS
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Pro Plan, Branded PDFs &amp; Dispatch Analytics
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Cap platform commissions, customize your invoice &amp; quotation
            PDFs, and monitor real-time technician dispatch SLA metrics.
          </p>
        </div>

        {subData && (
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="border border-[#09090b] bg-[#09090b] px-4 py-2 text-white">
              <p className="font-mono text-[9px] font-bold uppercase tracking-wider text-zinc-400">
                Active Plan
              </p>
              <p className="font-mono text-sm font-extrabold text-[#b3fc00]">
                {currentTier?.planName.toUpperCase()}
                {currentTier && currentTier.daysRemaining > 0
                  ? ` · ${currentTier.daysRemaining}d left`
                  : ""}
              </p>
            </div>
            <div className="border border-[#09090b] bg-white px-4 py-2">
              <p className="font-mono text-[9px] font-bold uppercase tracking-wider text-zinc-500">
                Effective Commission
              </p>
              <p className="font-mono text-sm font-extrabold text-zinc-950">
                {subData.effectiveCommissionRate}%{" "}
                <span className="text-[10px] font-normal text-zinc-500">
                  (Sector {subData.sectorDefaultRate}%)
                </span>
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Grace Period Warning */}
      {currentTier?.status === "grace_period" && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-red-600 bg-red-50 p-4 text-xs text-red-900">
          <div>
            <p className="font-mono text-[11px] font-extrabold uppercase text-red-700">
              Grace Period Active — Renew Before{" "}
              {fmtDate(currentTier.graceEndsAt)}
            </p>
            <p className="mt-0.5">
              Your {currentTier.planName} billing period ended. Renew now to
              avoid reverting to standard {subData?.sectorDefaultRate}%
              commission rates.
            </p>
          </div>
          {currentTier.planCode !== "starter" && (
            <button
              type="button"
              onClick={() =>
                handleSubscribe(currentTier.planCode as "pro" | "enterprise")
              }
              className="border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-xs font-extrabold uppercase text-[#09090b]"
            >
              Renew {currentTier.planName}
            </button>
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

      {/* Workspace Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-zinc-300 pb-3">
        {(
          [
            { id: "plans", label: "Plans & Billing", icon: Crown },
            {
              id: "branding",
              label: "PDF Branding Studio",
              icon: Palette,
              locked: !brandData?.unlocked,
            },
            {
              id: "analytics",
              label: "Priority Dispatch Analytics",
              icon: BarChart3,
              locked: Boolean(analytics?.locked),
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
              {"locked" in t && t.locked && (
                <Lock className="h-3 w-3 opacity-70" />
              )}
            </button>
          );
        })}
      </div>

      {/* ===================================================================
          TAB 1: PLANS & BILLING
         =================================================================== */}
      {tab === "plans" && subData && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-zinc-600">
              All paid subscriptions issue automatic B2B GST Tax Invoices (SAC
              998314). Upgrades calculate unused mid-cycle proration credit
              automatically.
            </p>
            <div className="inline-flex border border-[#09090b] bg-white p-0.5">
              {(["monthly", "annual"] as const).map((cycle) => (
                <button
                  key={cycle}
                  type="button"
                  onClick={() => setBillingCycle(cycle)}
                  className={`px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase ${
                    billingCycle === cycle
                      ? "bg-[#09090b] text-[#b3fc00]"
                      : "text-zinc-700 hover:bg-[#f5f6f2]"
                  }`}
                >
                  {cycle === "monthly" ? "Monthly" : "Annual (2 Mo Free)"}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            {subData.plans.map((plan) => {
              const isCurrent = currentTier?.planCode === plan.code;
              const quote = plan.quotes[billingCycle];
              const isPro = plan.code === "pro";
              const canPurchase =
                plan.code !== "starter" &&
                !(
                  currentTier?.planCode === "enterprise" &&
                  plan.code === "pro" &&
                  currentTier.status === "active"
                );

              return (
                <div
                  key={plan.id}
                  className={`flex flex-col justify-between bg-white p-6 ${
                    isPro
                      ? "border-2 border-[#09090b] shadow-[6px_6px_0px_#b3fc00]"
                      : "border border-[#09090b]"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-500">
                        {plan.code}
                      </span>
                      {isCurrent ? (
                        <span className="border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-[#b3fc00]">
                          Current Plan
                        </span>
                      ) : isPro ? (
                        <span className="border border-[#09090b] bg-[#b3fc00] px-2 py-0.5 font-mono text-[9px] font-black uppercase text-[#09090b]">
                          Most Popular
                        </span>
                      ) : null}
                    </div>

                    <h2 className="mt-2 text-xl font-extrabold text-zinc-950">
                      {plan.name}
                    </h2>
                    <p className="mt-1 text-xs text-zinc-600">{plan.tagline}</p>

                    <div className="mt-4 border-y border-zinc-200 py-4">
                      {plan.code === "starter" ? (
                        <p className="font-mono text-3xl font-black text-zinc-950">
                          ₹0
                          <span className="text-xs font-semibold text-zinc-500">
                            {" "}
                            / forever
                          </span>
                        </p>
                      ) : (
                        <>
                          <p className="font-mono text-3xl font-black text-zinc-950">
                            ₹{quote.baseAmount.toLocaleString("en-IN")}
                            <span className="text-xs font-semibold text-zinc-500">
                              {" "}
                              / {billingCycle === "annual" ? "year" : "month"}
                            </span>
                          </p>
                          <p className="mt-1 font-mono text-[10px] text-zinc-500">
                            + {quote.taxRate}% GST = ₹
                            {quote.grandTotal.toLocaleString("en-IN")} payable
                          </p>
                          {quote.prorationCredit > 0 && (
                            <p className="mt-1 inline-block border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#121900]">
                              Includes -₹
                              {quote.prorationCredit.toLocaleString("en-IN")}{" "}
                              upgrade credit
                            </p>
                          )}
                        </>
                      )}
                    </div>

                    <ul className="mt-4 space-y-2 text-xs text-zinc-700">
                      {plan.featuresList.map((feat, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#486500]" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6 pt-4">
                    {plan.code === "starter" ? (
                      <div className="border border-zinc-300 bg-[#f5f6f2] py-2.5 text-center font-mono text-[11px] font-bold uppercase text-zinc-600">
                        {isCurrent ? "Active Default Tier" : "Included Baseline"}
                      </div>
                    ) : canPurchase ? (
                      <button
                        type="button"
                        disabled={Boolean(busyPlan)}
                        onClick={() =>
                          handleSubscribe(plan.code as "pro" | "enterprise")
                        }
                        className="flex w-full items-center justify-center gap-2 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-50"
                      >
                        {busyPlan === plan.code ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CreditCard className="h-4 w-4" />
                        )}
                        {isCurrent
                          ? `Extend / Renew · ₹${quote.grandTotal.toLocaleString("en-IN")}`
                          : quote.isUpgrade
                          ? `Upgrade Now · ₹${quote.grandTotal.toLocaleString("en-IN")}`
                          : `Choose ${plan.name} · ₹${quote.grandTotal.toLocaleString("en-IN")}`}
                      </button>
                    ) : (
                      <div className="border border-zinc-300 bg-[#f5f6f2] py-2.5 text-center font-mono text-[11px] font-bold uppercase text-zinc-500">
                        Covered by Enterprise
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Billing History */}
          <div className="border border-[#09090b] bg-white">
            <div className="border-b border-[#09090b] bg-[#f5f6f2] px-5 py-3.5">
              <h3 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                Subscription Billing History ({subData.history.length})
              </h3>
            </div>
            {subData.history.length === 0 ? (
              <p className="p-8 text-center text-xs text-zinc-500">
                No paid subscription records yet.
              </p>
            ) : (
              <>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-200 bg-[#f5f6f2] font-mono text-[10px] uppercase text-zinc-600">
                      <tr>
                        <th className="px-4 py-3">Subscription #</th>
                        <th className="px-4 py-3">Plan / Cycle</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Period</th>
                        <th className="px-4 py-3 text-right">Amount</th>
                        <th className="px-4 py-3 text-right">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {subData.history.map((h) => (
                        <tr key={h.id}>
                          <td className="px-4 py-3 font-mono font-bold text-zinc-950">
                            {h.subscriptionNumber}
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-bold">{h.planName}</span>{" "}
                            <span className="font-mono text-[10px] uppercase text-zinc-500">
                              ({h.billingCycle})
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase">
                              {h.status.replace(/_/g, " ")}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-zinc-600">
                            {fmtDate(h.currentPeriodStart)} →{" "}
                            {fmtDate(h.currentPeriodEnd)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-extrabold">
                            {h.paymentStatus === "waived"
                              ? "ADMIN GRANT"
                              : `₹${h.grandTotal.toLocaleString("en-IN")}`}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {h.status === "pending_payment" ? (
                              <button
                                type="button"
                                onClick={() => setPaySubId(h.id)}
                                className="border border-[#09090b] bg-[#b3fc00] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-[#09090b]"
                              >
                                Pay Now
                              </button>
                            ) : h.paymentStatus === "paid" ? (
                              <a
                                href={`/api/v1/documents/growth-invoice/business_subscription/${h.id}/pdf`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-2.5 py-1 font-mono text-[10px] font-bold uppercase hover:bg-[#f7ffe6]"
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

                {/* Mobile History Cards */}
                <div className="divide-y divide-zinc-200 md:hidden">
                  {subData.history.map((h) => (
                    <div key={h.id} className="space-y-2 p-4 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-mono text-[11px] font-extrabold text-zinc-950">
                            {h.subscriptionNumber}
                          </p>
                          <p className="font-bold text-zinc-800">
                            {h.planName} ({h.billingCycle})
                          </p>
                        </div>
                        <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase">
                          {h.status.replace(/_/g, " ")}
                        </span>
                      </div>
                      <div className="flex items-center justify-between font-mono text-[11px] text-zinc-600">
                        <span>
                          {fmtDate(h.currentPeriodStart)} →{" "}
                          {fmtDate(h.currentPeriodEnd)}
                        </span>
                        <strong className="text-zinc-950">
                          {h.paymentStatus === "waived"
                            ? "ADMIN GRANT"
                            : `₹${h.grandTotal.toLocaleString("en-IN")}`}
                        </strong>
                      </div>
                      {h.status === "pending_payment" ? (
                        <button
                          type="button"
                          onClick={() => setPaySubId(h.id)}
                          className="border border-[#09090b] bg-[#b3fc00] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b]"
                        >
                          Pay Now
                        </button>
                      ) : h.paymentStatus === "paid" ? (
                        <a
                          href={`/api/v1/documents/growth-invoice/business_subscription/${h.id}/pdf`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[10px] font-bold uppercase"
                        >
                          <FileText className="h-3 w-3 text-[#486500]" />
                          GST PDF
                        </a>
                      ) : null}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================
          TAB 2: PDF BRANDING STUDIO
         =================================================================== */}
      {tab === "branding" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSaveBranding}
            className="space-y-4 border border-[#09090b] bg-white p-6 lg:col-span-7"
          >
            {!brandData?.unlocked && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-[#09090b] bg-[#09090b] p-4 text-xs text-white">
                <div className="flex items-center gap-2.5">
                  <Lock className="h-4 w-4 shrink-0 text-[#b3fc00]" />
                  <span>
                    Custom Branded PDF Quotations &amp; Invoices unlock on{" "}
                    <strong className="text-[#b3fc00]">Pro Seller</strong> &amp;{" "}
                    <strong className="text-[#b3fc00]">Enterprise</strong>.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setTab("plans")}
                  className="bg-[#b3fc00] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b]"
                >
                  Upgrade Now
                </button>
              </div>
            )}

            <div>
              <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                Brand Logo URL (Public HTTPS PNG or JPEG, max 1MB)
              </label>
              <input
                type="url"
                disabled={!brandData?.unlocked}
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://res.cloudinary.com/your-logo.png"
                className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm disabled:bg-zinc-100"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                  Primary Header Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    disabled={!brandData?.unlocked}
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="h-10 w-12 cursor-pointer border border-[#09090b] bg-white p-0.5 disabled:opacity-50"
                  />
                  <input
                    type="text"
                    disabled={!brandData?.unlocked}
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="flex-1 border border-zinc-300 px-3 py-2 font-mono text-xs uppercase disabled:bg-zinc-100"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                  Accent Highlight Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    disabled={!brandData?.unlocked}
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="h-10 w-12 cursor-pointer border border-[#09090b] bg-white p-0.5 disabled:opacity-50"
                  />
                  <input
                    type="text"
                    disabled={!brandData?.unlocked}
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="flex-1 border border-zinc-300 px-3 py-2 font-mono text-xs uppercase disabled:bg-zinc-100"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                Invoice Tagline (appears under your business name)
              </label>
              <input
                type="text"
                maxLength={120}
                disabled={!brandData?.unlocked}
                value={invoiceTagline}
                onChange={(e) => setInvoiceTagline(e.target.value)}
                placeholder="e.g. Authorized Daikin & Voltas Service Partner"
                className="w-full border border-zinc-300 px-3.5 py-2.5 text-sm disabled:bg-zinc-100"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                  Authorized Signatory Name
                </label>
                <input
                  type="text"
                  maxLength={80}
                  disabled={!brandData?.unlocked}
                  value={signatoryName}
                  onChange={(e) => setSignatoryName(e.target.value)}
                  placeholder="e.g. Rajesh Verma"
                  className="w-full border border-zinc-300 px-3.5 py-2.5 text-sm disabled:bg-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                  Signatory Title
                </label>
                <input
                  type="text"
                  maxLength={80}
                  disabled={!brandData?.unlocked}
                  value={signatoryTitle}
                  onChange={(e) => setSignatoryTitle(e.target.value)}
                  placeholder="e.g. Managing Director"
                  className="w-full border border-zinc-300 px-3.5 py-2.5 text-sm disabled:bg-zinc-100"
                />
              </div>
            </div>

            <div className="flex justify-end border-t border-zinc-200 pt-4">
              <button
                type="submit"
                disabled={!brandData?.unlocked || savingBrand}
                className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-5 py-2.5 font-mono text-xs font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-45"
              >
                {savingBrand && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save PDF Branding
              </button>
            </div>
          </form>

          {/* Live PDF Preview */}
          <div className="space-y-3 border border-[#09090b] bg-[#f5f6f2] p-5 lg:col-span-5">
            <p className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-600">
              Live Branded Invoice Preview
            </p>
            <div className="overflow-hidden border-2 border-[#09090b] bg-white shadow-[5px_5px_0px_#09090b]">
              <div
                style={{ backgroundColor: primaryColor }}
                className="p-4 text-white"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {logoUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={logoUrl}
                        alt="Logo preview"
                        className="h-11 w-11 bg-white object-contain p-1"
                      />
                    )}
                    <div>
                      <p className="text-sm font-extrabold">
                        {subData?.businessName || "Your Business Name"}
                      </p>
                      {invoiceTagline && (
                        <p
                          style={{ color: accentColor }}
                          className="text-[10px] font-bold"
                        >
                          {invoiceTagline}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <p
                      style={{ color: accentColor }}
                      className="font-mono text-xs font-black"
                    >
                      INVOICE
                    </p>
                    <p className="font-mono text-[9px] opacity-80">
                      INV-2027-1042
                    </p>
                  </div>
                </div>
              </div>
              <div style={{ backgroundColor: accentColor }} className="h-1" />
              <div className="space-y-3 p-4 text-[11px]">
                <div className="flex justify-between border-b border-zinc-200 pb-2 text-zinc-600">
                  <span>Split AC Deep Foam Service</span>
                  <strong className="font-mono text-zinc-950">₹1,178.82</strong>
                </div>
                {(signatoryName || signatoryTitle) && (
                  <div className="pt-4 text-right">
                    <p className="text-[9px] uppercase text-zinc-400">
                      For {subData?.businessName || "Business"}
                    </p>
                    <div className="ml-auto mt-5 w-28 border-t border-zinc-800 pt-1">
                      <p className="text-[10px] font-bold text-zinc-950">
                        {signatoryName}
                      </p>
                      <p className="text-[9px] text-zinc-500">
                        {signatoryTitle}
                      </p>
                    </div>
                  </div>
                )}
              </div>
              <div className="border-t border-zinc-200 bg-[#f5f6f2] px-4 py-2 font-mono text-[9px] text-zinc-500">
                {brandData?.whiteLabelFooter
                  ? `Official Document · ${subData?.businessName}`
                  : `${subData?.businessName} (${
                      currentTier?.entitlements.partnerBadgeLabel ||
                      "PRO PARTNER"
                    }) · Powered by ServiceHub`}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          TAB 3: PRIORITY DISPATCH ANALYTICS
         =================================================================== */}
      {tab === "analytics" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex border border-[#09090b] bg-white p-0.5">
              {([7, 30, 90] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setAnalyticsDays(d)}
                  className={`px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase ${
                    analyticsDays === d
                      ? "bg-[#09090b] text-[#b3fc00]"
                      : "text-zinc-700 hover:bg-[#f5f6f2]"
                  }`}
                >
                  Last {d} Days
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {analytics && !analytics.locked && analytics.csvExportUnlocked && (
                <button
                  type="button"
                  onClick={exportAnalyticsCsv}
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
              )}
              <button
                type="button"
                disabled={analyticsLoading}
                onClick={loadAnalytics}
                className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2 font-mono text-[11px] font-bold uppercase hover:bg-[#f7ffe6]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${
                    analyticsLoading ? "animate-spin" : ""
                  }`}
                />
                Refresh
              </button>
            </div>
          </div>

          {analyticsLoading && !analytics ? (
            <div className="flex items-center justify-center py-20 font-mono text-xs uppercase text-zinc-600">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Computing SLA &amp; dispatch analytics...
            </div>
          ) : analytics?.locked ? (
            <div className="border-2 border-[#09090b] bg-white p-8 text-center shadow-[6px_6px_0px_#b3fc00]">
              <div className="mx-auto flex h-12 w-12 items-center justify-center border-2 border-[#09090b] bg-[#09090b] text-[#b3fc00]">
                <Lock className="h-5 w-5" />
              </div>
              <h2 className="mt-4 text-xl font-extrabold text-zinc-950">
                Unlock Priority Dispatch &amp; Technician SLA Analytics
              </h2>
              <p className="mx-auto mt-1.5 max-w-lg text-xs text-zinc-600">
                You recorded{" "}
                <strong>{analytics.teaser?.totalBookings ?? 0} bookings</strong>{" "}
                and{" "}
                <strong>{analytics.teaser?.totalOrders ?? 0} orders</strong>{" "}
                across{" "}
                <strong>
                  {analytics.teaser?.activeTechnicians ?? 0} active technicians
                </strong>{" "}
                in the last {analytics.windowDays} days. Upgrade to Pro Seller
                to inspect acceptance speeds, offer timeouts, top pincodes, and
                warranty SLA compliance.
              </p>

              <div className="mx-auto mt-5 grid max-w-xl gap-3 sm:grid-cols-3">
                <div className="border border-zinc-300 bg-[#f5f6f2] p-3">
                  <p className="font-mono text-[10px] font-bold uppercase text-zinc-500">
                    Bookings ({analytics.windowDays}d)
                  </p>
                  <p className="mt-1 font-mono text-xl font-black text-zinc-950">
                    {analytics.teaser?.totalBookings ?? 0}
                  </p>
                </div>
                <div className="border border-zinc-300 bg-[#f5f6f2] p-3">
                  <p className="font-mono text-[10px] font-bold uppercase text-zinc-500">
                    Orders ({analytics.windowDays}d)
                  </p>
                  <p className="mt-1 font-mono text-xl font-black text-zinc-950">
                    {analytics.teaser?.totalOrders ?? 0}
                  </p>
                </div>
                <div className="border border-zinc-300 bg-[#f5f6f2] p-3">
                  <p className="font-mono text-[10px] font-bold uppercase text-zinc-500">
                    Active Techs
                  </p>
                  <p className="mt-1 font-mono text-xl font-black text-zinc-950">
                    {analytics.teaser?.activeTechnicians ?? 0}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setTab("plans")}
                className="mt-6 inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-5 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300]"
              >
                <Sparkles className="h-4 w-4" />
                Upgrade to Pro Seller
              </button>
            </div>
          ) : analytics && !analytics.locked ? (
            <div className="space-y-6">
              {/* Top SLA & Dispatch KPIs */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="border border-[#09090b] bg-[#09090b] p-5 text-white">
                  <div className="flex items-center justify-between">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      Offer Acceptance
                    </p>
                    <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
                      <Clock className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-3 font-mono text-3xl font-extrabold text-[#b3fc00]">
                    {analytics.sla?.acceptanceRate ?? 0}%
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-zinc-400">
                    Avg accept:{" "}
                    {analytics.sla?.avgAcceptanceMins !== null &&
                    analytics.sla?.avgAcceptanceMins !== undefined
                      ? `${analytics.sla.avgAcceptanceMins} min`
                      : "—"}{" "}
                    · {analytics.sla?.timedOutOffers ?? 0} timeouts
                  </p>
                </div>

                <div className="border border-[#09090b] bg-white p-5">
                  <div className="flex items-center justify-between">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                      Job Completion
                    </p>
                    <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f7ffe6] text-[#364c00]">
                      <CheckCircle2 className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
                    {analytics.funnel?.completionRate ?? 0}%
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-zinc-600">
                    {analytics.funnel?.completed ?? 0} /{" "}
                    {analytics.funnel?.placed ?? 0} jobs · Avg ticket ₹
                    {(analytics.funnel?.avgBookingTicket ?? 0).toLocaleString(
                      "en-IN"
                    )}
                  </p>
                </div>

                <div className="border border-[#09090b] bg-white p-5">
                  <div className="flex items-center justify-between">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                      Delivery Speed
                    </p>
                    <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
                      <Truck className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
                    {analytics.deliveryAndWarranty?.avgDeliveryMins !== null &&
                    analytics.deliveryAndWarranty?.avgDeliveryMins !== undefined
                      ? `${analytics.deliveryAndWarranty.avgDeliveryMins}m`
                      : "—"}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-zinc-600">
                    {analytics.deliveryAndWarranty?.deliveredOrders ?? 0}{" "}
                    delivered · {analytics.deliveryAndWarranty?.prepaidOrders ?? 0}{" "}
                    prepaid / {analytics.deliveryAndWarranty?.codOrders ?? 0} COD
                  </p>
                </div>

                <div className="border border-[#09090b] bg-white p-5">
                  <div className="flex items-center justify-between">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                      Warranty 4h SLA
                    </p>
                    <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f7ffe6] text-[#364c00]">
                      <ShieldCheck className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
                    {analytics.deliveryAndWarranty?.warrantySlaComplianceRate ??
                      100}
                    %
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-zinc-600">
                    {analytics.deliveryAndWarranty?.totalWarrantyClaims ?? 0}{" "}
                    claims ({analytics.deliveryAndWarranty?.warrantyClaimRate ?? 0}
                    % rate)
                  </p>
                </div>
              </div>

              {/* Funnel + Pincode Demand */}
              <div className="grid gap-5 lg:grid-cols-12">
                {/* Booking-to-Completion Funnel */}
                <div className="space-y-4 border border-[#09090b] bg-white p-5 lg:col-span-6">
                  <h3 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                    Booking-to-Completion Funnel ({analytics.windowDays}d)
                  </h3>
                  <div className="space-y-3">
                    {[
                      { label: "Placed", count: analytics.funnel?.placed ?? 0 },
                      {
                        label: "Confirmed / Offered",
                        count: analytics.funnel?.confirmedOrOffered ?? 0,
                      },
                      {
                        label: "Assigned / En Route",
                        count: analytics.funnel?.assignedOrEnRoute ?? 0,
                      },
                      {
                        label: "Started (In Progress)",
                        count: analytics.funnel?.inProgress ?? 0,
                      },
                      {
                        label: "Completed (OTP Verified)",
                        count: analytics.funnel?.completed ?? 0,
                      },
                    ].map((stage, idx) => {
                      const base = Math.max(1, analytics.funnel?.placed ?? 1);
                      const pct = Math.min(
                        100,
                        Math.round((stage.count / base) * 100)
                      );
                      return (
                        <div key={stage.label} className="space-y-1">
                          <div className="flex justify-between font-mono text-[11px]">
                            <span className="font-bold text-zinc-800">
                              {stage.label}
                            </span>
                            <span className="font-extrabold text-zinc-950">
                              {stage.count} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2.5 border border-[#09090b] bg-[#f5f6f2]">
                            <div
                              style={{ width: `${pct}%` }}
                              className={`h-full ${
                                idx === 4 ? "bg-[#b3fc00]" : "bg-[#09090b]"
                              }`}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {(analytics.funnel?.topCancellationReasons?.length ?? 0) >
                    0 && (
                    <div className="border-t border-zinc-200 pt-3">
                      <p className="font-mono text-[10px] font-bold uppercase text-red-700">
                        Top Cancellation Reasons ({analytics.funnel?.cancelled}{" "}
                        cancelled)
                      </p>
                      <ul className="mt-1.5 space-y-1 text-xs text-zinc-700">
                        {analytics.funnel!.topCancellationReasons.map(
                          (cr, i) => (
                            <li
                              key={i}
                              className="flex items-center justify-between gap-2"
                            >
                              <span className="truncate">{cr.reason}</span>
                              <span className="shrink-0 font-mono font-bold text-red-700">
                                {cr.count}
                              </span>
                            </li>
                          )
                        )}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Top Pincodes & Time Slots */}
                <div className="space-y-4 border border-[#09090b] bg-white p-5 lg:col-span-6">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-[#486500]" />
                    <h3 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                      Top Pincodes &amp; Peak Time Slots
                    </h3>
                  </div>

                  {(analytics.topPincodes?.length ?? 0) === 0 ? (
                    <p className="py-6 text-center text-xs text-zinc-500">
                      No pincode demand recorded in this window yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-zinc-200 border border-zinc-200">
                      {analytics.topPincodes!.slice(0, 6).map((p) => (
                        <div
                          key={p.pincode}
                          className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-mono font-extrabold text-zinc-950">
                              {p.pincode}
                            </span>
                            <span className="ml-2 text-[11px] text-zinc-500">
                              {p.bookings} bookings · {p.orders} orders
                            </span>
                          </div>
                          <span className="font-mono font-extrabold text-[#364c00]">
                            ₹{p.revenue.toLocaleString("en-IN")}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {(analytics.topTimeSlots?.length ?? 0) > 0 && (
                    <div className="border-t border-zinc-200 pt-3">
                      <p className="mb-2 font-mono text-[10px] font-bold uppercase text-zinc-500">
                        Peak Booking Time Slots
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {analytics.topTimeSlots!.map((s) => (
                          <span
                            key={s.slot}
                            className="border border-[#09090b] bg-[#f7ffe6] px-2.5 py-1 font-mono text-[10px] font-extrabold text-[#121900]"
                          >
                            {s.slot} · {s.count}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Technician SLA Leaderboard */}
              <div className="border border-[#09090b] bg-white">
                <div className="flex items-center justify-between border-b border-[#09090b] bg-[#f5f6f2] px-5 py-3.5">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-[#486500]" />
                    <h3 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                      Technician SLA Leaderboard ({analytics.windowDays}d)
                    </h3>
                  </div>
                  <span className="font-mono text-[10px] font-bold uppercase text-zinc-500">
                    Reassignments: {analytics.sla?.totalReassignments ?? 0}
                  </span>
                </div>

                {(analytics.technicianLeaderboard?.length ?? 0) === 0 ? (
                  <p className="p-8 text-center text-xs text-zinc-500">
                    No technician activity recorded in this period.
                  </p>
                ) : (
                  <>
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-zinc-200 bg-[#f5f6f2] font-mono text-[10px] uppercase text-zinc-600">
                          <tr>
                            <th className="px-4 py-3">Technician</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3 text-right">Completed</th>
                            <th className="px-4 py-3 text-right">
                              Accept Rate
                            </th>
                            <th className="px-4 py-3 text-right">
                              Avg Response
                            </th>
                            <th className="px-4 py-3 text-right">
                              Timeouts / Strikes
                            </th>
                            <th className="px-4 py-3 text-right">Rating</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-200">
                          {analytics.technicianLeaderboard!.map((t) => (
                            <tr key={t.technicianProfileId}>
                              <td className="px-4 py-3 font-extrabold text-zinc-950">
                                {t.name}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                                    t.isSlaSuspended
                                      ? "border-red-600 bg-red-50 text-red-700"
                                      : t.availabilityStatus === "available"
                                      ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                                      : "border-zinc-300 bg-[#f5f6f2] text-zinc-700"
                                  }`}
                                >
                                  {t.isSlaSuspended
                                    ? "SLA Suspended"
                                    : t.availabilityStatus}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-extrabold">
                                {t.completedInWindow}
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-bold text-[#364c00]">
                                {t.acceptanceRate}% ({t.acceptedOffers}/
                                {t.offersSent})
                              </td>
                              <td className="px-4 py-3 text-right font-mono">
                                {t.avgResponseMins !== null
                                  ? `${t.avgResponseMins} min`
                                  : "—"}
                              </td>
                              <td className="px-4 py-3 text-right font-mono">
                                <span
                                  className={
                                    t.timedOutOffers > 0
                                      ? "font-bold text-red-700"
                                      : "text-zinc-600"
                                  }
                                >
                                  {t.timedOutOffers} /{" "}
                                  {t.consecutiveMissedOffers}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-extrabold">
                                {t.ratingAvg > 0 ? `${t.ratingAvg}★` : "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Technician Cards */}
                    <div className="divide-y divide-zinc-200 md:hidden">
                      {analytics.technicianLeaderboard!.map((t) => (
                        <div
                          key={t.technicianProfileId}
                          className="space-y-2 p-4 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-extrabold text-zinc-950">
                              {t.name}
                            </p>
                            <span
                              className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                                t.isSlaSuspended
                                  ? "border-red-600 bg-red-50 text-red-700"
                                  : t.availabilityStatus === "available"
                                  ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                                  : "border-zinc-300 bg-[#f5f6f2] text-zinc-700"
                              }`}
                            >
                              {t.isSlaSuspended
                                ? "SLA Suspended"
                                : t.availabilityStatus}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 border border-zinc-200 bg-[#f5f6f2] p-2 font-mono text-[10px]">
                            <div>
                              <span className="block text-zinc-500">DONE</span>
                              <strong>{t.completedInWindow}</strong>
                            </div>
                            <div>
                              <span className="block text-zinc-500">
                                ACCEPT
                              </span>
                              <strong>{t.acceptanceRate}%</strong>
                            </div>
                            <div>
                              <span className="block text-zinc-500">
                                RESPONSE
                              </span>
                              <strong>
                                {t.avgResponseMins !== null
                                  ? `${t.avgResponseMins}m`
                                  : "—"}
                              </strong>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* Razorpay Checkout Modal for Subscriptions */}
      <CustomRazorpayModal
        open={Boolean(paySubId)}
        targetType="business_subscription"
        targetId={paySubId || undefined}
        onClose={() => setPaySubId(null)}
        onSuccess={(info) => {
          setPaySubId(null);
          setNotice(info.message);
          setError("");
          loadCore();
          loadAnalytics();
        }}
        onError={(msg) => setError(msg)}
      />
    </div>
  );
}
