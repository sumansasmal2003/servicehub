"use client";

import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  Landmark,
  Loader2,
  ReceiptText,
  Smartphone,
  Wallet,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface BusinessPayoutItem {
  id: string;
  payoutNumber: string;
  batchCode?: string;
  amount: number;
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
  rejectionReason: string;
  paidAt: string | null;
  createdAt: string;
}

interface CreditLedgerEntry {
  id: string;
  sourceType: "booking" | "order";
  reference: string;
  description: string;
  grossAmount: number;
  commissionAmount: number;
  netAmount: number;
  settledAt: string;
}

const METHOD_OPTIONS: DropdownOption[] = [
  { value: "upi", label: "UPI Instant Transfer" },
  { value: "bank_transfer", label: "Bank Transfer (NEFT / IMPS)" },
];

const STATUS_STYLE: Record<string, string> = {
  pending: "border-amber-600 bg-amber-50 text-amber-900",
  approved: "border-[#09090b] bg-[#f7ffe6] text-[#121900]",
  paid: "border-[#09090b] bg-[#b3fc00] text-[#09090b]",
  rejected: "border-red-600 bg-red-50 text-red-700",
};

function BusinessPayoutsContent() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;

  const [tab, setTab] = useState<"payouts" | "ledger">("payouts");
  const [summary, setSummary] = useState({
    walletBalance: 0,
    pendingWithdrawal: 0,
    totalPaidOut: 0,
    kycStatus: "pending",
  });
  const [payouts, setPayouts] = useState<BusinessPayoutItem[]>([]);
  const [creditLedger, setCreditLedger] = useState<CreditLedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Withdrawal Form State
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"upi" | "bank_transfer">("upi");
  const [accountHolderName, setAccountHolderName] = useState("");
  const [upiId, setUpiId] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/v1/business/${businessId}/payouts`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load wallet and payouts.");
        return;
      }
      setSummary(json.data.summary);
      setPayouts(json.data.payouts);
      setCreditLedger(json.data.creditLedger);
    } catch {
      setError("Network error while loading payout ledger.");
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    if (businessId) loadData();
  }, [businessId, loadData]);

  async function handleWithdrawSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setSubmitting(true);

    try {
      const res = await fetch(`/api/v1/business/${businessId}/payouts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Number(amount),
          method,
          accountHolderName,
          upiId,
          bankName,
          accountNumber,
          ifscCode: ifscCode.toUpperCase(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        const firstFieldErr = json.errors
          ? Object.values(json.errors as Record<string, string[]>).flat()[0]
          : null;
        setError(firstFieldErr || json.message || "Could not submit payout.");
        return;
      }

      setNotice(json.data.message);
      setAmount("");
      await loadData();
    } catch {
      setError("Network error while submitting withdrawal request.");
    } finally {
      setSubmitting(false);
    }
  }

  const canWithdraw =
    summary.kycStatus === "approved" && summary.walletBalance >= 100;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b border-zinc-300 pb-5">
        <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
          TREASURY &amp; SETTLEMENT
        </span>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
          Wallet &amp; Payouts Ledger
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Track net earnings from completed services and delivered product
          orders, withdraw to UPI or bank, and download Payout Advice PDFs.
        </p>
      </div>

      {/* Wallet KPIs */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Available Wallet Balance
            </span>
            <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold tabular-nums text-[#b3fc00]">
            ₹{summary.walletBalance.toLocaleString("en-IN")}
          </p>
          <p className="mt-1.5 font-mono text-[11px] text-zinc-400">
            Minimum withdrawal: ₹100
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              In-Flight Withdrawals
            </span>
            <span className="flex h-8 w-8 items-center justify-center border border-amber-600 bg-amber-50 text-amber-800">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold tabular-nums text-amber-700">
            ₹{summary.pendingWithdrawal.toLocaleString("en-IN")}
          </p>
          <p className="mt-1.5 text-xs text-zinc-500">
            Awaiting admin transfer
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Total Settled Payouts
            </span>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f7ffe6] text-[#364c00]">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold tabular-nums text-zinc-950">
            ₹{summary.totalPaidOut.toLocaleString("en-IN")}
          </p>
          <p className="mt-1.5 text-xs text-zinc-500">
            Transferred to your bank/UPI
          </p>
        </div>
      </div>

      {summary.kycStatus !== "approved" && (
        <div className="border-2 border-amber-600 bg-amber-50 p-3.5 text-xs text-amber-950">
          <strong className="font-mono uppercase">KYC Required:</strong> Payout
          withdrawals unlock automatically once Admin approves your Business
          KYC.
        </div>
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

      {/* Request Withdrawal Form */}
      <form
        onSubmit={handleWithdrawSubmit}
        className="border border-[#09090b] bg-white p-5 sm:p-6"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
              <ArrowUpRight className="h-4 w-4 stroke-[2.5]" />
            </span>
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-zinc-950">
              Request Payout Withdrawal
            </h2>
          </div>

          {summary.walletBalance >= 100 && (
            <button
              type="button"
              onClick={() => setAmount(String(summary.walletBalance))}
              className="border border-[#09090b] bg-[#f7ffe6] px-3 py-1.5 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#b3fc00]"
            >
              Withdraw Max (₹{summary.walletBalance.toLocaleString("en-IN")})
            </button>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Withdrawal Amount (₹) *
            </label>
            <input
              type="number"
              step="any"
              min="100"
              max={summary.walletBalance || undefined}
              required
              disabled={!canWithdraw}
              value={amount}
              onWheel={(e) => e.currentTarget.blur()}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Min ₹100"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-bold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00] disabled:bg-zinc-100 disabled:text-zinc-500"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Transfer Method *
            </label>
            <AnimatedDropdown
              options={METHOD_OPTIONS}
              value={method}
              onChange={(v) => setMethod(v as "upi" | "bank_transfer")}
              disabled={!canWithdraw}
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Account Holder Name *
            </label>
            <input
              type="text"
              required
              disabled={!canWithdraw}
              value={accountHolderName}
              onChange={(e) => setAccountHolderName(e.target.value)}
              placeholder="Legal name / business account name"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00] disabled:bg-zinc-100 disabled:text-zinc-500"
            />
          </div>

          {method === "upi" ? (
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                UPI ID *
              </label>
              <input
                type="text"
                required
                disabled={!canWithdraw}
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="e.g., businessname@okhdfcbank"
                className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00] disabled:bg-zinc-100 disabled:text-zinc-500 sm:max-w-md"
              />
            </div>
          ) : (
            <>
              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Bank Name *
                </label>
                <input
                  type="text"
                  required
                  disabled={!canWithdraw}
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="e.g., State Bank of India"
                  className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00] disabled:bg-zinc-100 disabled:text-zinc-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Account Number *
                </label>
                <input
                  type="text"
                  required
                  disabled={!canWithdraw}
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="Account number"
                  className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00] disabled:bg-zinc-100 disabled:text-zinc-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  IFSC Code *
                </label>
                <input
                  type="text"
                  required
                  disabled={!canWithdraw}
                  value={ifscCode}
                  onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                  placeholder="SBIN0001234"
                  className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm uppercase text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00] disabled:bg-zinc-100 disabled:text-zinc-500"
                />
              </div>
            </>
          )}
        </div>

        <div className="mt-5 flex justify-end border-t border-zinc-200 pt-4">
          <button
            type="submit"
            disabled={!canWithdraw || submitting}
            className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Submit Withdrawal Request
          </button>
        </div>
      </form>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#09090b] pb-3">
        <button
          type="button"
          onClick={() => setTab("payouts")}
          className={`inline-flex items-center gap-1.5 border px-4 py-2 text-xs font-extrabold uppercase tracking-wider transition-colors ${
            tab === "payouts"
              ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
              : "border-zinc-300 bg-white text-zinc-700 hover:border-[#09090b] hover:bg-[#f7ffe6] hover:text-[#09090b]"
          }`}
        >
          <Landmark className="h-3.5 w-3.5" />
          Withdrawal History ({payouts.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("ledger")}
          className={`inline-flex items-center gap-1.5 border px-4 py-2 text-xs font-extrabold uppercase tracking-wider transition-colors ${
            tab === "ledger"
              ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
              : "border-zinc-300 bg-white text-zinc-700 hover:border-[#09090b] hover:bg-[#f7ffe6] hover:text-[#09090b]"
          }`}
        >
          <ReceiptText className="h-3.5 w-3.5" />
          Earnings Credit Ledger ({creditLedger.length})
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-14 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading ledger...
        </div>
      ) : tab === "payouts" ? (
        payouts.length === 0 ? (
          <div className="border-2 border-dashed border-[#09090b] bg-white p-10 text-center text-xs font-bold text-zinc-600">
            No payout requests submitted yet.
          </div>
        ) : (
          <div className="space-y-3">
            {payouts.map((p) => {
              const last4 = p.payoutDetails.accountNumber
                ? p.payoutDetails.accountNumber.slice(-4)
                : "";
              return (
                <div
                  key={p.id}
                  className="border border-[#09090b] bg-white p-4 transition-shadow hover:shadow-[4px_4px_0px_#09090b] sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[11px] font-extrabold text-zinc-900">
                          {p.payoutNumber}
                        </span>
                        <span
                          className={`border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                            STATUS_STYLE[p.status] ??
                            "border-zinc-300 bg-zinc-100 text-zinc-700"
                          }`}
                        >
                          {p.status}
                        </span>
                        {p.batchCode && (
                          <span className="border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#b3fc00]">
                            {p.batchCode}
                          </span>
                        )}
                      </div>
                      <p className="mt-2 flex items-center gap-1.5 text-xs text-zinc-700">
                        {p.method === "upi" ? (
                          <>
                            <Smartphone className="h-3.5 w-3.5 text-[#486500]" />
                            UPI:{" "}
                            <span className="font-mono font-bold text-zinc-950">
                              {p.payoutDetails.upiId}
                            </span>
                          </>
                        ) : (
                          <>
                            <Building2 className="h-3.5 w-3.5 text-[#486500]" />
                            <span className="font-semibold text-zinc-950">
                              {p.payoutDetails.bankName}
                            </span>{" "}
                            {last4 && (
                              <>
                                · A/C{" "}
                                <span className="font-mono font-bold text-zinc-950">
                                  ••••{last4}
                                </span>
                              </>
                            )}{" "}
                            ({p.payoutDetails.ifscCode})
                          </>
                        )}
                      </p>
                      <p className="mt-1 font-mono text-[10px] text-zinc-500">
                        Requested {new Date(p.createdAt).toLocaleString("en-IN")}
                        {p.paidAt
                          ? ` · Settled ${new Date(p.paidAt).toLocaleString("en-IN")}`
                          : ""}
                      </p>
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

                  {p.rejectionReason && (
                    <p className="mt-3 border border-red-600 bg-red-50 px-3 py-2 text-xs text-red-700">
                      <strong>Rejected &amp; Refunded:</strong>{" "}
                      {p.rejectionReason}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : creditLedger.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-10 text-center text-xs font-bold text-zinc-600">
          Completed service bookings and delivered orders will credit here
          automatically.
        </div>
      ) : (
        <div className="overflow-hidden border border-[#09090b] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b-2 border-[#b3fc00] bg-[#09090b] font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-300">
                <tr>
                  <th className="px-4 py-3.5">Date</th>
                  <th className="px-4 py-3.5">Reference</th>
                  <th className="px-4 py-3.5">Description</th>
                  <th className="px-4 py-3.5 text-right">Gross</th>
                  <th className="px-4 py-3.5 text-right">Platform Fee</th>
                  <th className="px-4 py-3.5 text-right text-[#b3fc00]">
                    Net Credit
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 text-xs tabular-nums">
                {creditLedger.map((row) => (
                  <tr
                    key={row.id}
                    className="transition-colors hover:bg-[#f7ffe6]/60"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-zinc-600">
                      {new Date(row.settledAt).toLocaleDateString("en-IN")}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono font-extrabold text-zinc-900">
                      {row.reference}
                    </td>
                    <td className="px-4 py-3 font-semibold text-zinc-900">
                      {row.description}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-zinc-700">
                      ₹{row.grossAmount.toLocaleString("en-IN")}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-semibold text-red-600">
                      -₹{row.commissionAmount.toLocaleString("en-IN")}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-extrabold text-[#364c00]">
                      +₹{row.netAmount.toLocaleString("en-IN")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function BusinessPayoutsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading wallet &amp; payouts...
        </div>
      }
    >
      <BusinessPayoutsContent />
    </Suspense>
  );
}
