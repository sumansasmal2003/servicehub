"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface CustomerDisputeItem {
  id: string;
  disputeNumber: string;
  targetType: "order" | "booking";
  referenceNumber: string;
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

interface EligibleTarget {
  targetType: "order" | "booking";
  targetId: string;
  label: string;
  maxAmount: number;
}

const CATEGORY_OPTIONS: DropdownOption[] = [
  { value: "poor_service", label: "Incomplete / Poor Service Quality" },
  { value: "damaged_item", label: "Damaged or Defective Part" },
  { value: "missing_item", label: "Missing Item in Delivery" },
  { value: "no_show", label: "Technician / Delivery No-Show" },
  { value: "overcharged", label: "Billing / Overcharge Discrepancy" },
  { value: "other", label: "Other Issue" },
];

export default function CustomerDisputesPage() {
  const [disputes, setDisputes] = useState<CustomerDisputeItem[]>([]);
  const [targets, setTargets] = useState<EligibleTarget[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [selectedKey, setSelectedKey] = useState("");
  const [category, setCategory] = useState("poor_service");
  const [requestedAmount, setRequestedAmount] = useState("");
  const [reason, setReason] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/v1/customer/disputes", {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not load disputes.");
        return;
      }
      setDisputes(json.data.disputes || []);
      const tList: EligibleTarget[] = json.data.eligibleTargets || [];
      setTargets(tList);
      if (tList.length > 0) {
        setSelectedKey((prev) => {
          if (prev) return prev;
          setRequestedAmount(String(tList[0].maxAmount));
          return `${tList[0].targetType}::${tList[0].targetId}`;
        });
      }
    } catch {
      setError("Network error while loading disputes.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const targetOptions: DropdownOption[] = targets.map((t) => ({
    value: `${t.targetType}::${t.targetId}`,
    label: t.label,
  }));

  function handleSelectTarget(key: string) {
    setSelectedKey(key);
    const match = targets.find(
      (t) => `${t.targetType}::${t.targetId}` === key
    );
    if (match) setRequestedAmount(String(match.maxAmount));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedKey || submitting) return;
    const [targetType, targetId] = selectedKey.split("::");

    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/v1/customer/disputes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType,
          targetId,
          category,
          requestedRefundAmount: Number(requestedAmount || 0),
          reason: reason.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not submit dispute.");
        return;
      }
      setNotice(json.data.message);
      setReason("");
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            BUYER PROTECTION &amp; REFUNDS
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Disputes, Refunds &amp; Credit Notes
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Report issues on orders or service bookings, track Razorpay refunds
            and restored referral credits, and download GST Credit Note PDFs.
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          className="inline-flex h-10 items-center gap-1.5 border border-[#09090b] bg-white px-3.5 font-mono text-xs font-bold uppercase text-zinc-950 hover:bg-[#f7ffe6]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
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

      {/* Raise Dispute Form */}
      <form
        onSubmit={handleSubmit}
        className="border border-[#09090b] bg-white p-6"
      >
        <div className="mb-4 flex items-center gap-2.5 border-b border-zinc-200 pb-3">
          <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
            <Plus className="h-4 w-4 stroke-[2.5]" />
          </span>
          <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
            Raise Refund / Service Dispute
          </h2>
        </div>

        {targets.length === 0 ? (
          <p className="text-xs text-zinc-600">
            You do not have any orders or bookings eligible for a dispute yet.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                  Order or Booking *
                </label>
                <AnimatedDropdown
                  options={targetOptions}
                  value={selectedKey}
                  onChange={handleSelectTarget}
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                  Issue Category *
                </label>
                <AnimatedDropdown
                  options={CATEGORY_OPTIONS}
                  value={category}
                  onChange={setCategory}
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                  Requested Refund (₹) *
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  required
                  value={requestedAmount}
                  onChange={(e) => setRequestedAmount(e.target.value)}
                  className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-bold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                Describe What Went Wrong *
              </label>
              <textarea
                rows={3}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Share clear details (e.g., unit still leaking after service, damaged item received)..."
                className="w-full border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-5 py-2.5 font-mono text-xs font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Submit Dispute Ticket
              </button>
            </div>
          </div>
        )}
      </form>

      {/* Disputes List */}
      {loading ? (
        <div className="flex items-center justify-center py-16 font-mono text-xs font-bold uppercase text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading disputes...
        </div>
      ) : disputes.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
          <ShieldAlert className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
          <p className="text-sm font-extrabold text-zinc-950">
            No disputes filed
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {disputes.map((d) => (
            <div
              key={d.id}
              className="border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b]"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#b3fc00]">
                      {d.disputeNumber}
                    </span>
                    <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                      {d.referenceNumber}
                    </span>
                    <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#121900]">
                      {d.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-extrabold text-zinc-950">
                    {d.businessName} · {d.category.replace(/_/g, " ")}
                  </p>
                  <p className="mt-1 text-xs text-zinc-700">{d.reason}</p>
                </div>

                <div className="text-right font-mono">
                  <p className="text-[10px] uppercase text-zinc-500">
                    Requested: ₹{d.requestedRefundAmount.toLocaleString("en-IN")}
                  </p>
                  {d.approvedRefundAmount > 0 && (
                    <p className="mt-0.5 text-base font-extrabold text-[#364c00]">
                      Refunded: ₹{d.approvedRefundAmount.toLocaleString("en-IN")}
                    </p>
                  )}
                  {d.referralCreditRestored > 0 && (
                    <p className="text-[10px] font-bold text-[#486500]">
                      +₹{d.referralCreditRestored} Credits Restored
                    </p>
                  )}
                </div>
              </div>

              {d.businessResponse && (
                <div className="mt-3 border-l-2 border-zinc-400 bg-[#f5f6f2] px-3 py-2 text-xs text-zinc-700">
                  <strong className="font-mono text-[10px] uppercase text-zinc-900">
                    Seller Response:
                  </strong>{" "}
                  {d.businessResponse}
                </div>
              )}

              {d.adminResolutionNote && (
                <div className="mt-2 border-l-2 border-[#09090b] bg-[#f7ffe6] px-3 py-2 text-xs text-[#121900]">
                  <strong className="font-mono text-[10px] uppercase">
                    Resolution:
                  </strong>{" "}
                  {d.adminResolutionNote}
                  {d.gatewayRefundId ? ` (Ref: ${d.gatewayRefundId})` : ""}
                </div>
              )}

              {d.creditNoteId && (
                <div className="mt-3 flex justify-end border-t border-zinc-200 pt-3">
                  <a
                    href={`/api/v1/documents/credit-note/${d.creditNoteId}/pdf`}
                    className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-3.5 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#b3fc00] hover:bg-zinc-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download GST Credit Note ({d.creditNoteNumber})
                  </a>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
