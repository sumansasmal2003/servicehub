"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { RazorpayPayButton } from "@/components/payments/RazorpayPayButton";

interface PublicInvoiceData {
  invoice: {
    id: string;
    invoiceNumber: string;
    title: string;
    status: string;
    dueDate: string;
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
    amountPaid: number;
    balanceDue: number;
    customerName: string;
    customerEmail: string;
    paidAt: string | null;
  };
  business: {
    name: string;
    contactEmail: string;
    contactPhone: string;
    city: string;
    state: string;
    gstNumber: string;
  };
}

function PublicInvoicePayFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f5f6f2] px-4">
      <div className="flex items-center gap-3 border-2 border-[#09090b] bg-white px-5 py-3.5 shadow-[4px_4px_0px_#09090b]">
        <Loader2 className="h-4 w-4 animate-spin text-[#09090b]" />
        <span className="font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b]">
          Loading Secure Invoice...
        </span>
      </div>
    </div>
  );
}

function PublicInvoicePayContent() {
  const params = useParams<{ token: string }>();
  const token = params.token;

  const [data, setData] = useState<PublicInvoiceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [customAmount, setCustomAmount] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadInvoice = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `/api/v1/pay/invoice/${encodeURIComponent(token)}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Invoice link not found.");
        return;
      }
      setData(json.data);
      setCustomAmount(String(json.data.invoice.balanceDue || ""));
    } catch {
      setError("Network error while loading invoice.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (token) loadInvoice();
  }, [token, loadInvoice]);

  if (loading) {
    return <PublicInvoicePayFallback />;
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f6f2] px-4">
        <div className="max-w-md border-2 border-[#09090b] bg-white p-8 text-center shadow-[6px_6px_0px_#09090b]">
          <FileText className="mx-auto h-10 w-10 text-zinc-400" />
          <h1 className="mt-4 text-lg font-extrabold text-zinc-950">
            Payment Link Unavailable
          </h1>
          <p className="mt-2 text-xs text-zinc-600">{error}</p>
          <Link
            href="/"
            className="mt-5 inline-flex border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-xs font-extrabold uppercase text-[#09090b]"
          >
            Go to ServiceHub
          </Link>
        </div>
      </div>
    );
  }

  const { invoice, business } = data;
  const isPaid = invoice.status === "paid" || invoice.balanceDue <= 0;
  const parsedAmount = Number(customAmount);
  const validPartial =
    Number.isFinite(parsedAmount) &&
    parsedAmount >= 1 &&
    parsedAmount <= invoice.balanceDue;

  return (
    <div className="min-h-screen bg-[#f5f6f2] px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-5">
        {/* Top Security Bar */}
        <div className="flex items-center justify-between border-2 border-[#09090b] bg-[#09090b] px-5 py-3 text-white">
          <div className="flex items-center gap-2 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#b3fc00]">
            <ShieldCheck className="h-4 w-4" />
            Verified Invoice Payment Link
          </div>
          <span className="font-mono text-[10px] font-bold uppercase text-zinc-400">
            Powered by Razorpay
          </span>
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

        {/* Main Invoice Card */}
        <div className="border-2 border-[#09090b] bg-white shadow-[6px_6px_0px_#09090b]">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#09090b] bg-[#f5f6f2] p-6">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="border border-zinc-300 bg-white px-2.5 py-0.5 font-mono text-xs font-extrabold text-zinc-950">
                  {invoice.invoiceNumber}
                </span>
                <span
                  className={`border px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                    isPaid
                      ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                      : "border-amber-600 bg-amber-50 text-amber-900"
                  }`}
                >
                  {isPaid ? "PAID IN FULL" : invoice.status}
                </span>
              </div>
              <h1 className="mt-2.5 text-xl font-extrabold text-zinc-950">
                {business.name}
              </h1>
              <p className="mt-0.5 text-xs text-zinc-600">
                {invoice.title} · Billed to{" "}
                <strong className="text-zinc-950">{invoice.customerName}</strong>
              </p>
              {business.gstNumber && (
                <p className="mt-1 font-mono text-[10px] font-bold text-zinc-500">
                  GSTIN: {business.gstNumber}
                </p>
              )}
            </div>

            <div className="border border-[#09090b] bg-[#09090b] px-4 py-2.5 text-right text-white">
              <p className="font-mono text-[9px] font-bold uppercase tracking-wider text-zinc-400">
                {isPaid ? "Amount Paid" : "Balance Due"}
              </p>
              <p className="font-mono text-2xl font-extrabold text-[#b3fc00]">
                ₹
                {(isPaid ? invoice.grandTotal : invoice.balanceDue).toLocaleString(
                  "en-IN"
                )}
              </p>
            </div>
          </div>

          {/* Line Items */}
          <div className="p-6">
            <div className="overflow-x-auto border border-[#09090b]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#09090b] bg-[#09090b] font-mono text-[10px] font-bold uppercase text-zinc-300">
                  <tr>
                    <th className="px-3.5 py-2.5">Description</th>
                    <th className="px-3.5 py-2.5 text-right">Qty</th>
                    <th className="px-3.5 py-2.5 text-right">Rate</th>
                    <th className="px-3.5 py-2.5 text-right text-[#b3fc00]">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {invoice.lineItems.map((item, idx) => (
                    <tr key={idx}>
                      <td className="px-3.5 py-2.5 font-semibold text-zinc-950">
                        {item.description}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono text-zinc-700">
                        {item.quantity}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono text-zinc-700">
                        ₹{item.unitPrice.toLocaleString("en-IN")}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono font-extrabold text-zinc-950">
                        ₹{item.lineTotal.toLocaleString("en-IN")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals Breakdown */}
            <div className="mt-4 space-y-1 border-t border-zinc-200 pt-4 font-mono text-xs text-zinc-600">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>₹{invoice.subtotal.toLocaleString("en-IN")}</span>
              </div>
              {invoice.taxTotal > 0 && (
                <div className="flex justify-between">
                  <span>GST / Tax</span>
                  <span>₹{invoice.taxTotal.toLocaleString("en-IN")}</span>
                </div>
              )}
              {invoice.amountPaid > 0 && (
                <div className="flex justify-between text-[#364c00]">
                  <span>Already Paid</span>
                  <span>-₹{invoice.amountPaid.toLocaleString("en-IN")}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-[#09090b] pt-2 text-sm font-extrabold text-zinc-950">
                <span>BALANCE DUE</span>
                <span>₹{invoice.balanceDue.toLocaleString("en-IN")}</span>
              </div>
            </div>

            {/* Pay Now Controls */}
            {!isPaid ? (
              <div className="mt-6 space-y-3 border-2 border-[#09090b] bg-[#f7ffe6] p-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="min-w-[180px] flex-1">
                    <label className="mb-1 block font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#121900]">
                      Payment Amount (₹)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={invoice.balanceDue}
                      step="any"
                      value={customAmount}
                      onWheel={(e) => e.currentTarget.blur()}
                      onChange={(e) => setCustomAmount(e.target.value)}
                      className="w-full border border-[#09090b] bg-white px-3 py-2 font-mono text-sm font-extrabold text-zinc-950 focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>

                  <RazorpayPayButton
                    targetType="invoice"
                    targetId={invoice.id}
                    payToken={token}
                    customAmount={validPartial ? parsedAmount : invoice.balanceDue}
                    disabled={!validPartial}
                    label={`Pay ₹${(validPartial
                      ? parsedAmount
                      : invoice.balanceDue
                    ).toLocaleString("en-IN")} Now`}
                    className="py-2.5"
                    onSuccess={(res) => {
                      setNotice(res.message);
                      setError("");
                      loadInvoice();
                    }}
                    onError={(msg) => setError(msg)}
                  />
                </div>
                <p className="font-mono text-[10px] text-zinc-600">
                  UPI, Cards, NetBanking &amp; Wallets accepted · Paid PDF
                  receipt emailed automatically.
                </p>
              </div>
            ) : (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-2 border-[#09090b] bg-[#f7ffe6] p-4">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#121900]">
                  <CheckCircle2 className="h-5 w-5 text-[#486500]" />
                  <span>
                    Paid in full
                    {invoice.paidAt
                      ? ` on ${new Date(invoice.paidAt).toLocaleDateString("en-IN")}`
                      : ""}
                  </span>
                </div>
                <a
                  href={`/api/v1/documents/invoice/${invoice.id}/pdf`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-4 py-2 font-mono text-[11px] font-extrabold uppercase text-[#b3fc00]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Paid PDF
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PublicInvoicePayPage() {
  return (
    <Suspense fallback={<PublicInvoicePayFallback />}>
      <PublicInvoicePayContent />
    </Suspense>
  );
}
