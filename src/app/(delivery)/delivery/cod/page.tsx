"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Clock,
  Loader2,
  ReceiptText,
  RefreshCw,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface RiderCodProfile {
  profileId: string;
  businessId: string;
  businessName: string;
  businessPhone: string;
  businessCity: string;
  codCashInHand: number;
  codCashLimit: number;
  pendingSubmitted: number;
  availableToSubmit: number;
  walletBalance: number;
  totalCodCollected: number;
  totalCodRemitted: number;
  lastCodRemittedAt: string | null;
  isOverLimit: boolean;
}

interface CodOrderRow {
  id: string;
  orderNumber: string;
  businessName: string;
  codAmount: number;
  deliveredAt: string | null;
}

interface CodSettlementRow {
  id: string;
  settlementNumber: string;
  businessName: string;
  amount: number;
  method: string;
  referenceNumber: string;
  notes: string;
  status: "submitted" | "verified" | "rejected";
  initiatedBy: string;
  rejectionReason: string;
  verifiedAt: string | null;
  createdAt: string;
}

const METHOD_OPTIONS: DropdownOption[] = [
  { value: "cash_handover", label: "Cash Handover at Store Counter" },
  { value: "upi_transfer", label: "UPI Transfer to Store" },
  { value: "bank_deposit", label: "Bank Transfer / Deposit" },
  { value: "wallet_offset", label: "Offset Against Delivery Wallet" },
];

const STATUS_STYLE: Record<string, string> = {
  submitted: "border-amber-600 bg-amber-50 text-amber-900",
  verified: "border-[#09090b] bg-[#b3fc00] text-[#09090b]",
  rejected: "border-red-600 bg-red-50 text-red-700",
};

export default function DeliveryCodReconciliationPage() {
  const [summary, setSummary] = useState({
    totalCashInHand: 0,
    totalPendingVerification: 0,
    totalCollected: 0,
    totalRemitted: 0,
    storesOverLimit: 0,
  });
  const [profiles, setProfiles] = useState<RiderCodProfile[]>([]);
  const [recentCodOrders, setRecentCodOrders] = useState<CodOrderRow[]>([]);
  const [settlements, setSettlements] = useState<CodSettlementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Form State
  const [profileId, setProfileId] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash_handover");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [notes, setNotes] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/v1/delivery/cod", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not load COD cash ledger.");
        return;
      }
      setSummary(json.data.summary);
      const list: RiderCodProfile[] = json.data.profiles || [];
      setProfiles(list);
      setRecentCodOrders(json.data.recentCodOrders || []);
      setSettlements(json.data.settlements || []);

      if (list.length > 0) {
        setProfileId((prev) => prev || list[0].profileId);
      }
    } catch {
      setError("Network error while loading COD reconciliation.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedProfile =
    profiles.find((p) => p.profileId === profileId) ?? null;

  const storeOptions: DropdownOption[] = profiles.map((p) => ({
    value: p.profileId,
    label: p.businessName,
    badge: `₹${p.availableToSubmit.toLocaleString("en-IN")} due`,
  }));

  async function handleSubmitRemittance(e: FormEvent) {
    e.preventDefault();
    if (!profileId) return;
    setError("");
    setNotice("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/delivery/cod", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId,
          amount: Number(amount),
          method,
          referenceNumber,
          notes,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not submit COD handover.");
        return;
      }
      setNotice(json.data.message);
      setAmount("");
      setReferenceNumber("");
      setNotes("");
      await loadData();
    } catch {
      setError("Network error while submitting COD remittance.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            CASH-IN-HAND TRACKER
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            COD Cash Reconciliation
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Track Cash-on-Delivery collections and settle cash back to each
            store to keep your COD dispatch limit clear.
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-zinc-950 hover:bg-[#f7ffe6]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {/* Over-Limit Alert */}
      {summary.storesOverLimit > 0 && (
        <div className="flex items-start gap-3 border-2 border-red-600 bg-red-50 p-4 text-xs text-red-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div>
            <p className="font-mono text-[11px] font-extrabold uppercase tracking-wider">
              COD Holding Limit Reached ({summary.storesOverLimit} store
              {summary.storesOverLimit === 1 ? "" : "s"})
            </p>
            <p className="mt-1">
              Submit your cash handover below so the store owner can verify and
              unlock new COD order assignments for you.
            </p>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Unremitted Cash in Hand
            </p>
            <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
              <Banknote className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-[#b3fc00]">
            ₹{summary.totalCashInHand.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Awaiting Store Verification
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-amber-600 bg-amber-50 text-amber-800">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-amber-700">
            ₹{summary.totalPendingVerification.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Lifetime COD Collected
          </p>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            ₹{summary.totalCollected.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Verified Remitted
          </p>
          <p className="mt-3 font-mono text-3xl font-extrabold text-[#364c00]">
            ₹{summary.totalRemitted.toLocaleString("en-IN")}
          </p>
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

      {loading ? (
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading COD ledger...
        </div>
      ) : (
        <>
          {/* Per-Store COD Limit Bars */}
          <div className="grid gap-4 md:grid-cols-2">
            {profiles.map((p) => {
              const pct =
                p.codCashLimit > 0
                  ? Math.min(100, Math.round((p.codCashInHand / p.codCashLimit) * 100))
                  : 0;
              return (
                <div
                  key={p.profileId}
                  className="border border-[#09090b] bg-white p-5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-zinc-950">
                        {p.businessName}
                      </p>
                      <p className="font-mono text-[10px] text-zinc-500">
                        {p.businessCity}
                        {p.businessPhone ? ` · ${p.businessPhone}` : ""}
                      </p>
                    </div>
                    <span
                      className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                        p.isOverLimit
                          ? "border-red-600 bg-red-600 text-white"
                          : "border-[#09090b] bg-[#f7ffe6] text-[#121900]"
                      }`}
                    >
                      {p.isOverLimit ? "Limit Reached" : `${pct}% of Limit`}
                    </span>
                  </div>

                  <div className="mt-3 h-3 border border-[#09090b] bg-[#f5f6f2]">
                    <div
                      className={`h-full ${
                        p.isOverLimit ? "bg-red-600" : "bg-[#b3fc00]"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-zinc-700">
                    <span>
                      HOLDING:{" "}
                      <strong className="text-zinc-950">
                        ₹{p.codCashInHand.toLocaleString("en-IN")}
                      </strong>{" "}
                      / ₹{p.codCashLimit.toLocaleString("en-IN")}
                    </span>
                    <span>
                      PENDING VERIFY:{" "}
                      <strong className="text-amber-700">
                        ₹{p.pendingSubmitted.toLocaleString("en-IN")}
                      </strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Remittance Form + Settlement History */}
          <div className="grid gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleSubmitRemittance}
              className="space-y-4 border border-[#09090b] bg-white p-6 lg:col-span-5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-3.5">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
                    <ArrowUpRight className="h-4 w-4 stroke-[2.5]" />
                  </span>
                  <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                    Submit COD Handover
                  </h2>
                </div>

                {selectedProfile && selectedProfile.availableToSubmit > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setAmount(String(selectedProfile.availableToSubmit))
                    }
                    className="border border-[#09090b] bg-[#f7ffe6] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#b3fc00]"
                  >
                    Full ₹
                    {selectedProfile.availableToSubmit.toLocaleString("en-IN")}
                  </button>
                )}
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Select Store *
                </label>
                <AnimatedDropdown
                  options={storeOptions}
                  value={profileId}
                  onChange={setProfileId}
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Remittance Method *
                </label>
                <AnimatedDropdown
                  options={METHOD_OPTIONS}
                  value={method}
                  onChange={setMethod}
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Amount Handed Over (₹) *
                </label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  max={selectedProfile?.availableToSubmit || undefined}
                  required
                  disabled={!selectedProfile || selectedProfile.availableToSubmit <= 0}
                  value={amount}
                  onWheel={(e) => e.currentTarget.blur()}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Enter amount"
                  className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-sm font-bold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00] disabled:bg-zinc-100"
                />
                {method === "wallet_offset" && selectedProfile && (
                  <p className="mt-1 font-mono text-[10px] font-semibold text-[#364c00]">
                    Available delivery wallet for offset: ₹
                    {selectedProfile.walletBalance.toLocaleString("en-IN")}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  UTR / Receipt Reference{" "}
                  {method === "upi_transfer" || method === "bank_deposit"
                    ? "*"
                    : "(Optional)"}
                </label>
                <input
                  type="text"
                  required={
                    method === "upi_transfer" || method === "bank_deposit"
                  }
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="e.g., UPI/4239019823 or Counter Slip #12"
                  className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., Handed cash to store manager at 6 PM"
                  className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>

              <button
                type="submit"
                disabled={
                  submitting ||
                  !selectedProfile ||
                  selectedProfile.availableToSubmit <= 0
                }
                className="flex w-full items-center justify-center gap-2 border border-[#09090b] bg-[#b3fc00] px-4 py-3 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-45 disabled:shadow-none"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Submit for Store Verification
              </button>
            </form>

            {/* Settlement History */}
            <div className="border border-[#09090b] bg-white lg:col-span-7">
              <div className="border-b-2 border-[#b3fc00] bg-[#09090b] px-6 py-4 text-white">
                <h2 className="font-mono text-xs font-extrabold uppercase tracking-[0.16em] text-[#b3fc00]">
                  COD Remittance History ({settlements.length})
                </h2>
              </div>

              {settlements.length === 0 ? (
                <p className="p-10 text-center text-xs font-semibold text-zinc-500">
                  No COD cash handovers recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-zinc-200">
                  {settlements.map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 text-xs hover:bg-[#f7ffe6]/50"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[11px] font-extrabold text-zinc-950">
                            {s.settlementNumber}
                          </span>
                          <span
                            className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                              STATUS_STYLE[s.status]
                            }`}
                          >
                            {s.status}
                          </span>
                        </div>
                        <p className="mt-1.5 text-zinc-700">
                          <strong className="text-zinc-950">
                            {s.businessName}
                          </strong>{" "}
                          · {s.method.replace(/_/g, " ")} ·{" "}
                          <span className="font-mono">
                            {new Date(s.createdAt).toLocaleString("en-IN")}
                          </span>
                        </p>
                        {s.referenceNumber && (
                          <p className="mt-0.5 font-mono text-[11px] font-bold text-[#364c00]">
                            Ref: {s.referenceNumber}
                          </p>
                        )}
                        {s.rejectionReason && (
                          <p className="mt-1 font-semibold text-red-600">
                            Rejected: {s.rejectionReason}
                          </p>
                        )}
                      </div>
                      <span className="font-mono text-base font-extrabold text-zinc-950">
                        ₹{s.amount.toLocaleString("en-IN")}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Recent COD Drops */}
          {recentCodOrders.length > 0 && (
            <div className="border border-[#09090b] bg-white">
              <div className="flex items-center gap-2 border-b border-[#09090b] bg-[#f5f6f2] px-5 py-3.5">
                <ReceiptText className="h-4 w-4 text-[#486500]" />
                <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                  Recent Delivered COD Orders ({recentCodOrders.length})
                </h2>
              </div>
              <div className="divide-y divide-zinc-200">
                {recentCodOrders.map((o) => (
                  <div
                    key={o.id}
                    className="flex items-center justify-between gap-3 px-5 py-3 text-xs"
                  >
                    <div>
                      <span className="font-mono font-extrabold text-zinc-950">
                        {o.orderNumber}
                      </span>
                      <span className="ml-2 text-zinc-600">
                        {o.businessName}
                      </span>
                    </div>
                    <div className="text-right font-mono">
                      <span className="font-extrabold text-zinc-950">
                        ₹{o.codAmount.toLocaleString("en-IN")}
                      </span>
                      {o.deliveredAt && (
                        <span className="ml-3 text-[10px] text-zinc-500">
                          {new Date(o.deliveredAt).toLocaleDateString("en-IN")}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
