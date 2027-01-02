"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  MessageSquareReply,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";

interface BusinessDisputeItem {
  id: string;
  disputeNumber: string;
  targetType: "order" | "booking";
  referenceNumber: string;
  customerName: string;
  customerPhone: string;
  category: string;
  reason: string;
  originalPaidAmount: number;
  requestedRefundAmount: number;
  approvedRefundAmount: number;
  creditNoteId: string | null;
  creditNoteNumber: string;
  status: string;
  businessResponse: string;
  adminResolutionNote: string;
  createdAt: string;
}

function BusinessDisputesContent() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;

  const [disputes, setDisputes] = useState<BusinessDisputeItem[]>([]);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadDisputes = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/v1/business/${businessId}/disputes`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not load disputes.");
        return;
      }
      setDisputes(json.data.disputes || []);
    } catch {
      setError("Network error while loading disputes.");
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    if (businessId) loadDisputes();
  }, [businessId, loadDisputes]);

  async function handleRespond(disputeId: string) {
    const responseText = (replyDrafts[disputeId] || "").trim();
    if (responseText.length < 8) {
      setError("Enter at least 8 characters explaining your side.");
      return;
    }
    setBusyId(disputeId);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/business/${businessId}/disputes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disputeId,
          businessResponse: responseText,
          escalateToAdmin: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to send response.");
        return;
      }
      setNotice(json.data.message);
      await loadDisputes();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            RESOLUTION &amp; CREDIT NOTES
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Customer Disputes &amp; GST Credit Notes
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Respond to refund claims and download issued GST Credit Notes
            (auto-synced with your monthly GSTR-1 CDNR/CDNUR workbook).
          </p>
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
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading disputes...
        </div>
      ) : disputes.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
          <ShieldAlert className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
          <p className="text-sm font-extrabold text-zinc-950">
            Zero customer disputes — great job!
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {disputes.map((d) => {
            const isClosed = [
              "resolved_refunded",
              "resolved_partial",
              "rejected",
            ].includes(d.status);

            return (
              <div
                key={d.id}
                className="border border-[#09090b] bg-white p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#b3fc00]">
                        {d.disputeNumber}
                      </span>
                      <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[10px] font-bold">
                        {d.referenceNumber}
                      </span>
                      <span className="border border-amber-600 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-amber-900">
                        {d.status.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-extrabold text-zinc-950">
                      {d.customerName} ({d.customerPhone || "—"}) ·{" "}
                      {d.category.replace(/_/g, " ")}
                    </p>
                    <p className="mt-1 text-xs text-zinc-700">{d.reason}</p>
                  </div>

                  <div className="text-right font-mono">
                    <p className="text-[10px] uppercase text-zinc-500">
                      Claimed: ₹{d.requestedRefundAmount.toLocaleString("en-IN")}
                    </p>
                    {d.approvedRefundAmount > 0 && (
                      <p className="mt-0.5 text-sm font-extrabold text-red-700">
                        Refunded: -₹
                        {d.approvedRefundAmount.toLocaleString("en-IN")}
                      </p>
                    )}
                  </div>
                </div>

                {!isClosed ? (
                  <div className="space-y-2 border-t border-zinc-200 pt-3">
                    <textarea
                      rows={2}
                      value={replyDrafts[d.id] ?? d.businessResponse}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({
                          ...prev,
                          [d.id]: e.target.value,
                        }))
                      }
                      placeholder="Provide job completion proof, offer a partial refund, or contest the claim for Admin review..."
                      className="w-full border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() => handleRespond(d.id)}
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-1.5 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                      >
                        {busyId === d.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <MessageSquareReply className="h-3.5 w-3.5" />
                        )}
                        Submit Seller Response
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-3 text-xs">
                    <p className="text-zinc-700">
                      <strong className="font-mono text-[10px] uppercase">
                        Admin Note:
                      </strong>{" "}
                      {d.adminResolutionNote}
                    </p>
                    {d.creditNoteId && (
                      <a
                        href={`/api/v1/documents/credit-note/${d.creditNoteId}/pdf`}
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#b3fc00]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Credit Note PDF ({d.creditNoteNumber})
                      </a>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function BusinessDisputesPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading disputes...
        </div>
      }
    >
      <BusinessDisputesContent />
    </Suspense>
  );
}
