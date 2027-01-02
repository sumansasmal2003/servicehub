"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  Bike,
  Building2,
  CheckCircle2,
  Clock,
  Crown,
  Download,
  FileSpreadsheet,
  IndianRupee,
  Landmark,
  Layers,
  Loader2,
  RefreshCw,
  Rocket,
  Smartphone,
  TrendingUp,
  Wallet,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface GrowthRevenueBreakdown {
  sponsoredAdTaxable: number;
  sponsoredAdGst: number;
  sponsoredAdGross: number;
  sponsoredAdCount: number;
  activeSponsoredCount: number;
  subscriptionTaxable: number;
  subscriptionGst: number;
  subscriptionGross: number;
  subscriptionPaidCount: number;
  activePaidSubscribers: number;
  estimatedMrr: number;
}

interface AnalyticsData {
  serviceGmv: number;
  orderGmv: number;
  totalGmv: number;
  serviceCommission: number;
  orderCommission: number;
  totalPlatformRevenue: number;
  combinedPlatformRevenue?: number;
  growthRevenue?: GrowthRevenueBreakdown;
  completedBookingsCount: number;
  deliveredOrdersCount: number;
  heldWalletLiability: number;
  heldBusinessWallets: number;
  heldTechWallets: number;
  heldDeliveryWallets?: number;
  pendingPayoutsCount: number;
  pendingPayoutsAmount: number;
  totalPaidOutAmount: number;
  totalPaidOutCount: number;
  sectorRevenue: Array<{
    sectorName: string;
    gmv: number;
    commission: number;
    transactions: number;
  }>;
}

interface BatchSummary {
  batchCode: string;
  totalCount: number;
  approvedCount: number;
  paidCount: number;
  totalAmount: number;
  createdAt: string;
}

interface AdminPayoutRow {
  id: string;
  payoutNumber: string;
  batchCode?: string;
  recipientType: "business" | "technician" | "delivery_partner";
  recipientName: string;
  recipientEmail: string;
  businessName: string;
  requestedBy: string;
  requestedByPhone: string;
  amount: number;
  tdsAmount?: number;
  netPayableAmount?: number;
  method: "upi" | "bank_transfer";
  payoutDetails: {
    accountHolderName: string;
    upiId: string;
    bankName: string;
    accountNumber: string;
    ifscCode: string;
  };
  status: "pending" | "approved" | "paid" | "rejected";
  transactionReference: string;
  settlementChannel?: string;
  rejectionReason: string;
  processedByName: string | null;
  paidAt: string | null;
  createdAt: string;
}

const STATUS_FILTER: DropdownOption[] = [
  { value: "all", label: "All Statuses" },
  { value: "pending", label: "Pending Review" },
  { value: "approved", label: "Approved / In Batch" },
  { value: "paid", label: "Paid / Settled" },
  { value: "rejected", label: "Rejected & Refunded" },
];

const RECIPIENT_FILTER: DropdownOption[] = [
  { value: "all", label: "All Recipients" },
  { value: "business", label: "Businesses Only" },
  { value: "technician", label: "Technicians Only" },
  { value: "delivery_partner", label: "Delivery Partners Only" },
];

const STATUS_BADGE: Record<string, string> = {
  pending: "border-amber-600 bg-amber-50 text-amber-900",
  approved: "border-[#09090b] bg-[#f7ffe6] text-[#121900]",
  paid: "border-[#09090b] bg-[#b3fc00] text-[#09090b]",
  rejected: "border-red-600 bg-red-50 text-red-700",
};

export default function AdminPayoutsFinancePage() {
  const [statusFilter, setStatusFilter] = useState("all");
  const [recipientFilter, setRecipientFilter] = useState("all");
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [payouts, setPayouts] = useState<AdminPayoutRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [utrInputs, setUtrInputs] = useState<Record<string, string>>({});
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  // Batch Settlement Modal State
  const [settlingBatchCode, setSettlingBatchCode] = useState<string | null>(
    null
  );
  const [batchUtrPrefix, setBatchUtrPrefix] = useState("");
  const [batchChannel, setBatchChannel] = useState("NEFT Bulk Batch");
  const [batchNotes, setBatchNotes] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (recipientFilter !== "all") {
        params.set("recipientType", recipientFilter);
      }

      const res = await fetch(`/api/v1/admin/payouts?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load payouts and finance data.");
        return;
      }
      setAnalytics(json.data.analytics);
      setBatches(json.data.batches || []);
      setPayouts(json.data.payouts || []);
      setSelectedIds([]);
    } catch {
      setError("Network error while loading platform finance console.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, recipientFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const pendingPayoutIds = payouts
    .filter((p) => p.status === "pending")
    .map((p) => p.id);

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleSelectAllPending() {
    if (
      pendingPayoutIds.length > 0 &&
      selectedIds.length === pendingPayoutIds.length
    ) {
      setSelectedIds([]);
    } else {
      setSelectedIds(pendingPayoutIds);
    }
  }

  async function handleCreateBatch() {
    if (selectedIds.length === 0 || batchBusy) return;
    setBatchBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/v1/admin/payouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_batch",
          payoutIds: selectedIds,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not create settlement batch.");
        return;
      }
      setNotice(json.data.message);
      await loadData();
    } catch {
      setError("Network error while creating settlement batch.");
    } finally {
      setBatchBusy(false);
    }
  }

  async function handleSettleBatchSubmit(e: FormEvent) {
    e.preventDefault();
    if (!settlingBatchCode || batchBusy) return;
    setBatchBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/v1/admin/payouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "settle_batch",
          batchCode: settlingBatchCode,
          utrPrefix: batchUtrPrefix.trim(),
          settlementChannel: batchChannel.trim() || "NEFT Bulk Batch",
          adminNotes: batchNotes.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not settle batch.");
        return;
      }
      setNotice(json.data.message);
      setSettlingBatchCode(null);
      setBatchUtrPrefix("");
      setBatchNotes("");
      await loadData();
    } catch {
      setError("Network error while settling batch.");
    } finally {
      setBatchBusy(false);
    }
  }

  async function processPayout(
    payoutId: string,
    action: "approve" | "mark_paid" | "reject"
  ) {
    setBusyId(payoutId);
    setError("");
    setNotice("");

    try {
      const res = await fetch(`/api/v1/admin/payouts/${payoutId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          transactionReference:
            action === "mark_paid" ? (utrInputs[payoutId] || "").trim() : "",
          rejectionReason: action === "reject" ? rejectReason.trim() : "",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not process payout.");
        return;
      }

      setNotice(json.data.message);
      setRejectingId(null);
      setRejectReason("");
      setUtrInputs((prev) => ({ ...prev, [payoutId]: "" }));
      await loadData();
    } catch {
      setError("Network error while updating payout request.");
    } finally {
      setBusyId(null);
    }
  }

  const maxSectorGmv = Math.max(
    1,
    ...(analytics?.sectorRevenue.map((s) => s.gmv) ?? [1])
  );

  const growth = analytics?.growthRevenue;
  const combinedRev =
    analytics?.combinedPlatformRevenue ?? analytics?.totalPlatformRevenue ?? 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            TREASURY &amp; SETTLEMENTS
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Platform Finance &amp; Payouts Queue
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Monitor unified platform revenue (Commissions + Sponsored Ads + Pro
            Plans), held wallets, NEFT/RazorpayX settlement batches, and Payout
            Advice PDFs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/v1/admin/payouts?format=csv"
            className="inline-flex h-10 items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 font-mono text-[11px] font-extrabold uppercase text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export Open Bank CSV
          </a>

          <button
            type="button"
            disabled={loading}
            onClick={loadData}
            className="inline-flex h-10 items-center gap-1.5 border border-[#09090b] bg-white px-3.5 font-mono text-xs font-bold uppercase text-zinc-950 hover:bg-[#f7ffe6] disabled:opacity-55"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        </div>
      </div>

      {/* Platform Financial KPIs */}
      {analytics && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Combined Platform Revenue
                </span>
                <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
                  <TrendingUp className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 font-mono text-2xl font-extrabold tabular-nums text-[#b3fc00]">
                ₹{combinedRev.toLocaleString("en-IN")}
              </p>
              <p className="mt-1.5 font-mono text-[10px] text-zinc-400">
                Comm: ₹{analytics.totalPlatformRevenue.toLocaleString("en-IN")}{" "}
                · Ads: ₹
                {(growth?.sponsoredAdTaxable ?? 0).toLocaleString("en-IN")} ·
                Plans: ₹
                {(growth?.subscriptionTaxable ?? 0).toLocaleString("en-IN")}
              </p>
            </div>

            <div className="border border-[#09090b] bg-white p-5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  Total Platform GMV
                </span>
                <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
                  <IndianRupee className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 font-mono text-2xl font-extrabold tabular-nums text-zinc-950">
                ₹{analytics.totalGmv.toLocaleString("en-IN")}
              </p>
              <p className="mt-1.5 font-mono text-[10px] text-zinc-600">
                Services: ₹{analytics.serviceGmv.toLocaleString("en-IN")} (
                {analytics.completedBookingsCount}) · Orders: ₹
                {analytics.orderGmv.toLocaleString("en-IN")} (
                {analytics.deliveredOrdersCount})
              </p>
            </div>

            <div className="border border-[#09090b] bg-white p-5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  Held Wallet Liability
                </span>
                <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
                  <Wallet className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 font-mono text-2xl font-extrabold tabular-nums text-zinc-950">
                ₹{analytics.heldWalletLiability.toLocaleString("en-IN")}
              </p>
              <p className="mt-1.5 font-mono text-[10px] text-zinc-600">
                Biz: ₹{analytics.heldBusinessWallets.toLocaleString("en-IN")} ·
                Tech: ₹{analytics.heldTechWallets.toLocaleString("en-IN")} ·
                Fleet: ₹
                {(analytics.heldDeliveryWallets ?? 0).toLocaleString("en-IN")}
              </p>
            </div>

            <div className="border border-[#09090b] bg-white p-5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  Open Payout Queue
                </span>
                <span className="flex h-8 w-8 items-center justify-center border border-amber-600 bg-amber-50 text-amber-800">
                  <Clock className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 font-mono text-2xl font-extrabold tabular-nums text-amber-700">
                ₹{analytics.pendingPayoutsAmount.toLocaleString("en-IN")}
              </p>
              <p className="mt-1.5 font-mono text-[10px] text-zinc-600">
                {analytics.pendingPayoutsCount} open · Settled: ₹
                {analytics.totalPaidOutAmount.toLocaleString("en-IN")} (
                {analytics.totalPaidOutCount})
              </p>
            </div>
          </div>

          {/* Unified Revenue Streams Breakdown (Commission vs Sponsored Ads vs Pro Subscriptions) */}
          <div className="border border-[#09090b] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#09090b] bg-[#f5f6f2] px-5 py-3">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[#486500]" />
                <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                  Revenue Streams Breakdown (Excl. Wallet Liabilities)
                </h2>
              </div>
              <Link
                href="/admin/monetization"
                className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-zinc-950 hover:bg-[#b3fc00]"
              >
                Manage Ads &amp; Pro Plans
                <ArrowUpRight className="h-3 w-3" />
              </Link>
            </div>

            <div className="grid divide-y divide-zinc-200 md:grid-cols-3 md:divide-x md:divide-y-0">
              <div className="p-5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    Transaction Commissions
                  </span>
                  <span className="border border-zinc-300 bg-[#f5f6f2] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-zinc-700">
                    SAC 998599
                  </span>
                </div>
                <p className="mt-2 font-mono text-xl font-extrabold tabular-nums text-zinc-950">
                  ₹{analytics.totalPlatformRevenue.toLocaleString("en-IN")}
                </p>
                <p className="mt-1 font-mono text-[10px] text-zinc-600">
                  Services: ₹
                  {analytics.serviceCommission.toLocaleString("en-IN")} ·
                  Products: ₹{analytics.orderCommission.toLocaleString("en-IN")}
                </p>
              </div>

              <div className="p-5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    <Rocket className="h-3.5 w-3.5 text-[#486500]" />
                    Sponsored Listings Ads
                  </span>
                  <span className="border border-zinc-300 bg-[#f7ffe6] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[#121900]">
                    SAC 998365
                  </span>
                </div>
                <p className="mt-2 font-mono text-xl font-extrabold tabular-nums text-zinc-950">
                  ₹{(growth?.sponsoredAdTaxable ?? 0).toLocaleString("en-IN")}
                </p>
                <p className="mt-1 font-mono text-[10px] text-zinc-600">
                  +₹{(growth?.sponsoredAdGst ?? 0).toLocaleString("en-IN")} GST
                  (Gross ₹
                  {(growth?.sponsoredAdGross ?? 0).toLocaleString("en-IN")}) ·{" "}
                  {growth?.activeSponsoredCount ?? 0} live /{" "}
                  {growth?.sponsoredAdCount ?? 0} paid
                </p>
              </div>

              <div className="p-5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    <Crown className="h-3.5 w-3.5 text-[#486500]" />
                    Pro Seller Subscriptions
                  </span>
                  <span className="border border-[#09090b] bg-[#b3fc00] px-1.5 py-0.5 font-mono text-[9px] font-extrabold uppercase text-[#09090b]">
                    MRR ₹{(growth?.estimatedMrr ?? 0).toLocaleString("en-IN")}
                  </span>
                </div>
                <p className="mt-2 font-mono text-xl font-extrabold tabular-nums text-zinc-950">
                  ₹{(growth?.subscriptionTaxable ?? 0).toLocaleString("en-IN")}
                </p>
                <p className="mt-1 font-mono text-[10px] text-zinc-600">
                  +₹{(growth?.subscriptionGst ?? 0).toLocaleString("en-IN")} GST
                  (Gross ₹
                  {(growth?.subscriptionGross ?? 0).toLocaleString("en-IN")}) ·{" "}
                  {growth?.activePaidSubscribers ?? 0} active plans
                </p>
              </div>
            </div>
          </div>

          {analytics.sectorRevenue.length > 0 && (
            <div className="border border-[#09090b] bg-white p-5">
              <div className="mb-4 flex items-center gap-2.5 border-b border-zinc-200 pb-3">
                <span className="flex h-7 w-7 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
                  <BarChart3 className="h-3.5 w-3.5" />
                </span>
                <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                  GMV &amp; Commission by Sector
                </h2>
              </div>

              <div className="space-y-3.5">
                {analytics.sectorRevenue.map((sec) => {
                  const pct = Math.max(
                    4,
                    Math.round((sec.gmv / maxSectorGmv) * 100)
                  );
                  return (
                    <div key={sec.sectorName} className="space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-extrabold text-zinc-950">
                          {sec.sectorName}{" "}
                          <span className="font-mono text-[11px] font-semibold text-zinc-500">
                            ({sec.transactions} settled)
                          </span>
                        </span>
                        <span className="font-mono tabular-nums text-zinc-700">
                          GMV{" "}
                          <strong className="text-zinc-950">
                            ₹{sec.gmv.toLocaleString("en-IN")}
                          </strong>{" "}
                          · Fee{" "}
                          <strong className="text-[#364c00]">
                            ₹{sec.commission.toLocaleString("en-IN")}
                          </strong>
                        </span>
                      </div>
                      <div className="h-3 border border-[#09090b] bg-[#f5f6f2]">
                        <div
                          className="h-full bg-[#b3fc00]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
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

      {/* Active & Recent Settlement Batches */}
      {batches.length > 0 && (
        <div className="border border-[#09090b] bg-white">
          <div className="flex items-center justify-between gap-2 border-b-2 border-[#b3fc00] bg-[#09090b] px-5 py-3 text-white">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[#b3fc00]" />
              <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider">
                Settlement Batches ({batches.length})
              </h2>
            </div>
            <span className="font-mono text-[10px] text-zinc-400">
              Export CSV for NEFT / RazorpayX, then confirm Batch UTR
            </span>
          </div>

          <div className="divide-y divide-zinc-200">
            {batches.map((b) => (
              <div
                key={b.batchCode}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#b3fc00]">
                    {b.batchCode}
                  </span>
                  <span className="font-mono text-sm font-extrabold tabular-nums text-zinc-950">
                    ₹{b.totalAmount.toLocaleString("en-IN")}
                  </span>
                  <span className="font-mono text-[11px] text-zinc-600">
                    {b.paidCount}/{b.totalCount} paid
                    {b.approvedCount > 0
                      ? ` · ${b.approvedCount} ready for UTR`
                      : " · Complete"}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`/api/v1/admin/payouts?format=csv&batchCode=${encodeURIComponent(
                      b.batchCode
                    )}`}
                    className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-zinc-950 hover:bg-[#f7ffe6]"
                  >
                    <Download className="h-3 w-3" />
                    Batch CSV
                  </a>
                  {b.approvedCount > 0 && (
                    <button
                      type="button"
                      disabled={batchBusy}
                      onClick={() => {
                        setSettlingBatchCode(b.batchCode);
                        setBatchUtrPrefix("");
                        setBatchChannel("NEFT Bulk Batch");
                        setBatchNotes("");
                      }}
                      className="inline-flex items-center gap-1 border border-[#09090b] bg-[#b3fc00] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-50"
                    >
                      <Landmark className="h-3 w-3" />
                      Confirm Batch UTR ({b.approvedCount})
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Payout Queue Filter & Batch Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#09090b] bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
            Withdrawal Requests ({payouts.length})
          </h2>

          {pendingPayoutIds.length > 0 && (
            <button
              type="button"
              onClick={toggleSelectAllPending}
              className="border border-zinc-300 bg-[#f5f6f2] px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-zinc-800 hover:border-[#09090b]"
            >
              {selectedIds.length === pendingPayoutIds.length
                ? "Unselect All Pending"
                : `Select All Pending (${pendingPayoutIds.length})`}
            </button>
          )}

          {selectedIds.length > 0 && (
            <button
              type="button"
              disabled={batchBusy}
              onClick={handleCreateBatch}
              className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-3.5 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#b3fc00] hover:bg-zinc-800 disabled:opacity-50"
            >
              {batchBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Layers className="h-3.5 w-3.5" />
              )}
              Create Settlement Batch ({selectedIds.length})
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="w-56">
            <AnimatedDropdown
              options={RECIPIENT_FILTER}
              value={recipientFilter}
              onChange={setRecipientFilter}
            />
          </div>
          <div className="w-56">
            <AnimatedDropdown
              options={STATUS_FILTER}
              value={statusFilter}
              onChange={setStatusFilter}
            />
          </div>
        </div>
      </div>

      {/* Payout Requests List */}
      {loading ? (
        <div className="flex items-center justify-center py-16 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading payout queue...
        </div>
      ) : payouts.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
          <Landmark className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
          <p className="text-sm font-extrabold text-zinc-950">
            No payout requests match this filter.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {payouts.map((p) => {
            const isBusy = busyId === p.id;
            const isFinal = p.status === "paid" || p.status === "rejected";
            const isRejectOpen = rejectingId === p.id;
            const isSelected = selectedIds.includes(p.id);
            const utrVal = utrInputs[p.id] ?? "";

            return (
              <div
                key={p.id}
                className={`border bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b] ${
                  isSelected
                    ? "border-2 border-[#09090b] bg-[#f7ffe6]/40"
                    : "border-[#09090b]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    {p.status === "pending" && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(p.id)}
                        aria-label={`Select ${p.payoutNumber} for settlement batch`}
                        className="mt-1 h-4 w-4 shrink-0 accent-[#09090b]"
                      />
                    )}

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[11px] font-extrabold text-zinc-950">
                          {p.payoutNumber}
                        </span>
                        <span
                          className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                            STATUS_BADGE[p.status] ??
                            "border-zinc-300 bg-zinc-100 text-zinc-700"
                          }`}
                        >
                          {p.status}
                        </span>
                        {p.batchCode && (
                          <span className="border border-zinc-400 bg-zinc-900 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-white">
                            {p.batchCode}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#b3fc00]">
                          {p.recipientType === "business" ? (
                            <Building2 className="h-3 w-3" />
                          ) : p.recipientType === "delivery_partner" ? (
                            <Bike className="h-3 w-3" />
                          ) : (
                            <Wrench className="h-3 w-3" />
                          )}
                          {p.recipientType.replace(/_/g, " ")}
                        </span>
                      </div>

                      <h3 className="mt-2 text-base font-extrabold text-zinc-950">
                        {p.recipientName}
                        {p.recipientType !== "business" && p.businessName && (
                          <span className="ml-1.5 text-xs font-semibold text-zinc-500">
                            (via {p.businessName})
                          </span>
                        )}
                      </h3>
                      <p className="mt-0.5 text-xs text-zinc-600">
                        {p.recipientEmail}
                        {p.requestedByPhone ? ` · ${p.requestedByPhone}` : ""} ·{" "}
                        <span className="font-mono text-[11px]">
                          Requested{" "}
                          {new Date(p.createdAt).toLocaleString("en-IN")}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 text-right">
                    <p className="font-mono text-xl font-extrabold tabular-nums text-zinc-950">
                      ₹{p.amount.toLocaleString("en-IN")}
                    </p>
                    {p.transactionReference && (
                      <p className="inline-block border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#121900]">
                        UTR: {p.transactionReference}
                      </p>
                    )}
                    {p.status === "paid" && (
                      <a
                        href={`/api/v1/documents/payout-advice/${p.id}/pdf`}
                        className="inline-flex items-center gap-1 border border-[#09090b] bg-[#09090b] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-[#b3fc00] hover:bg-zinc-800"
                      >
                        <Download className="h-3 w-3" />
                        Advice PDF
                      </a>
                    )}
                  </div>
                </div>

                {/* Beneficiary Transfer Details */}
                <div className="mt-4 border border-zinc-300 bg-[#f5f6f2] p-3.5 text-xs">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    Beneficiary Details ({p.payoutDetails.accountHolderName})
                  </p>
                  {p.method === "upi" ? (
                    <p className="mt-1.5 flex items-center gap-1.5 font-mono font-extrabold text-zinc-950">
                      <Smartphone className="h-3.5 w-3.5 text-[#486500]" />
                      UPI ID: {p.payoutDetails.upiId}
                    </p>
                  ) : (
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-zinc-900">
                      <span>
                        <strong>Bank:</strong> {p.payoutDetails.bankName}
                      </span>
                      <span className="font-mono font-bold">
                        <strong>A/C:</strong> {p.payoutDetails.accountNumber}
                      </span>
                      <span className="font-mono font-bold">
                        <strong>IFSC:</strong> {p.payoutDetails.ifscCode}
                      </span>
                    </p>
                  )}
                </div>

                {p.rejectionReason && (
                  <p className="mt-3 border border-red-600 bg-red-50 px-3 py-2 text-xs text-red-700">
                    <strong>Rejection Reason (Refunded):</strong>{" "}
                    {p.rejectionReason}
                  </p>
                )}

                {isRejectOpen && (
                  <div className="mt-4 border-2 border-red-600 bg-red-50 p-4">
                    <label className="mb-1.5 block font-mono text-[10px] font-extrabold uppercase tracking-wider text-red-900">
                      Rejection reason (full amount will be refunded to wallet)
                    </label>
                    <input
                      type="text"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="e.g., IFSC code mismatch / invalid UPI handle"
                      className="w-full border border-red-400 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                    <div className="mt-3 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRejectingId(null);
                          setRejectReason("");
                        }}
                        className="border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || rejectReason.trim().length < 4}
                        onClick={() => processPayout(p.id, "reject")}
                        className="border border-red-700 bg-red-600 px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase text-white hover:bg-red-700 disabled:opacity-55"
                      >
                        Confirm Reject &amp; Refund
                      </button>
                    </div>
                  </div>
                )}

                {!isFinal && !isRejectOpen && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-4">
                    <div className="flex flex-wrap items-center gap-2">
                      {p.status === "pending" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => processPayout(p.id, "approve")}
                          className="border border-[#09090b] bg-[#f7ffe6] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#b3fc00] disabled:opacity-55"
                        >
                          Approve Request
                        </button>
                      )}

                      <input
                        type="text"
                        value={utrVal}
                        onChange={(e) =>
                          setUtrInputs((prev) => ({
                            ...prev,
                            [p.id]: e.target.value,
                          }))
                        }
                        placeholder="Enter Bank UTR / UPI Ref ID"
                        className="w-60 border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />

                      <button
                        type="button"
                        disabled={isBusy || utrVal.trim().length < 4}
                        onClick={() => processPayout(p.id, "mark_paid")}
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-45"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Mark Paid
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setRejectingId(p.id);
                        setRejectReason("");
                      }}
                      className="inline-flex items-center gap-1.5 border border-red-600 bg-white px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-red-600 hover:bg-red-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject &amp; Refund
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Confirm Batch UTR Settlement Modal */}
      {settlingBatchCode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !batchBusy && setSettlingBatchCode(null)}
            className="fixed inset-0 bg-zinc-950/75"
          />
          <form
            onSubmit={handleSettleBatchSubmit}
            className="relative z-10 w-full max-w-md border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#b3fc00]"
          >
            <div className="flex items-center justify-between border-b-2 border-[#b3fc00] bg-[#09090b] px-5 py-4 text-white">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase text-[#b3fc00]">
                  SETTLEMENT BATCH CONFIRMATION
                </p>
                <h2 className="text-base font-extrabold">
                  Settle {settlingBatchCode}
                </h2>
              </div>
              <button
                type="button"
                disabled={batchBusy}
                onClick={() => setSettlingBatchCode(null)}
                className="border border-zinc-700 p-1 text-zinc-300 hover:bg-[#b3fc00] hover:text-[#09090b]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-xs">
              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                  Bank Batch UTR / Reference Prefix *
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  value={batchUtrPrefix}
                  onChange={(e) => setBatchUtrPrefix(e.target.value)}
                  placeholder="e.g., HDFCNEFT270102"
                  className="w-full border border-[#09090b] px-3 py-2 font-mono text-xs font-extrabold text-zinc-950 focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
                <p className="mt-1 text-[11px] text-zinc-500">
                  Each payout in this batch gets a sequenced UTR and an emailed
                  Payout Advice PDF automatically.
                </p>
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                  Settlement Channel
                </label>
                <input
                  type="text"
                  value={batchChannel}
                  onChange={(e) => setBatchChannel(e.target.value)}
                  placeholder="NEFT Bulk Batch / RazorpayX"
                  className="w-full border border-zinc-300 px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                  Admin Remarks (Optional)
                </label>
                <input
                  type="text"
                  value={batchNotes}
                  onChange={(e) => setBatchNotes(e.target.value)}
                  placeholder="Cleared in evening NEFT cycle"
                  className="w-full border border-zinc-300 px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-zinc-200 bg-[#f5f6f2] px-5 py-3.5">
              <button
                type="button"
                disabled={batchBusy}
                onClick={() => setSettlingBatchCode(null)}
                className="border border-[#09090b] bg-white px-4 py-2 font-mono text-[11px] font-bold uppercase text-zinc-900"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={batchBusy || batchUtrPrefix.trim().length < 4}
                className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-50"
              >
                {batchBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Mark Batch Paid &amp; Email PDFs
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
