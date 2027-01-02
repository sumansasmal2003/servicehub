"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Crown,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Mail,
  RefreshCw,
  Rocket,
  Search,
  Send,
  TrendingUp,
} from "lucide-react";

interface AdminCommissionStatement {
  month: string;
  periodLabel: string;
  totals: {
    transactionsCount: number;
    ordersCount: number;
    bookingsCount: number;
    amcCount: number;
    grossGmv: number;
    taxCollected: number;
    promoDiscount: number;
    platformCommission: number;
    gstOnCommission: number;
    totalPlatformRevenueWithGst: number;
    ecomTcsAmount: number;
    technicianPayout: number;
    businessNetSettlement: number;
  };
  byBusiness: Array<{
    businessId: string;
    businessName: string;
    businessGstin: string;
    city: string;
    state: string;
    ordersCount: number;
    bookingsCount: number;
    amcCount: number;
    grossGmv: number;
    taxCollected: number;
    promoDiscount: number;
    platformCommission: number;
    gstOnCommission: number;
    ecomTcsAmount: number;
    technicianPayout: number;
    businessNetSettlement: number;
  }>;
}

interface DispatchStatusInfo {
  status: "sent" | "failed";
  invoiceNumber: string;
  recipientEmail: string;
  sentAt: string | null;
  errorMessage: string;
  triggeredBy: "cron" | "admin";
}

interface GrowthTaxItem {
  id: string;
  kind: "sponsored_campaign" | "business_subscription";
  invoiceNumber: string;
  referenceNumber: string;
  sacCode: string;
  businessId: string;
  businessName: string;
  businessGstin: string;
  placeOfSupply: string;
  description: string;
  paidAt: string;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  taxAmount: number;
  grandTotal: number;
}

interface MonthlyGrowthTax {
  adsCount: number;
  adsTaxable: number;
  adsCgst: number;
  adsSgst: number;
  adsIgst: number;
  adsTax: number;
  adsGross: number;
  subsCount: number;
  subsTaxable: number;
  subsCgst: number;
  subsSgst: number;
  subsIgst: number;
  subsTax: number;
  subsGross: number;
  totalGrowthTaxable: number;
  totalGrowthCgst: number;
  totalGrowthSgst: number;
  totalGrowthIgst: number;
  totalGrowthGst: number;
  totalGrowthGross: number;
  combinedPlatformTaxable: number;
  combinedOutputGst: number;
  items: GrowthTaxItem[];
}

function currentMonthYyyyMm(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function formatInr(amount: number): string {
  return `₹${Number(amount || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  })}`;
}

export default function AdminTaxReportsPage() {
  const [month, setMonth] = useState(currentMonthYyyyMm);
  const [search, setSearch] = useState("");
  const [statement, setStatement] = useState<AdminCommissionStatement | null>(
    null
  );
  const [growthTax, setGrowthTax] = useState<MonthlyGrowthTax | null>(null);
  const [dispatchesByBusiness, setDispatchesByBusiness] = useState<
    Record<string, DispatchStatusInfo>
  >({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [dispatching, setDispatching] = useState(false);
  const [dispatchingBizId, setDispatchingBizId] = useState<string | null>(null);
  const [dispatchNotice, setDispatchNotice] = useState("");

  const loadStatement = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `/api/v1/admin/tax/exports?month=${encodeURIComponent(month)}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load platform tax statement.");
        return;
      }
      setStatement(json.data.statement);
      setGrowthTax(json.data.growthTax || null);
      setDispatchesByBusiness(json.data.dispatchesByBusiness || {});
    } catch {
      setError("Network error while loading platform tax statement.");
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    setDispatchNotice("");
    loadStatement();
  }, [loadStatement]);

  const filteredBusinesses = useMemo(() => {
    if (!statement) return [];
    const q = search.trim().toLowerCase();
    if (!q) return statement.byBusiness;
    return statement.byBusiness.filter(
      (b) =>
        b.businessName.toLowerCase().includes(q) ||
        b.businessGstin.toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q) ||
        b.state.toLowerCase().includes(q)
    );
  }, [statement, search]);

  const billableBusinesses = useMemo(
    () =>
      (statement?.byBusiness || []).filter((b) => b.platformCommission > 0),
    [statement]
  );

  const pendingDispatchCount = useMemo(
    () =>
      billableBusinesses.filter(
        (b) => dispatchesByBusiness[b.businessId]?.status !== "sent"
      ).length,
    [billableBusinesses, dispatchesByBusiness]
  );

  const baseUrl = `/api/v1/admin/tax/exports?month=${encodeURIComponent(month)}`;

  async function handleEmailAllCommissionInvoices() {
    if (dispatching || dispatchingBizId || billableBusinesses.length === 0) {
      return;
    }
    setDispatching(true);
    setError("");
    setDispatchNotice("");
    try {
      const res = await fetch(
        `/api/v1/cron/monthly-commission-invoices?month=${encodeURIComponent(
          month
        )}`,
        { method: "POST" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to email commission invoices.");
        return;
      }
      const d = json.data;
      setDispatchNotice(
        `${d.periodLabel}: ${d.sent} emailed, ${d.skippedAlreadySent} already sent, ${d.failed} failed.`
      );
      await loadStatement();
    } catch {
      setError("Network error while emailing commission invoices.");
    } finally {
      setDispatching(false);
    }
  }

  async function handleEmailSingleBusiness(
    businessId: string,
    businessName: string,
    isResend: boolean
  ) {
    if (dispatching || dispatchingBizId) return;
    setDispatchingBizId(businessId);
    setError("");
    setDispatchNotice("");
    try {
      const url = `/api/v1/cron/monthly-commission-invoices?month=${encodeURIComponent(
        month
      )}&businessId=${encodeURIComponent(businessId)}${
        isResend ? "&force=true" : ""
      }`;
      const res = await fetch(url, { method: "POST" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(
          json.message || `Failed to email invoice to ${businessName}.`
        );
        return;
      }
      const rowResult = json.data?.results?.[0];
      if (rowResult?.status === "sent") {
        setDispatchNotice(
          `Emailed ${rowResult.invoiceNumber} to ${businessName} (${rowResult.email}).`
        );
      } else if (rowResult?.status === "failed") {
        setError(
          `Email to ${businessName} failed: ${rowResult.error || "SMTP error"}`
        );
      } else if (rowResult?.status === "skipped_no_email") {
        setError(`${businessName} has no contact email configured.`);
      } else if (rowResult?.status === "skipped_inactive") {
        setError(`${businessName} is not active or KYC-approved.`);
      } else {
        setDispatchNotice(`Dispatch processed for ${businessName}.`);
      }
      await loadStatement();
    } catch {
      setError(`Network error while emailing ${businessName}.`);
    } finally {
      setDispatchingBizId(null);
    }
  }

  function renderDispatchBadge(businessId: string, commission: number) {
    if (commission <= 0) {
      return (
        <span className="inline-block border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-zinc-400">
          NO FEE
        </span>
      );
    }

    const info = dispatchesByBusiness[businessId];
    if (info?.status === "sent") {
      const dateTip = info.sentAt
        ? `Sent to ${info.recipientEmail} on ${new Date(
            info.sentAt
          ).toLocaleString("en-IN")}`
        : `Sent to ${info.recipientEmail}`;
      return (
        <span
          title={dateTip}
          className="inline-flex items-center gap-1 border border-[#09090b] bg-[#b3fc00] px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-[#09090b]"
        >
          <CheckCircle2 className="h-2.5 w-2.5" />
          SENT
        </span>
      );
    }

    if (info?.status === "failed") {
      return (
        <span
          title={info.errorMessage || "Previous dispatch failed"}
          className="inline-flex items-center gap-1 border border-red-600 bg-red-50 px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-red-700"
        >
          <AlertCircle className="h-2.5 w-2.5" />
          FAILED
        </span>
      );
    }

    return (
      <span className="inline-block border border-amber-500 bg-amber-50 px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-amber-800">
        PENDING
      </span>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            PLATFORM TAX &amp; COMMISSION FINANCE
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Monthly Commission, Ads/SaaS GST &amp; TCS Reports
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Reconcile platform commission revenue (SAC 998599), Sponsored Ads
            (SAC 998365), Pro Seller Subscriptions (SAC 998314), Sec 52 TCS, and
            dispatch seller-wise GSTR-1 &amp; ITC invoices.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            aria-label="Select reporting month"
            className="h-10 border border-[#09090b] bg-white px-3 font-mono text-xs font-extrabold text-zinc-950 focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />

          <button
            type="button"
            disabled={loading}
            onClick={loadStatement}
            className="inline-flex h-10 items-center gap-1.5 border border-[#09090b] bg-white px-3.5 font-mono text-xs font-bold uppercase text-zinc-950 transition-colors hover:bg-[#f7ffe6] disabled:opacity-55"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        </div>
      </div>

      {/* Export & Dispatch Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#09090b] bg-[#f7ffe6] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="border border-[#09090b] bg-[#09090b] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#b3fc00]">
            {statement?.periodLabel || month}
          </span>
          <span className="font-mono text-[11px] font-bold text-[#121900]">
            SAC 998599 / 998365 / 998314 · 18% GST · Sec 52 TCS 0.5%
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={
              loading ||
              dispatching ||
              Boolean(dispatchingBizId) ||
              billableBusinesses.length === 0
            }
            onClick={handleEmailAllCommissionInvoices}
            title="Email monthly Commission Tax Invoice PDFs to all unsent active businesses for this month"
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-4 py-2 font-mono text-[11px] font-extrabold uppercase text-[#b3fc00] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-zinc-900 hover:shadow-[3px_3px_0px_#b3fc00] disabled:pointer-events-none disabled:opacity-50"
          >
            {dispatching ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            {dispatching
              ? "Emailing Invoices..."
              : pendingDispatchCount > 0
              ? `Email ITC Invoices (${pendingDispatchCount})`
              : "Email ITC Invoices"}
          </button>

          <a
            href={`${baseUrl}&format=xlsx`}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Full Commission (.xlsx)
          </a>
          <a
            href={`${baseUrl}&format=csv&mode=growth`}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-zinc-950 transition-colors hover:bg-[#b3fc00]"
          >
            <Download className="h-3.5 w-3.5" />
            Ads &amp; SaaS GST CSV
          </a>
          <a
            href={`${baseUrl}&format=csv&mode=businesses`}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2 font-mono text-[11px] font-bold uppercase text-zinc-950 transition-colors hover:bg-zinc-100"
          >
            <Download className="h-3.5 w-3.5" />
            Business CSV
          </a>
          <a
            href={`${baseUrl}&format=csv&mode=transactions`}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2 font-mono text-[11px] font-bold uppercase text-zinc-950 transition-colors hover:bg-zinc-100"
          >
            <Download className="h-3.5 w-3.5" />
            Transactions CSV
          </a>
        </div>
      </div>

      {dispatchNotice && (
        <div className="flex items-start gap-2.5 border border-[#09090b] bg-[#f7ffe6] p-3.5 text-xs font-semibold text-[#121900]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#486500]" />
          <span>{dispatchNotice}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 border border-red-600 bg-red-50 p-3.5 text-xs font-semibold text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading || !statement ? (
        <div className="flex items-center justify-center border border-[#09090b] bg-white py-24 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Aggregating platform tax ledger...
        </div>
      ) : (
        <>
          {/* KPI Strip */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Combined Output GST
              </p>
              <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-[#b3fc00]">
                {formatInr(
                  growthTax?.combinedOutputGst ??
                    statement.totals.gstOnCommission
                )}
              </p>
              <p className="mt-1.5 font-mono text-[10px] text-zinc-400">
                Taxable Base:{" "}
                {formatInr(
                  growthTax?.combinedPlatformTaxable ??
                    statement.totals.platformCommission
                )}
              </p>
            </div>

            <div className="border border-[#09090b] bg-white p-5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Platform Commission
              </p>
              <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-zinc-950">
                {formatInr(statement.totals.platformCommission)}
              </p>
              <p className="mt-1.5 font-mono text-[10px] text-zinc-600">
                +{formatInr(statement.totals.gstOnCommission)} GST · GMV{" "}
                {formatInr(statement.totals.grossGmv)}
              </p>
            </div>

            <div className="border border-[#09090b] bg-white p-5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Sec 52 E-Com TCS (0.5%)
              </p>
              <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-[#364c00]">
                {formatInr(statement.totals.ecomTcsAmount)}
              </p>
              <p className="mt-1.5 text-xs text-zinc-600">
                GSTR-8 monthly filing reference
              </p>
            </div>

            <div className="border border-[#09090b] bg-white p-5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Net Business Payouts
              </p>
              <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-zinc-950">
                {formatInr(statement.totals.businessNetSettlement)}
              </p>
              <p className="mt-1.5 text-xs text-zinc-600">
                {statement.totals.transactionsCount} txns · Promos:{" "}
                {formatInr(statement.totals.promoDiscount)}
              </p>
            </div>
          </div>

          {/* Monthly B2B Growth GST Breakdown (Sponsored Ads + Pro Subscriptions) */}
          {growthTax && (
            <div className="border border-[#09090b] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#b3fc00] bg-[#09090b] px-5 py-3.5 text-white">
                <h2 className="flex items-center gap-2 font-mono text-xs font-extrabold uppercase tracking-wider">
                  <TrendingUp className="h-4 w-4 text-[#b3fc00]" />
                  B2B Sponsored Ads &amp; Pro Subscription GST (
                  {statement.periodLabel})
                </h2>
                <span className="font-mono text-[10px] text-zinc-400">
                  {growthTax.items.length} B2B invoice
                  {growthTax.items.length === 1 ? "" : "s"} · CGST{" "}
                  {formatInr(growthTax.totalGrowthCgst)} · SGST{" "}
                  {formatInr(growthTax.totalGrowthSgst)} · IGST{" "}
                  {formatInr(growthTax.totalGrowthIgst)}
                </span>
              </div>

              <div className="grid divide-y divide-zinc-200 border-b border-zinc-200 md:grid-cols-3 md:divide-x md:divide-y-0">
                <div className="p-4">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-zinc-500">
                      <Rocket className="h-3.5 w-3.5 text-[#486500]" />
                      Sponsored Ads (SAC 998365)
                    </span>
                    <span className="font-mono text-[10px] font-bold text-zinc-500">
                      {growthTax.adsCount} inv
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-lg font-extrabold tabular-nums text-zinc-950">
                    {formatInr(growthTax.adsTaxable)}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-zinc-600">
                    GST: {formatInr(growthTax.adsTax)} · Gross:{" "}
                    {formatInr(growthTax.adsGross)}
                  </p>
                </div>

                <div className="p-4">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-zinc-500">
                      <Crown className="h-3.5 w-3.5 text-[#486500]" />
                      Pro Subscriptions (SAC 998314)
                    </span>
                    <span className="font-mono text-[10px] font-bold text-zinc-500">
                      {growthTax.subsCount} inv
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-lg font-extrabold tabular-nums text-zinc-950">
                    {formatInr(growthTax.subsTaxable)}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-zinc-600">
                    GST: {formatInr(growthTax.subsTax)} · Gross:{" "}
                    {formatInr(growthTax.subsGross)}
                  </p>
                </div>

                <div className="bg-[#f7ffe6] p-4">
                  <span className="font-mono text-[10px] font-extrabold uppercase text-[#121900]">
                    Total B2B Growth Output GST
                  </span>
                  <p className="mt-2 font-mono text-lg font-extrabold tabular-nums text-[#364c00]">
                    {formatInr(growthTax.totalGrowthGst)}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-zinc-700">
                    Taxable: {formatInr(growthTax.totalGrowthTaxable)} · Total:{" "}
                    {formatInr(growthTax.totalGrowthGross)}
                  </p>
                </div>
              </div>

              {growthTax.items.length === 0 ? (
                <p className="p-8 text-center text-xs text-zinc-500">
                  No paid Sponsored Listings or Pro Seller subscriptions in{" "}
                  {statement.periodLabel}.
                </p>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-zinc-200 bg-[#f5f6f2] font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-600">
                        <tr>
                          <th className="px-4 py-3">Invoice &amp; SAC</th>
                          <th className="px-3 py-3">Business &amp; GSTIN</th>
                          <th className="px-3 py-3">Stream &amp; Detail</th>
                          <th className="px-3 py-3 text-right">Taxable</th>
                          <th className="px-3 py-3 text-right">
                            CGST / SGST / IGST
                          </th>
                          <th className="px-3 py-3 text-right">Total</th>
                          <th className="px-4 py-3 text-right">PDF</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-200 font-mono tabular-nums">
                        {growthTax.items.map((item) => (
                          <tr
                            key={`${item.kind}-${item.id}`}
                            className="transition-colors hover:bg-[#f7ffe6]"
                          >
                            <td className="px-4 py-3">
                              <p className="font-extrabold text-zinc-950">
                                {item.invoiceNumber}
                              </p>
                              <p className="text-[10px] text-zinc-500">
                                SAC {item.sacCode} · {item.paidAt.slice(0, 10)}
                              </p>
                            </td>
                            <td className="px-3 py-3 font-sans">
                              <p className="font-bold text-zinc-950">
                                {item.businessName}
                              </p>
                              <p className="font-mono text-[10px] text-zinc-500">
                                {item.businessGstin}
                                {item.placeOfSupply
                                  ? ` · ${item.placeOfSupply}`
                                  : ""}
                              </p>
                            </td>
                            <td className="px-3 py-3 font-sans">
                              <span
                                className={`inline-block border px-1.5 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                                  item.kind === "sponsored_campaign"
                                    ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                                    : "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
                                }`}
                              >
                                {item.kind === "sponsored_campaign"
                                  ? "SPONSORED AD"
                                  : "PRO PLAN"}
                              </span>
                              <p className="mt-1 max-w-xs truncate text-xs text-zinc-700">
                                {item.description}
                              </p>
                            </td>
                            <td className="px-3 py-3 text-right font-bold text-zinc-950">
                              {formatInr(item.taxableAmount)}
                            </td>
                            <td className="px-3 py-3 text-right text-[11px] text-zinc-700">
                              {item.igstAmount > 0
                                ? `IGST ${formatInr(item.igstAmount)}`
                                : `C ${formatInr(item.cgstAmount)} / S ${formatInr(
                                    item.sgstAmount
                                  )}`}
                            </td>
                            <td className="px-3 py-3 text-right font-extrabold text-[#364c00]">
                              {formatInr(item.grandTotal)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <a
                                href={`/api/v1/documents/growth-invoice/${item.kind}/${item.id}/pdf`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-2.5 py-1.5 text-[10px] font-extrabold uppercase text-zinc-950 hover:bg-[#b3fc00]"
                              >
                                <FileText className="h-3 w-3 text-[#486500]" />
                                PDF
                              </a>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Cards */}
                  <div className="divide-y divide-zinc-200 md:hidden">
                    {growthTax.items.map((item) => (
                      <div
                        key={`${item.kind}-${item.id}`}
                        className="space-y-2.5 p-4 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-mono text-[11px] font-extrabold text-zinc-950">
                              {item.invoiceNumber}
                            </p>
                            <p className="truncate font-bold text-zinc-800">
                              {item.businessName}
                            </p>
                            <p className="font-mono text-[10px] text-zinc-500">
                              {item.businessGstin} · SAC {item.sacCode}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 border px-1.5 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                              item.kind === "sponsored_campaign"
                                ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                                : "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
                            }`}
                          >
                            {item.kind === "sponsored_campaign"
                              ? "AD"
                              : "PRO PLAN"}
                          </span>
                        </div>

                        <p className="text-[11px] text-zinc-600">
                          {item.description}
                        </p>

                        <div className="flex items-center justify-between border border-zinc-200 bg-[#f5f6f2] px-3 py-2 font-mono text-[10px]">
                          <span>
                            Base {formatInr(item.taxableAmount)} + GST{" "}
                            {formatInr(item.taxAmount)}
                          </span>
                          <strong className="text-zinc-950">
                            {formatInr(item.grandTotal)}
                          </strong>
                        </div>

                        <a
                          href={`/api/v1/documents/growth-invoice/${item.kind}/${item.id}/pdf`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase"
                        >
                          <FileText className="h-3 w-3 text-[#486500]" />
                          Download B2B GST PDF
                        </a>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Per-Business Breakdown Table (Desktop) + Cards (Mobile) */}
          <div className="border border-[#09090b] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#b3fc00] bg-[#09090b] px-5 py-3.5 text-white">
              <h2 className="flex items-center gap-2 font-mono text-xs font-extrabold uppercase tracking-wider">
                <Building2 className="h-4 w-4 text-[#b3fc00]" />
                Business-Wise Commission &amp; Tax Summary (
                {filteredBusinesses.length})
              </h2>

              {statement.byBusiness.length > 0 && (
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter business, GSTIN, city..."
                    className="w-full border border-zinc-700 bg-zinc-950 py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-zinc-500 focus:border-[#b3fc00] focus:outline-none"
                  />
                </div>
              )}
            </div>

            {filteredBusinesses.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-extrabold text-zinc-950">
                  {statement.byBusiness.length === 0
                    ? `No transactions recorded for ${statement.periodLabel}`
                    : "No matching businesses found"}
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  {statement.byBusiness.length === 0
                    ? "Switch the month selector above to view another period."
                    : "Try clearing the search query."}
                </p>
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-200 bg-[#f5f6f2] font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-600">
                      <tr>
                        <th className="px-4 py-3">Business &amp; GSTIN</th>
                        <th className="px-3 py-3 text-right">Txns</th>
                        <th className="px-3 py-3 text-right">Gross GMV</th>
                        <th className="px-3 py-3 text-right">Commission</th>
                        <th className="px-3 py-3 text-right">GST (18%)</th>
                        <th className="px-3 py-3 text-right">TCS (0.5%)</th>
                        <th className="px-3 py-3 text-right">Net Payout</th>
                        <th className="px-3 py-3 text-center">ITC Email</th>
                        <th className="px-4 py-3 text-right">Exports</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 font-mono tabular-nums">
                      {filteredBusinesses.map((b) => {
                        const txCount =
                          b.ordersCount + b.bookingsCount + b.amcCount;
                        const dispatchInfo = dispatchesByBusiness[b.businessId];
                        const isSent = dispatchInfo?.status === "sent";
                        const isRowBusy = dispatchingBizId === b.businessId;

                        return (
                          <tr
                            key={b.businessId}
                            className="transition-colors hover:bg-[#f7ffe6]"
                          >
                            <td className="px-4 py-3.5 font-sans">
                              <p className="font-extrabold text-zinc-950">
                                {b.businessName}
                              </p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-zinc-500">
                                <span
                                  className={
                                    b.businessGstin === "UNREGISTERED"
                                      ? "text-zinc-400"
                                      : "font-bold text-zinc-700"
                                  }
                                >
                                  {b.businessGstin}
                                </span>
                                {b.city && <span>· {b.city}</span>}
                              </div>
                            </td>
                            <td className="px-3 py-3.5 text-right text-zinc-700">
                              {txCount}
                            </td>
                            <td className="px-3 py-3.5 text-right font-bold text-zinc-950">
                              {formatInr(b.grossGmv)}
                            </td>
                            <td className="px-3 py-3.5 text-right font-bold text-[#364c00]">
                              {formatInr(b.platformCommission)}
                            </td>
                            <td className="px-3 py-3.5 text-right text-zinc-700">
                              {formatInr(b.gstOnCommission)}
                            </td>
                            <td className="px-3 py-3.5 text-right text-zinc-700">
                              {formatInr(b.ecomTcsAmount)}
                            </td>
                            <td className="px-3 py-3.5 text-right font-extrabold text-zinc-950">
                              {formatInr(b.businessNetSettlement)}
                            </td>
                            <td className="px-3 py-3.5 text-center">
                              {renderDispatchBadge(
                                b.businessId,
                                b.platformCommission
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                                <a
                                  href={`${baseUrl}&format=xlsx&mode=gstr1&businessId=${b.businessId}`}
                                  title={`Download GSTR-1 Excel for ${b.businessName}`}
                                  className="inline-flex items-center gap-1 border border-[#09090b] bg-[#b3fc00] px-2.5 py-1.5 text-[10px] font-extrabold uppercase text-[#09090b] transition-colors hover:bg-[#a1e300]"
                                >
                                  <FileSpreadsheet className="h-3 w-3" />
                                  GSTR-1
                                </a>
                                {b.platformCommission > 0 && (
                                  <>
                                    <a
                                      href={`/api/v1/admin/tax/commission-invoice?month=${encodeURIComponent(
                                        month
                                      )}&businessId=${b.businessId}`}
                                      title={`Download Monthly Commission ITC Tax Invoice PDF for ${b.businessName}`}
                                      className="inline-flex items-center gap-1 border border-[#09090b] bg-[#09090b] px-2.5 py-1.5 text-[10px] font-extrabold uppercase text-[#b3fc00] transition-colors hover:bg-zinc-800"
                                    >
                                      <FileText className="h-3 w-3" />
                                      ITC PDF
                                    </a>
                                    <button
                                      type="button"
                                      disabled={
                                        dispatching || Boolean(dispatchingBizId)
                                      }
                                      onClick={() =>
                                        handleEmailSingleBusiness(
                                          b.businessId,
                                          b.businessName,
                                          isSent
                                        )
                                      }
                                      title={
                                        isSent
                                          ? `Resend ITC invoice email to ${b.businessName}`
                                          : `Email ITC invoice PDF to ${b.businessName}`
                                      }
                                      className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-2.5 py-1.5 text-[10px] font-extrabold uppercase text-zinc-950 transition-colors hover:bg-[#f7ffe6] disabled:opacity-50"
                                    >
                                      {isRowBusy ? (
                                        <Loader2 className="h-3 w-3 animate-spin" />
                                      ) : (
                                        <Mail className="h-3 w-3" />
                                      )}
                                      {isSent ? "Resend" : "Email"}
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    {!search.trim() && (
                      <tfoot className="border-t-2 border-[#09090b] bg-[#f5f6f2] font-mono text-xs font-extrabold tabular-nums text-zinc-950">
                        <tr>
                          <td className="px-4 py-3 uppercase">
                            Total ({statement.byBusiness.length} Businesses)
                          </td>
                          <td className="px-3 py-3 text-right">
                            {statement.totals.transactionsCount}
                          </td>
                          <td className="px-3 py-3 text-right">
                            {formatInr(statement.totals.grossGmv)}
                          </td>
                          <td className="px-3 py-3 text-right text-[#364c00]">
                            {formatInr(statement.totals.platformCommission)}
                          </td>
                          <td className="px-3 py-3 text-right">
                            {formatInr(statement.totals.gstOnCommission)}
                          </td>
                          <td className="px-3 py-3 text-right">
                            {formatInr(statement.totals.ecomTcsAmount)}
                          </td>
                          <td className="px-3 py-3 text-right">
                            {formatInr(statement.totals.businessNetSettlement)}
                          </td>
                          <td className="px-3 py-3 text-center text-[10px] font-bold uppercase text-zinc-600">
                            {billableBusinesses.length - pendingDispatchCount}/
                            {billableBusinesses.length} Sent
                          </td>
                          <td className="px-4 py-3 text-right text-[10px] font-bold uppercase text-zinc-500">
                            {statement.month}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="divide-y divide-zinc-200 md:hidden">
                  {filteredBusinesses.map((b) => {
                    const txCount =
                      b.ordersCount + b.bookingsCount + b.amcCount;
                    const dispatchInfo = dispatchesByBusiness[b.businessId];
                    const isSent = dispatchInfo?.status === "sent";
                    const isRowBusy = dispatchingBizId === b.businessId;

                    return (
                      <div key={b.businessId} className="space-y-3 p-4 text-xs">
                        {/* Card Header */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-extrabold text-zinc-950">
                              {b.businessName}
                            </p>
                            <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                              {b.businessGstin}
                              {b.city ? ` · ${b.city}` : ""}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {renderDispatchBadge(
                              b.businessId,
                              b.platformCommission
                            )}
                            <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-zinc-700">
                              {txCount} txns
                            </span>
                          </div>
                        </div>

                        {/* Structured 2x2 Financial Grid */}
                        <div className="grid grid-cols-2 gap-2 border border-zinc-200 bg-[#f5f6f2] p-2.5 font-mono tabular-nums">
                          <div>
                            <p className="text-[9px] font-bold uppercase text-zinc-500">
                              Gross GMV
                            </p>
                            <p className="mt-0.5 text-xs font-extrabold text-zinc-950">
                              {formatInr(b.grossGmv)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[9px] font-bold uppercase text-zinc-500">
                              Commission + 18% GST
                            </p>
                            <p className="mt-0.5 text-xs font-extrabold text-[#364c00]">
                              {formatInr(b.platformCommission)}{" "}
                              <span className="text-[10px] font-semibold text-zinc-600">
                                (+{formatInr(b.gstOnCommission)})
                              </span>
                            </p>
                          </div>
                          <div>
                            <p className="text-[9px] font-bold uppercase text-zinc-500">
                              Sec 52 TCS (0.5%)
                            </p>
                            <p className="mt-0.5 text-xs font-bold text-zinc-800">
                              {formatInr(b.ecomTcsAmount)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[9px] font-bold uppercase text-zinc-500">
                              Net Payout
                            </p>
                            <p className="mt-0.5 text-xs font-extrabold text-zinc-950">
                              {formatInr(b.businessNetSettlement)}
                            </p>
                          </div>
                        </div>

                        {/* Dedicated Action Bar */}
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <a
                            href={`${baseUrl}&format=xlsx&mode=gstr1&businessId=${b.businessId}`}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3 py-2 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                          >
                            <FileSpreadsheet className="h-3.5 w-3.5" />
                            GSTR-1 (.xlsx)
                          </a>
                          {b.platformCommission > 0 && (
                            <>
                              <a
                                href={`/api/v1/admin/tax/commission-invoice?month=${encodeURIComponent(
                                  month
                                )}&businessId=${b.businessId}`}
                                className="inline-flex flex-1 items-center justify-center gap-1.5 border border-[#09090b] bg-[#09090b] px-3 py-2 font-mono text-[10px] font-extrabold uppercase text-[#b3fc00] hover:bg-zinc-800"
                              >
                                <FileText className="h-3.5 w-3.5" />
                                ITC PDF
                              </a>
                              <button
                                type="button"
                                disabled={
                                  dispatching || Boolean(dispatchingBizId)
                                }
                                onClick={() =>
                                  handleEmailSingleBusiness(
                                    b.businessId,
                                    b.businessName,
                                    isSent
                                  )
                                }
                                className="inline-flex w-full items-center justify-center gap-1.5 border border-[#09090b] bg-white px-3 py-2 font-mono text-[10px] font-extrabold uppercase text-zinc-950 hover:bg-[#f7ffe6] disabled:opacity-50"
                              >
                                {isRowBusy ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Mail className="h-3.5 w-3.5" />
                                )}
                                {isSent
                                  ? "Resend ITC Invoice Email"
                                  : "Email ITC Invoice PDF"}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
