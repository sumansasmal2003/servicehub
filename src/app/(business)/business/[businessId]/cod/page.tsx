"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Clock,
  Loader2,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface BusinessCodRider {
  profileId: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  vehicleNumber: string;
  approvalStatus: string;
  availabilityStatus: string;
  codCashInHand: number;
  codCashLimit: number;
  pendingVerificationAmount: number;
  pendingVerificationCount: number;
  walletBalance: number;
  totalCodCollected: number;
  totalCodRemitted: number;
  lastCodRemittedAt: string | null;
  isOverLimit: boolean;
}

interface BusinessCodSettlement {
  id: string;
  settlementNumber: string;
  riderName: string;
  riderPhone: string;
  amount: number;
  method: string;
  referenceNumber: string;
  notes: string;
  status: "submitted" | "verified" | "rejected";
  initiatedBy: "delivery_partner" | "business_owner";
  verifiedByName: string | null;
  verifiedAt: string | null;
  rejectionReason: string;
  cashBalanceBefore: number;
  cashBalanceAfter: number | null;
  createdAt: string;
}

const STATUS_FILTER: DropdownOption[] = [
  { value: "all", label: "All Remittances" },
  { value: "submitted", label: "Awaiting Verification" },
  { value: "verified", label: "Verified & Cleared" },
  { value: "rejected", label: "Rejected" },
];

const HANDOVER_METHODS: DropdownOption[] = [
  { value: "cash_handover", label: "Cash Received at Counter" },
  { value: "upi_transfer", label: "UPI Transfer Received" },
  { value: "bank_deposit", label: "Bank Deposit Received" },
  { value: "wallet_offset", label: "Deduct from Rider Wallet" },
];

const STATUS_BADGE: Record<string, string> = {
  submitted: "border-amber-600 bg-amber-50 text-amber-900",
  verified: "border-[#09090b] bg-[#b3fc00] text-[#09090b]",
  rejected: "border-red-600 bg-red-50 text-red-700",
};

export default function BusinessCodReconciliationPage() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;

  const [statusFilter, setStatusFilter] = useState("all");
  const [summary, setSummary] = useState({
    totalCashWithRiders: 0,
    pendingVerificationAmount: 0,
    pendingVerificationCount: 0,
    totalCodCollected: 0,
    totalCodRemitted: 0,
    ridersOverLimitCount: 0,
  });
  const [riders, setRiders] = useState<BusinessCodRider[]>([]);
  const [settlements, setSettlements] = useState<BusinessCodSettlement[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Direct Counter Handover Form
  const [selectedRiderId, setSelectedRiderId] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash_handover");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [notes, setNotes] = useState("");

  // Per-rider COD limit drafts
  const [limitDrafts, setLimitDrafts] = useState<Record<string, string>>({});

  // Reject settlement prompt
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/cod?status=${statusFilter}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not load COD reconciliation console.");
        return;
      }
      setSummary(json.data.summary);
      const riderList: BusinessCodRider[] = json.data.riders || [];
      setRiders(riderList);
      setSettlements(json.data.settlements || []);

      if (riderList.length > 0) {
        setSelectedRiderId((prev) => prev || riderList[0].profileId);
      }
    } catch {
      setError("Network error while loading COD data.");
    } finally {
      setLoading(false);
    }
  }, [businessId, statusFilter]);

  useEffect(() => {
    if (businessId) loadData();
  }, [businessId, loadData]);

  const riderOptions: DropdownOption[] = riders.map((r) => ({
    value: r.profileId,
    label: r.name,
    badge: `₹${r.codCashInHand.toLocaleString("en-IN")} due`,
  }));

  const selectedRider =
    riders.find((r) => r.profileId === selectedRiderId) ?? null;

  async function handleRecordCounterReceipt(e: FormEvent) {
    e.preventDefault();
    if (!selectedRiderId) return;
    setBusyKey("direct");
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/business/${businessId}/cod`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: selectedRiderId,
          amount: Number(amount),
          method,
          referenceNumber,
          notes,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not record cash receipt.");
        return;
      }
      setNotice(json.data.message);
      setAmount("");
      setReferenceNumber("");
      setNotes("");
      await loadData();
    } catch {
      setError("Network error while recording counter cash receipt.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleUpdateLimit(profileId: string) {
    const raw = limitDrafts[profileId];
    if (raw === undefined || raw.trim() === "") return;
    setBusyKey(`limit-${profileId}`);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/business/${businessId}/cod`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId,
          codCashLimit: Number(raw),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update COD holding limit.");
        return;
      }
      setNotice(json.data.message);
      await loadData();
    } catch {
      setError("Network error while updating rider COD limit.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSettlementDecision(
    settlementId: string,
    action: "verify" | "reject"
  ) {
    setBusyKey(`settle-${settlementId}`);
    setError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/cod/${settlementId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            rejectionReason: action === "reject" ? rejectReason.trim() : "",
          }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update settlement.");
        return;
      }
      setNotice(json.data.message);
      setRejectingId(null);
      setRejectReason("");
      await loadData();
    } catch {
      setError("Network error while processing COD settlement.");
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            FLEET CASH DESK
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            COD Cash Reconciliation
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Reconcile cash collected by your delivery partners, verify counter
            handovers, and enforce per-rider COD holding limits.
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

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Cash With Riders
            </p>
            <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
              <Banknote className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-[#b3fc00]">
            ₹{summary.totalCashWithRiders.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 font-mono text-[10px] text-zinc-400">
            {summary.ridersOverLimitCount} rider
            {summary.ridersOverLimitCount === 1 ? "" : "s"} at/over limit
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Pending Verification
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-amber-600 bg-amber-50 text-amber-800">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-amber-700">
            ₹{summary.pendingVerificationAmount.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {summary.pendingVerificationCount} submission
            {summary.pendingVerificationCount === 1 ? "" : "s"} waiting
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Total COD Collected
          </p>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            ₹{summary.totalCodCollected.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Verified &amp; Banked
          </p>
          <p className="mt-3 font-mono text-3xl font-extrabold text-[#364c00]">
            ₹{summary.totalCodRemitted.toLocaleString("en-IN")}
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
          Loading rider cash balances...
        </div>
      ) : (
        <>
          {/* Rider Cash-in-Hand Table & Limits */}
          <div className="overflow-hidden border border-[#09090b] bg-white">
            <div className="flex items-center justify-between border-b-2 border-[#b3fc00] bg-[#09090b] px-5 py-4 text-white">
              <h2 className="flex items-center gap-2 font-mono text-xs font-extrabold uppercase tracking-[0.16em] text-[#b3fc00]">
                <SlidersHorizontal className="h-4 w-4" />
                Rider Cash Balances &amp; Limits ({riders.length})
              </h2>
            </div>

            {riders.length === 0 ? (
              <p className="p-10 text-center text-xs font-semibold text-zinc-500">
                No approved delivery partners in your fleet yet.
              </p>
            ) : (
              <div className="divide-y divide-zinc-200">
                {riders.map((r) => {
                  const limitDraft =
                    limitDrafts[r.profileId] ?? String(r.codCashLimit);
                  const pct =
                    r.codCashLimit > 0
                      ? Math.min(
                          100,
                          Math.round((r.codCashInHand / r.codCashLimit) * 100)
                        )
                      : 0;

                  return (
                    <div
                      key={r.profileId}
                      className="flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold text-zinc-950">
                            {r.name}
                          </span>
                          {r.isOverLimit && (
                            <span className="inline-flex items-center gap-1 border border-red-600 bg-red-600 px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-white">
                              <AlertTriangle className="h-3 w-3" />
                              COD Blocked (Limit)
                            </span>
                          )}
                          <span className="font-mono text-[11px] text-zinc-500">
                            {r.phone}
                            {r.vehicleNumber ? ` · ${r.vehicleNumber}` : ""}
                          </span>
                        </div>

                        <div className="mt-2.5 flex max-w-md items-center gap-3">
                          <div className="h-2.5 flex-1 border border-[#09090b] bg-[#f5f6f2]">
                            <div
                              className={`h-full ${
                                r.isOverLimit ? "bg-red-600" : "bg-[#b3fc00]"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-mono text-[11px] font-extrabold text-zinc-900">
                            ₹{r.codCashInHand.toLocaleString("en-IN")} / ₹
                            {r.codCashLimit.toLocaleString("en-IN")}
                          </span>
                        </div>

                        <p className="mt-1.5 font-mono text-[10px] text-zinc-500">
                          COLLECTED: ₹{r.totalCodCollected.toLocaleString("en-IN")}{" "}
                          · REMITTED: ₹{r.totalCodRemitted.toLocaleString("en-IN")}{" "}
                          · WALLET: ₹{r.walletBalance.toLocaleString("en-IN")}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          max={500000}
                          value={limitDraft}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) =>
                            setLimitDrafts((prev) => ({
                              ...prev,
                              [r.profileId]: e.target.value,
                            }))
                          }
                          aria-label={`COD limit for ${r.name}`}
                          className="w-28 border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                        />
                        <button
                          type="button"
                          disabled={busyKey === `limit-${r.profileId}`}
                          onClick={() => handleUpdateLimit(r.profileId)}
                          className="border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-zinc-950 hover:bg-[#b3fc00] disabled:opacity-50"
                        >
                          Save Limit
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Direct Counter Receipt + Settlement Verification Queue */}
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Record Counter Cash Handover */}
            <form
              onSubmit={handleRecordCounterReceipt}
              className="space-y-4 border border-[#09090b] bg-white p-6 lg:col-span-5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-3.5">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
                    <Plus className="h-4 w-4 stroke-[2.5]" />
                  </span>
                  <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                    Record Counter Handover
                  </h2>
                </div>

                {selectedRider && selectedRider.codCashInHand > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setAmount(String(selectedRider.codCashInHand))
                    }
                    className="border border-[#09090b] bg-[#f7ffe6] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#b3fc00]"
                  >
                    Clear ₹{selectedRider.codCashInHand.toLocaleString("en-IN")}
                  </button>
                )}
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Delivery Partner *
                </label>
                <AnimatedDropdown
                  options={riderOptions}
                  value={selectedRiderId}
                  onChange={setSelectedRiderId}
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Receipt Method *
                </label>
                <AnimatedDropdown
                  options={HANDOVER_METHODS}
                  value={method}
                  onChange={setMethod}
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Amount Received (₹) *
                </label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  max={selectedRider?.codCashInHand || undefined}
                  required
                  disabled={!selectedRider || selectedRider.codCashInHand <= 0}
                  value={amount}
                  onWheel={(e) => e.currentTarget.blur()}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Enter cash received"
                  className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-sm font-bold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00] disabled:bg-zinc-100"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Reference / Slip No. (Optional)
                </label>
                <input
                  type="text"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="UTR or counter register #"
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
                  placeholder="Verified cash count at closing"
                  className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>

              <button
                type="submit"
                disabled={
                  busyKey === "direct" ||
                  !selectedRider ||
                  selectedRider.codCashInHand <= 0
                }
                className="flex w-full items-center justify-center gap-2 border border-[#09090b] bg-[#b3fc00] px-4 py-3 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-45 disabled:shadow-none"
              >
                {busyKey === "direct" && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Record &amp; Clear COD Balance
              </button>
            </form>

            {/* Verification Queue */}
            <div className="border border-[#09090b] bg-white lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#09090b] bg-[#f5f6f2] px-5 py-3.5">
                <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                  Settlement Queue ({settlements.length})
                </h2>
                <div className="w-52">
                  <AnimatedDropdown
                    options={STATUS_FILTER}
                    value={statusFilter}
                    onChange={setStatusFilter}
                  />
                </div>
              </div>

              {settlements.length === 0 ? (
                <p className="p-10 text-center text-xs font-semibold text-zinc-500">
                  No COD remittances match this filter.
                </p>
              ) : (
                <div className="divide-y divide-zinc-200">
                  {settlements.map((s) => {
                    const isBusy = busyKey === `settle-${s.id}`;
                    const isRejecting = rejectingId === s.id;

                    return (
                      <div key={s.id} className="p-5 text-xs">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[11px] font-extrabold text-zinc-950">
                                {s.settlementNumber}
                              </span>
                              <span
                                className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                                  STATUS_BADGE[s.status]
                                }`}
                              >
                                {s.status}
                              </span>
                              <span className="border border-zinc-300 bg-white px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-zinc-600">
                                {s.method.replace(/_/g, " ")}
                              </span>
                            </div>

                            <p className="mt-2 font-extrabold text-zinc-950">
                              {s.riderName}{" "}
                              <span className="font-mono font-normal text-zinc-500">
                                ({s.riderPhone})
                              </span>
                            </p>
                            <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                              {new Date(s.createdAt).toLocaleString("en-IN")}
                              {s.referenceNumber
                                ? ` · Ref: ${s.referenceNumber}`
                                : ""}
                            </p>
                            {s.notes && (
                              <p className="mt-1 text-zinc-700">{s.notes}</p>
                            )}
                            {s.rejectionReason && (
                              <p className="mt-1 font-semibold text-red-600">
                                Rejected: {s.rejectionReason}
                              </p>
                            )}
                          </div>

                          <div className="text-right">
                            <p className="font-mono text-lg font-extrabold text-zinc-950">
                              ₹{s.amount.toLocaleString("en-IN")}
                            </p>
                            {s.cashBalanceAfter !== null && (
                              <p className="font-mono text-[10px] text-zinc-500">
                                After: ₹
                                {s.cashBalanceAfter.toLocaleString("en-IN")}
                              </p>
                            )}
                          </div>
                        </div>

                        {s.status === "submitted" &&
                          (isRejecting ? (
                            <div className="mt-3.5 border-2 border-red-600 bg-red-50 p-3">
                              <input
                                type="text"
                                value={rejectReason}
                                onChange={(e) =>
                                  setRejectReason(e.target.value)
                                }
                                placeholder="Reason for rejecting (e.g., cash count mismatch / UTR not received)..."
                                className="w-full border border-red-400 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none"
                              />
                              <div className="mt-2.5 flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectingId(null);
                                    setRejectReason("");
                                  }}
                                  className="border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[10px] font-bold uppercase text-zinc-900"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    isBusy || rejectReason.trim().length < 4
                                  }
                                  onClick={() =>
                                    handleSettlementDecision(s.id, "reject")
                                  }
                                  className="border border-red-700 bg-red-600 px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-white disabled:opacity-55"
                                >
                                  Confirm Reject
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="mt-3.5 flex justify-end gap-2 border-t border-zinc-200 pt-3">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setRejectingId(s.id);
                                  setRejectReason("");
                                }}
                                className="inline-flex items-center gap-1 border border-red-600 bg-white px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-red-600 hover:bg-red-50"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Reject
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  handleSettlementDecision(s.id, "verify")
                                }
                                className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                              >
                                {isBusy ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                )}
                                Verify &amp; Clear Cash
                              </button>
                            </div>
                          ))}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
