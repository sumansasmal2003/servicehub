"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Gavel,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface AdminDisputeItem {
  id: string;
  disputeNumber: string;
  targetType: "order" | "booking";
  referenceNumber: string;
  customerName: string;
  customerEmail: string;
  businessName: string;
  category: string;
  reason: string;
  originalPaidAmount: number;
  requestedRefundAmount: number;
  approvedRefundAmount: number;
  referralCreditRestored: number;
  gatewayRefundId: string;
  refundChannel: string;
  creditNoteId: string | null;
  creditNoteNumber: string;
  status: string;
  businessResponse: string;
  adminResolutionNote: string;
  createdAt: string;
}

const STATUS_OPTIONS: DropdownOption[] = [
  { value: "pending", label: "Action Needed (Open / Review)" },
  { value: "all", label: "All Disputes" },
  { value: "resolved_refunded", label: "Full Refunds" },
  { value: "resolved_partial", label: "Partial Refunds" },
  { value: "rejected", label: "Rejected" },
];

export default function AdminDisputesPage() {
  const [statusFilter, setStatusFilter] = useState("pending");
  const [summary, setSummary] = useState({
    totalDisputes: 0,
    openCount: 0,
    totalRefunded: 0,
    totalCreditsRestored: 0,
    creditNotesCount: 0,
  });
  const [disputes, setDisputes] = useState<AdminDisputeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Arbitration Modal
  const [active, setActive] = useState<AdminDisputeItem | null>(null);
  const [decision, setDecision] = useState<
    "approve_full" | "approve_partial" | "reject"
  >("approve_full");
  const [partialAmount, setPartialAmount] = useState("");
  const [restoreCredits, setRestoreCredits] = useState(true);
  const [issueCreditNote, setIssueCreditNote] = useState(true);
  const [resolutionNote, setResolutionNote] = useState("");
  const [resolving, setResolving] = useState(false);

  const loadDisputes = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `/api/v1/admin/disputes?status=${encodeURIComponent(statusFilter)}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load disputes.");
        return;
      }
      setSummary(json.data.summary);
      setDisputes(json.data.disputes || []);
    } catch {
      setError("Network error while loading disputes.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadDisputes();
  }, [loadDisputes]);

  function openModal(d: AdminDisputeItem) {
    setActive(d);
    setDecision("approve_full");
    setPartialAmount(String(d.requestedRefundAmount || d.originalPaidAmount));
    setRestoreCredits(true);
    setIssueCreditNote(true);
    setResolutionNote("");
    setError("");
  }

  async function handleResolve(e: FormEvent) {
    e.preventDefault();
    if (!active || resolving) return;
    setResolving(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/v1/admin/disputes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disputeId: active.id,
          decision,
          approvedRefundAmount:
            decision === "approve_partial" ? Number(partialAmount || 0) : undefined,
          restoreCredits,
          issueGstCreditNote: issueCreditNote,
          adminResolutionNote: resolutionNote.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Resolution failed.");
        return;
      }
      setNotice(json.data.message);
      setActive(null);
      await loadDisputes();
    } finally {
      setResolving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            DISPUTE ARBITRATION &amp; GST CREDIT NOTES
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Disputes, Razorpay Refunds &amp; CDNR/CDNUR
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Arbitrate buyer claims, execute Razorpay refunds, restore spent
            referral credits, and auto-issue Section 34 GST Credit Notes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-60">
            <AnimatedDropdown
              options={STATUS_OPTIONS}
              value={statusFilter}
              onChange={setStatusFilter}
            />
          </div>
          <button
            type="button"
            onClick={loadDisputes}
            className="inline-flex h-10 items-center gap-1.5 border border-[#09090b] bg-white px-3.5 font-mono text-xs font-bold uppercase text-zinc-950 hover:bg-[#f7ffe6]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
          <p className="font-mono text-[10px] font-bold uppercase text-zinc-400">
            Open Queue
          </p>
          <p className="mt-2 font-mono text-3xl font-extrabold text-[#b3fc00]">
            {summary.openCount}
          </p>
          <p className="mt-1 font-mono text-[10px] text-zinc-400">
            of {summary.totalDisputes} total disputes
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <p className="font-mono text-[10px] font-bold uppercase text-zinc-500">
            Total Refunded
          </p>
          <p className="mt-2 font-mono text-2xl font-extrabold text-zinc-950">
            ₹{summary.totalRefunded.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <p className="font-mono text-[10px] font-bold uppercase text-zinc-500">
            Referral Credits Restored
          </p>
          <p className="mt-2 font-mono text-2xl font-extrabold text-[#364c00]">
            ₹{summary.totalCreditsRestored.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <p className="font-mono text-[10px] font-bold uppercase text-zinc-500">
            GST Credit Notes Issued
          </p>
          <p className="mt-2 font-mono text-2xl font-extrabold text-zinc-950">
            {summary.creditNotesCount}
          </p>
        </div>
      </div>

      {notice && (
        <div className="flex items-start gap-2.5 border border-[#09090b] bg-[#f7ffe6] p-3.5 text-xs font-semibold text-[#121900]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#486500]" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 border border-red-600 bg-red-50 p-3.5 text-xs font-semibold text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Disputes Table / Cards */}
      <div className="border border-[#09090b] bg-white">
        {loading ? (
          <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase text-zinc-600">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading dispute queue...
          </div>
        ) : disputes.length === 0 ? (
          <p className="p-12 text-center text-xs text-zinc-500">
            No disputes match this filter.
          </p>
        ) : (
          <div className="divide-y divide-zinc-200">
            {disputes.map((d) => {
              const isOpen = [
                "open",
                "business_responded",
                "under_review",
              ].includes(d.status);

              return (
                <div
                  key={d.id}
                  className="flex flex-wrap items-start justify-between gap-4 p-5 text-xs hover:bg-[#f7ffe6]"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#b3fc00]">
                        {d.disputeNumber}
                      </span>
                      <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[10px] font-bold">
                        {d.referenceNumber}
                      </span>
                      <span className="border border-amber-600 bg-amber-50 px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-amber-900">
                        {d.status.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="text-sm font-extrabold text-zinc-950">
                      {d.customerName} vs {d.businessName} ·{" "}
                      {d.category.replace(/_/g, " ")}
                    </p>
                    <p className="text-zinc-700">
                      <strong>Claim:</strong> {d.reason}
                    </p>
                    {d.businessResponse && (
                      <p className="text-zinc-600">
                        <strong>Seller:</strong> {d.businessResponse}
                      </p>
                    )}
                    {d.adminResolutionNote && (
                      <p className="font-semibold text-[#364c00]">
                        <strong>Resolution:</strong> {d.adminResolutionNote}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-2 font-mono">
                    <div className="text-right">
                      <p className="text-[10px] text-zinc-500">
                        Paid: ₹{d.originalPaidAmount.toLocaleString("en-IN")} ·
                        Claim: ₹{d.requestedRefundAmount.toLocaleString("en-IN")}
                      </p>
                      {d.approvedRefundAmount > 0 && (
                        <p className="text-sm font-extrabold text-[#364c00]">
                          Refunded: ₹
                          {d.approvedRefundAmount.toLocaleString("en-IN")}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {isOpen && (
                        <button
                          type="button"
                          onClick={() => openModal(d)}
                          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-1.5 text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                        >
                          <Gavel className="h-3.5 w-3.5" />
                          Arbitrate &amp; Refund
                        </button>
                      )}
                      {d.creditNoteId && (
                        <a
                          href={`/api/v1/documents/credit-note/${d.creditNoteId}/pdf`}
                          className="inline-flex items-center gap-1 border border-[#09090b] bg-[#09090b] px-3 py-1.5 text-[10px] font-extrabold uppercase text-[#b3fc00]"
                        >
                          <Download className="h-3 w-3" />
                          {d.creditNoteNumber}
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Arbitration Modal */}
      <AnimatePresence>
        {active && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !resolving && setActive(null)}
              className="fixed inset-0 bg-zinc-950/75"
            />
            <motion.form
              onSubmit={handleResolve}
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              className="relative z-10 w-full max-w-lg border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#b3fc00]"
            >
              <div className="flex items-center justify-between border-b-2 border-[#b3fc00] bg-[#09090b] px-5 py-4 text-white">
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase text-[#b3fc00]">
                    DISPUTE RESOLUTION
                  </p>
                  <h2 className="text-base font-extrabold">
                    {active.disputeNumber} · {active.referenceNumber}
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={resolving}
                  onClick={() => setActive(null)}
                  className="border border-zinc-700 p-1.5 text-zinc-300 hover:bg-[#b3fc00] hover:text-[#09090b]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-4 p-5 text-xs">
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { key: "approve_full", label: "Full Refund" },
                      { key: "approve_partial", label: "Partial Refund" },
                      { key: "reject", label: "Reject Claim" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setDecision(opt.key)}
                      className={`border py-2.5 font-mono text-[10px] font-extrabold uppercase ${
                        decision === opt.key
                          ? "border-2 border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                          : "border-zinc-300 bg-white text-zinc-700"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {decision === "approve_partial" && (
                  <div>
                    <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                      Approved Refund Amount (Max ₹{active.originalPaidAmount})
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={active.originalPaidAmount}
                      step="any"
                      required
                      value={partialAmount}
                      onChange={(e) => setPartialAmount(e.target.value)}
                      className="w-full border border-[#09090b] px-3 py-2 font-mono text-sm font-extrabold"
                    />
                  </div>
                )}

                {decision !== "reject" && (
                  <div className="space-y-2 border border-zinc-200 bg-[#f5f6f2] p-3">
                    <label className="flex cursor-pointer items-center gap-2 font-semibold text-zinc-900">
                      <input
                        type="checkbox"
                        checked={restoreCredits}
                        onChange={(e) => setRestoreCredits(e.target.checked)}
                        className="h-4 w-4 accent-[#09090b]"
                      />
                      Restore spent referral credits to customer wallet
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 font-semibold text-zinc-900">
                      <input
                        type="checkbox"
                        checked={issueCreditNote}
                        onChange={(e) => setIssueCreditNote(e.target.checked)}
                        className="h-4 w-4 accent-[#09090b]"
                      />
                      Issue Section 34 GST Credit Note (CDNR/CDNUR) &amp; email
                      PDF
                    </label>
                  </div>
                )}

                <div>
                  <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                    Resolution Note *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={resolutionNote}
                    onChange={(e) => setResolutionNote(e.target.value)}
                    placeholder="Document the decision and reason for audit & Credit Note..."
                    className="w-full border border-zinc-300 px-3 py-2 text-xs focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-zinc-200 bg-[#f5f6f2] px-5 py-3.5">
                <button
                  type="button"
                  disabled={resolving}
                  onClick={() => setActive(null)}
                  className="border border-[#09090b] bg-white px-4 py-2 font-mono text-[11px] font-bold uppercase"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resolving}
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                >
                  {resolving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Confirm Resolution
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
