"use client";

import { useCallback, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Download,
  FileSpreadsheet,
  Loader2,
  MessageSquareWarning,
  XCircle,
} from "lucide-react";
import {
  PromoCodeBox,
  type PromoAppliedState,
} from "@/components/promos/PromoCodeBox";

export interface CustomerBookingQuotation {
  id: string;
  quoteNumber: string;
  title: string;
  lineItems: Array<{
    description: string;
    itemType: "service" | "product" | "labor" | "other";
    quantity: number;
    unitPrice: number;
    taxRate: number;
    taxAmount: number;
    lineTotal: number;
  }>;
  subtotal: number;
  discountAmount: number;
  taxTotal: number;
  grandTotal: number;
  couponCode: string;
  couponDiscount: number;
  referralCreditUsed: number;
  finalPayableAmount: number;
  validUntil: string;
  notes: string;
  terms: string;
  status:
    | "draft"
    | "sent"
    | "approved"
    | "rejected"
    | "revision_requested"
    | "converted";
  issuedByRole: "business" | "technician";
  customerFeedback: string;
  createdAt: string;
}

interface BookingQuoteApprovalCardProps {
  bookingId: string;
  businessId: string;
  paymentStatus?: "unpaid" | "partial" | "paid" | "refunded";
  quotation: CustomerBookingQuotation;
  onUpdated: (message: string) => void;
  onError: (message: string) => void;
  onLaunchPayment: (payload: {
    bookingId: string;
    amount: number;
    quoteNumber: string;
  }) => void;
}

export function BookingQuoteApprovalCard({
  bookingId,
  businessId,
  paymentStatus,
  quotation,
  onUpdated,
  onError,
  onLaunchPayment,
}: BookingQuoteApprovalCardProps) {
  const netSubtotalBeforePromo = Math.max(
    0,
    Math.round((quotation.subtotal - quotation.discountAmount) * 100) / 100
  );

  const [promo, setPromo] = useState<PromoAppliedState>({
    couponCode: "",
    couponDiscount: 0,
    applyReferralCredits: false,
    referralCreditUsed: 0,
    totalDiscount: 0,
    finalPayable: quotation.grandTotal,
  });

  const [busyAction, setBusyAction] = useState<
    "approve_pay" | "approve_only" | "revision_requested" | "rejected" | null
  >(null);
  const [feedbackMode, setFeedbackMode] = useState<
    "revision_requested" | "rejected" | null
  >(null);
  const [feedbackText, setFeedbackText] = useState("");
  const [localError, setLocalError] = useState("");

  const businessIds = useMemo(
    () => (businessId ? [businessId] : []),
    [businessId]
  );

  const handlePromoChange = useCallback((next: PromoAppliedState) => {
    setPromo(next);
  }, []);

  async function submitDecision(
    decision: "approved" | "revision_requested" | "rejected",
    openRazorpayAfter: boolean
  ) {
    if (busyAction) return;
    setLocalError("");

    if (
      (decision === "revision_requested" || decision === "rejected") &&
      feedbackText.trim().length < 3
    ) {
      setLocalError("Please enter a short note explaining your request.");
      return;
    }

    const actionKey =
      decision === "approved"
        ? openRazorpayAfter
          ? "approve_pay"
          : "approve_only"
        : decision;

    setBusyAction(actionKey);
    try {
      const res = await fetch(
        `/api/v1/customer/quotations/${quotation.id}/respond`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision,
            feedback: feedbackText.trim(),
            couponCode: decision === "approved" ? promo.couponCode : "",
            applyReferralCredits:
              decision === "approved" ? promo.applyReferralCredits : false,
          }),
        }
      );

      const json = await res.json();
      if (!res.ok || !json.success) {
        const msg = json.message || "Could not process quotation response.";
        setLocalError(msg);
        onError(msg);
        return;
      }

      setFeedbackMode(null);
      setFeedbackText("");
      onUpdated(json.data.message);

      if (
        decision === "approved" &&
        openRazorpayAfter &&
        json.data.readyForOnlinePayment &&
        Number(json.data.finalPayableAmount) > 0
      ) {
        onLaunchPayment({
          bookingId,
          amount: Number(json.data.finalPayableAmount),
          quoteNumber: quotation.quoteNumber,
        });
      }
    } catch {
      const msg = "Network error while responding to quotation.";
      setLocalError(msg);
      onError(msg);
    } finally {
      setBusyAction(null);
    }
  }

  // Already Approved or Converted: compact receipt banner
  if (quotation.status === "approved" || quotation.status === "converted") {
    const savedTotal =
      (quotation.couponDiscount || 0) + (quotation.referralCreditUsed || 0);
    const payable = quotation.finalPayableAmount || quotation.grandTotal;

    return (
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-2 border-[#09090b] bg-[#f7ffe6] px-4 py-3 text-xs">
        <div className="flex items-start gap-2.5">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#486500]" />
          <div>
            <p className="font-extrabold text-[#121900]">
              Inspection Quote {quotation.quoteNumber} Approved
              {quotation.issuedByRole === "technician"
                ? " (On-Site Tech Quote)"
                : ""}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-zinc-700">
              Final Payable:{" "}
              <strong className="text-zinc-950">
                ₹{payable.toLocaleString("en-IN")}
              </strong>
              {savedTotal > 0 && (
                <span className="ml-2 text-[#364c00]">
                  (Saved ₹{savedTotal.toLocaleString("en-IN")}
                  {quotation.couponCode ? ` via ${quotation.couponCode}` : ""})
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/v1/documents/quotation/${quotation.id}/pdf`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-zinc-950 hover:bg-[#b3fc00]"
          >
            <Download className="h-3.5 w-3.5" />
            Quote PDF
          </a>

          {paymentStatus !== "paid" && payable > 0 && (
            <button
              type="button"
              onClick={() =>
                onLaunchPayment({
                  bookingId,
                  amount: payable,
                  quoteNumber: quotation.quoteNumber,
                })
              }
              className="inline-flex items-center gap-1 border border-[#09090b] bg-[#09090b] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#b3fc00] hover:bg-zinc-800"
            >
              <CreditCard className="h-3.5 w-3.5" />
              Pay ₹{payable.toLocaleString("en-IN")} Now
            </button>
          )}
        </div>
      </div>
    );
  }

  // Revision requested or rejected state
  if (
    quotation.status === "revision_requested" ||
    quotation.status === "rejected"
  ) {
    return (
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border border-amber-600 bg-amber-50 px-4 py-3 text-xs text-amber-950">
        <div>
          <p className="font-mono text-[10px] font-extrabold uppercase">
            Quotation {quotation.quoteNumber} ·{" "}
            {quotation.status.replace(/_/g, " ")}
          </p>
          <p className="mt-0.5 text-zinc-800">
            {quotation.customerFeedback ||
              "Waiting for the provider to issue a revised inspection quotation."}
          </p>
        </div>
        <a
          href={`/api/v1/documents/quotation/${quotation.id}/pdf`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-zinc-950"
        >
          <Download className="h-3 w-3" />
          PDF
        </a>
      </div>
    );
  }

  // Draft should not be actionable by customer
  if (quotation.status !== "sent") return null;

  const finalPayable = promo.finalPayable;

  return (
    <div className="mt-4 border-2 border-[#09090b] bg-white shadow-[4px_4px_0px_#b3fc00]">
      {/* Obsidian Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#b3fc00] bg-[#09090b] px-4 py-3 text-white">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="h-4 w-4 text-[#b3fc00]" />
          <div>
            <p className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#b3fc00]">
              ACTION REQUIRED · INSPECTION QUOTE {quotation.quoteNumber}
            </p>
            <p className="text-xs font-bold text-white">{quotation.title}</p>
          </div>
        </div>

        <a
          href={`/api/v1/documents/quotation/${quotation.id}/pdf`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 border border-zinc-700 bg-zinc-900 px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-zinc-200 hover:border-[#b3fc00] hover:text-[#b3fc00]"
        >
          <Download className="h-3 w-3" />
          PDF
        </a>
      </div>

      <div className="space-y-4 p-4 text-xs">
        {localError && (
          <div className="flex items-start gap-2 border border-red-600 bg-red-50 p-3 font-semibold text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{localError}</span>
          </div>
        )}

        {/* Itemized Spare Parts & Labor Breakdown */}
        <div className="overflow-x-auto border border-zinc-200">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 bg-[#f5f6f2] font-mono text-[10px] font-extrabold uppercase text-zinc-600">
              <tr>
                <th className="px-3 py-2">Item / Spare Part</th>
                <th className="px-2 py-2 text-right">Qty</th>
                <th className="px-2 py-2 text-right">Rate</th>
                <th className="px-2 py-2 text-right">GST</th>
                <th className="px-3 py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 font-mono tabular-nums">
              {quotation.lineItems.map((li, i) => (
                <tr key={i}>
                  <td className="px-3 py-2 font-sans">
                    <span className="font-bold text-zinc-950">
                      {li.description}
                    </span>
                    <span className="ml-1.5 border border-zinc-300 bg-[#f5f6f2] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-zinc-600">
                      {li.itemType === "product" ? "Part" : li.itemType}
                    </span>
                  </td>
                  <td className="px-2 py-2 text-right">{li.quantity}</td>
                  <td className="px-2 py-2 text-right">
                    ₹{li.unitPrice.toLocaleString("en-IN")}
                  </td>
                  <td className="px-2 py-2 text-right text-zinc-600">
                    {li.taxRate}%
                  </td>
                  <td className="px-3 py-2 text-right font-bold text-zinc-950">
                    ₹{li.lineTotal.toLocaleString("en-IN")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {quotation.notes && (
          <p className="border-l-2 border-[#09090b] bg-[#f5f6f2] px-3 py-2 text-zinc-700">
            <strong className="font-mono text-[10px] uppercase text-zinc-950">
              Inspection Notes:
            </strong>{" "}
            {quotation.notes}
          </p>
        )}

        {/* Promo Code & Referral Credits */}
        <PromoCodeBox
          targetType="services"
          businessIds={businessIds}
          subtotal={netSubtotalBeforePromo}
          grossTotal={quotation.grandTotal}
          onChange={handlePromoChange}
        />

        {/* Final Price Breakdown */}
        <div className="space-y-1 border border-[#09090b] bg-[#f7ffe6] p-3.5 font-mono text-[11px] tabular-nums">
          <div className="flex justify-between text-zinc-700">
            <span>Quote Subtotal</span>
            <span>₹{quotation.subtotal.toLocaleString("en-IN")}</span>
          </div>
          {quotation.discountAmount > 0 && (
            <div className="flex justify-between text-[#364c00]">
              <span>Provider Discount</span>
              <span>-₹{quotation.discountAmount.toLocaleString("en-IN")}</span>
            </div>
          )}
          {quotation.taxTotal > 0 && (
            <div className="flex justify-between text-zinc-700">
              <span>GST Total</span>
              <span>₹{quotation.taxTotal.toLocaleString("en-IN")}</span>
            </div>
          )}
          {promo.couponDiscount > 0 && (
            <div className="flex justify-between font-bold text-[#364c00]">
              <span>Promo ({promo.couponCode})</span>
              <span>-₹{promo.couponDiscount.toLocaleString("en-IN")}</span>
            </div>
          )}
          {promo.referralCreditUsed > 0 && (
            <div className="flex justify-between font-bold text-[#364c00]">
              <span>Referral Credits</span>
              <span>-₹{promo.referralCreditUsed.toLocaleString("en-IN")}</span>
            </div>
          )}
          <div className="mt-2 flex items-baseline justify-between border-t border-[#09090b] pt-2 text-sm font-extrabold text-zinc-950">
            <span>FINAL PAYABLE</span>
            <span>₹{finalPayable.toLocaleString("en-IN")}</span>
          </div>
        </div>

        {/* Revision / Reject Feedback Form */}
        {feedbackMode ? (
          <div className="space-y-2.5 border border-amber-600 bg-amber-50 p-3.5">
            <label className="block font-mono text-[10px] font-extrabold uppercase text-amber-950">
              {feedbackMode === "revision_requested"
                ? "Tell the provider what needs to be revised *"
                : "Reason for rejecting this quotation *"}
            </label>
            <textarea
              rows={2}
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              placeholder="e.g., Skip optional stabilizer replacement and re-send quote..."
              className="w-full border border-amber-400 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => {
                  setFeedbackMode(null);
                  setFeedbackText("");
                }}
                className="border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[10px] font-bold uppercase"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => submitDecision(feedbackMode, false)}
                className="inline-flex items-center gap-1 border border-[#09090b] bg-[#09090b] px-3.5 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#b3fc00] disabled:opacity-50"
              >
                {busyAction === feedbackMode && (
                  <Loader2 className="h-3 w-3 animate-spin" />
                )}
                Submit{" "}
                {feedbackMode === "revision_requested"
                  ? "Revision Request"
                  : "Rejection"}
              </button>
            </div>
          </div>
        ) : (
          /* 1-Tap Approval & Pay Bar */
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => submitDecision("approved", true)}
                className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:opacity-50"
              >
                {busyAction === "approve_pay" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CreditCard className="h-3.5 w-3.5" />
                )}
                {finalPayable <= 0
                  ? "Approve & Settle (₹0)"
                  : `Approve & Pay ₹${finalPayable.toLocaleString("en-IN")}`}
              </button>

              {finalPayable > 0 && (
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => submitDecision("approved", false)}
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-3.5 py-2.5 font-mono text-[11px] font-extrabold uppercase text-[#b3fc00] hover:bg-zinc-800 disabled:opacity-50"
                >
                  {busyAction === "approve_only" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  Approve (Pay Later)
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => setFeedbackMode("revision_requested")}
                className="inline-flex items-center gap-1 border border-zinc-400 bg-white px-3 py-2 font-mono text-[10px] font-bold uppercase text-zinc-800 hover:border-[#09090b]"
              >
                <MessageSquareWarning className="h-3.5 w-3.5" />
                Request Revision
              </button>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => setFeedbackMode("rejected")}
                className="inline-flex items-center gap-1 border border-red-600 bg-white px-3 py-2 font-mono text-[10px] font-bold uppercase text-red-600 hover:bg-red-50"
              >
                <XCircle className="h-3.5 w-3.5" />
                Reject
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
