"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Loader2,
  MessageSquare,
  XCircle,
} from "lucide-react";
import {
  DocumentPreviewModal,
  type PreviewDocumentTarget,
} from "@/components/billing/DocumentPreviewModal";
import { RazorpayPayButton } from "@/components/payments/RazorpayPayButton";

interface CustomerQuote {
  id: string;
  quoteNumber: string;
  title: string;
  businessName: string;
  businessPhone: string;
  lineItems: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    taxRate: number;
    lineTotal: number;
  }>;
  subtotal: number;
  discountAmount: number;
  taxTotal: number;
  grandTotal: number;
  validUntil: string;
  status: string;
  customerFeedback: string;
}

interface CustomerInvoice {
  id: string;
  invoiceNumber: string;
  title: string;
  businessName: string;
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
  dueDate: string;
  status: string;
}

export default function CustomerBillingPage() {
  const [quotations, setQuotations] = useState<CustomerQuote[]>([]);
  const [invoices, setInvoices] = useState<CustomerInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<PreviewDocumentTarget | null>(
    null
  );
  const [feedbackTarget, setFeedbackTarget] = useState<{
    quoteId: string;
    decision: "rejected" | "revision_requested";
  } | null>(null);
  const [feedbackText, setFeedbackText] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadBilling = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/v1/customer/billing", {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load billing records.");
        return;
      }
      setQuotations(json.data.quotations);
      setInvoices(json.data.invoices);
    } catch {
      setError("Network error while loading billing.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  async function respondToQuote(
    quoteId: string,
    decision: "approved" | "rejected" | "revision_requested",
    feedback = ""
  ) {
    setBusyId(quoteId);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/customer/quotations/${quoteId}/respond`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, feedback }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not submit response.");
        return;
      }
      setNotice(json.data.message);
      setFeedbackTarget(null);
      setFeedbackText("");
      await loadBilling();
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
        Loading your quotations and invoices...
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="border-b border-zinc-300 pb-5">
        <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
          DOCUMENTS &amp; APPROVALS
        </span>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
          Quotations &amp; Invoices
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Review itemized quotes from service providers, approve pricing to
          unlock dispatch, pay invoices online, and download official PDFs.
        </p>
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

      {/* Quotations Section */}
      <section className="space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
            <FileSpreadsheet className="h-3.5 w-3.5" />
          </span>
          <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
            Quotations ({quotations.length})
          </h2>
        </div>

        {quotations.length === 0 ? (
          <div className="border-2 border-dashed border-[#09090b] bg-white p-8 text-center text-xs font-bold text-zinc-600">
            No quotations received yet.
          </div>
        ) : (
          quotations.map((q) => {
            const isBusy = busyId === q.id;
            const canRespond =
              q.status === "sent" || q.status === "revision_requested";
            const isFeedbackOpen = feedbackTarget?.quoteId === q.id;

            return (
              <div
                key={q.id}
                className="border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[11px] font-extrabold text-zinc-900">
                        {q.quoteNumber}
                      </span>
                      <span
                        className={`border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                          q.status === "approved" || q.status === "converted"
                            ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                            : q.status === "rejected"
                            ? "border-red-600 bg-red-50 text-red-700"
                            : q.status === "revision_requested"
                            ? "border-amber-600 bg-amber-50 text-amber-900"
                            : "border-[#09090b] bg-[#f7ffe6] text-[#121900]"
                        }`}
                      >
                        {q.status.replace(/_/g, " ")}
                      </span>
                    </div>
                    <h3 className="mt-2 text-base font-extrabold text-zinc-950">
                      {q.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-zinc-600">
                      From{" "}
                      <strong className="text-zinc-950">
                        {q.businessName}
                      </strong>{" "}
                      · Valid until{" "}
                      <span className="font-mono font-semibold text-zinc-900">
                        {q.validUntil}
                      </span>
                    </p>
                  </div>

                  <p className="font-mono text-xl font-extrabold text-zinc-950">
                    ₹{q.grandTotal.toLocaleString("en-IN")}
                  </p>
                </div>

                {/* Compact Itemized Breakdown */}
                <div className="mt-4 overflow-x-auto border border-[#09090b] bg-[#f5f6f2]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#09090b] bg-[#09090b] font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-300">
                      <tr>
                        <th className="px-3 py-2.5">Item</th>
                        <th className="px-3 py-2.5 text-right">Qty</th>
                        <th className="px-3 py-2.5 text-right">Rate</th>
                        <th className="px-3 py-2.5 text-right">Tax</th>
                        <th className="px-3 py-2.5 text-right text-[#b3fc00]">
                          Total
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 bg-white">
                      {q.lineItems.map((item, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2 font-semibold text-zinc-950">
                            {item.description}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-zinc-700">
                            {item.quantity}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-zinc-700">
                            ₹{item.unitPrice.toLocaleString("en-IN")}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-zinc-600">
                            {item.taxRate}%
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-extrabold text-zinc-950">
                            ₹{item.lineTotal.toLocaleString("en-IN")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {isFeedbackOpen && feedbackTarget && (
                  <div className="mt-4 border-2 border-amber-600 bg-amber-50 p-3.5">
                    <label className="mb-1.5 block font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-950">
                      {feedbackTarget.decision === "revision_requested"
                        ? "What would you like revised?"
                        : "Reason for declining"}
                    </label>
                    <input
                      type="text"
                      value={feedbackText}
                      onChange={(e) => setFeedbackText(e.target.value)}
                      placeholder="Write a brief note to the business..."
                      className="w-full border border-amber-600 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                    <div className="mt-2.5 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setFeedbackTarget(null);
                          setFeedbackText("");
                        }}
                        className="border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || feedbackText.trim().length < 3}
                        onClick={() =>
                          respondToQuote(
                            q.id,
                            feedbackTarget.decision,
                            feedbackText
                          )
                        }
                        className="border border-[#09090b] bg-[#09090b] px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase text-[#b3fc00] disabled:opacity-50"
                      >
                        Submit Feedback
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewDoc({
                          type: "quotation",
                          id: q.id,
                          docNumber: q.quoteNumber,
                          title: q.title,
                          customerName: q.businessName,
                          status: q.status,
                          grandTotal: q.grandTotal,
                          dateLabel: `Valid until ${q.validUntil}`,
                        })
                      }
                      className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-3 py-1.5 font-mono text-[11px] font-extrabold uppercase text-[#b3fc00] hover:bg-zinc-900"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View Preview
                    </button>
                    <a
                      href={`/api/v1/documents/quotation/${q.id}/pdf`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900 hover:bg-[#f7ffe6]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download PDF
                    </a>
                  </div>

                  {canRespond && !isFeedbackOpen && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setFeedbackTarget({
                            quoteId: q.id,
                            decision: "rejected",
                          });
                          setFeedbackText("");
                        }}
                        className="inline-flex items-center gap-1 border border-red-600 bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-red-600 hover:bg-red-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Decline
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setFeedbackTarget({
                            quoteId: q.id,
                            decision: "revision_requested",
                          });
                          setFeedbackText("");
                        }}
                        className="inline-flex items-center gap-1 border border-amber-600 bg-amber-50 px-3 py-1.5 font-mono text-[11px] font-extrabold uppercase text-amber-950 hover:bg-amber-100"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        Request Revision
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => respondToQuote(q.id, "approved")}
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-1.5 font-mono text-[11px] font-extrabold uppercase text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:opacity-55"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Approve Quotation
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* Invoices Section */}
      <section className="space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
            <FileText className="h-3.5 w-3.5" />
          </span>
          <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
            Invoices ({invoices.length})
          </h2>
        </div>

        {invoices.length === 0 ? (
          <div className="border-2 border-dashed border-[#09090b] bg-white p-8 text-center text-xs font-bold text-zinc-600">
            No invoices issued yet.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {invoices.map((inv) => {
              const canPayOnline =
                inv.balanceDue > 0 &&
                inv.status !== "paid" &&
                inv.status !== "void";

              return (
                <div
                  key={inv.id}
                  className="flex flex-col justify-between border border-[#09090b] bg-white p-5 transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[4px_4px_0px_#09090b]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[11px] font-extrabold text-zinc-900">
                        {inv.invoiceNumber}
                      </span>
                      <span
                        className={`border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                          inv.status === "paid"
                            ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                            : inv.status === "partial"
                            ? "border-[#09090b] bg-[#f7ffe6] text-[#121900]"
                            : inv.status === "void"
                            ? "border-zinc-400 bg-zinc-200 text-zinc-700"
                            : "border-amber-600 bg-amber-50 text-amber-900"
                        }`}
                      >
                        {inv.status}
                      </span>
                    </div>
                    <h3 className="mt-2.5 text-base font-extrabold text-zinc-950">
                      {inv.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-zinc-600">
                      {inv.businessName} · Due{" "}
                      <span className="font-mono font-semibold text-zinc-900">
                        {inv.dueDate}
                      </span>
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-3.5">
                    <div>
                      <p className="font-mono text-lg font-extrabold text-zinc-950">
                        ₹{inv.grandTotal.toLocaleString("en-IN")}
                      </p>
                      <p className="font-mono text-[11px] text-zinc-600">
                        Balance Due: ₹{inv.balanceDue.toLocaleString("en-IN")}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canPayOnline && (
                        <RazorpayPayButton
                          targetType="invoice"
                          targetId={inv.id}
                          label={`Pay ₹${inv.balanceDue.toLocaleString("en-IN")}`}
                          onSuccess={(info) => {
                            setNotice(info.message);
                            setError("");
                            loadBilling();
                          }}
                          onError={(msg) => setError(msg)}
                        />
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDoc({
                            type: "invoice",
                            id: inv.id,
                            docNumber: inv.invoiceNumber,
                            title: inv.title,
                            customerName: inv.businessName,
                            status: inv.status,
                            grandTotal: inv.grandTotal,
                            balanceDue: inv.balanceDue,
                            dateLabel: `Due ${inv.dueDate}`,
                          })
                        }
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-3 py-2 font-mono text-[11px] font-extrabold uppercase text-[#b3fc00] hover:bg-zinc-900"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Preview
                      </button>

                      <a
                        href={`/api/v1/documents/invoice/${inv.id}/pdf`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-zinc-950 hover:bg-[#f7ffe6]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        PDF
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* PDF Preview Popup */}
      <DocumentPreviewModal
        target={previewDoc}
        onClose={() => setPreviewDoc(null)}
      />
    </div>
  );
}
