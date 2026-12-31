"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Landmark,
  Loader2,
  Wallet,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface EarningsData {
  summary: {
    totalWalletBalance: number;
    upcomingEarnings: number;
    totalJobsCompleted: number;
  };
  byBusiness: Array<{
    profileId: string;
    businessName: string;
    designation: string;
    payoutType: string;
    payoutValue: number;
    walletBalance: number;
    totalJobsCompleted: number;
  }>;
  ledger: Array<{
    id: string;
    bookingNumber: string;
    serviceTitle: string;
    businessName: string;
    completedAt: string;
    payoutAmount: number;
    jobTotal: number;
  }>;
}

interface TechPayoutData {
  summary: {
    totalAvailable: number;
    pendingWithdrawal: number;
    totalPaidOut: number;
  };
  wallets: Array<{
    profileId: string;
    businessName: string;
    walletBalance: number;
  }>;
  payouts: Array<{
    id: string;
    payoutNumber: string;
    businessName: string;
    amount: number;
    method: "upi" | "bank_transfer";
    payoutDetails: { upiId: string; bankName: string; accountNumber: string };
    status: "pending" | "approved" | "paid" | "rejected";
    transactionReference: string;
    rejectionReason: string;
    createdAt: string;
  }>;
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

export default function TechnicianEarningsPage() {
  const [earnings, setEarnings] = useState<EarningsData | null>(null);
  const [payoutData, setPayoutData] = useState<TechPayoutData | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Withdrawal Form State
  const [profileId, setProfileId] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"upi" | "bank_transfer">("upi");
  const [accountHolderName, setAccountHolderName] = useState("");
  const [upiId, setUpiId] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [earnRes, payRes] = await Promise.all([
        fetch("/api/v1/technician/earnings", { cache: "no-store" }),
        fetch("/api/v1/technician/payouts", { cache: "no-store" }),
      ]);
      const [earnJson, payJson] = await Promise.all([
        earnRes.json(),
        payRes.json(),
      ]);

      if (earnRes.ok && earnJson.success) {
        setEarnings(earnJson.data);
      }
      if (payRes.ok && payJson.success) {
        setPayoutData(payJson.data);
        setProfileId((prev) => {
          if (prev) return prev;
          return payJson.data.wallets?.[0]?.profileId || "";
        });
      }
    } catch {
      setError("Network error while loading earnings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const selectedWallet =
    payoutData?.wallets.find((w) => w.profileId === profileId) ?? null;

  const walletOptions: DropdownOption[] = (payoutData?.wallets ?? []).map(
    (w) => ({
      value: w.profileId,
      label: w.businessName,
      badge: `₹${w.walletBalance.toLocaleString("en-IN")}`,
    })
  );

  async function handleWithdraw(e: FormEvent) {
    e.preventDefault();
    if (!profileId) {
      setError("Select a wallet first.");
      return;
    }

    setError("");
    setNotice("");
    setSubmitting(true);

    try {
      const res = await fetch("/api/v1/technician/payouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId,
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
        setError(firstFieldErr || json.message || "Could not request payout.");
        return;
      }

      setNotice(json.data.message);
      setAmount("");
      await loadAll();
    } catch {
      setError("Network error while requesting withdrawal.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
        Loading earnings and payout ledger...
      </div>
    );
  }

  if (!earnings || !payoutData) {
    return (
      <div className="border border-red-600 bg-red-50 p-5 text-xs font-semibold text-red-700">
        {error || "Could not load earnings data."}
      </div>
    );
  }

  const canWithdraw = (selectedWallet?.walletBalance ?? 0) >= 100;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b border-zinc-300 pb-5">
        <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
          TECHNICIAN WALLET
        </span>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
          Earnings &amp; Payouts
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Every completed job credits your wallet upon Completion OTP
          verification. Withdraw earnings anytime via UPI or bank transfer.
        </p>
      </div>

      {/* Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Available Balance
            </span>
            <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-extrabold text-[#b3fc00]">
            ₹{payoutData.summary.totalAvailable.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Upcoming (Active Jobs)
            </span>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-extrabold text-zinc-950">
            ₹{earnings.summary.upcomingEarnings.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Pending Withdrawals
            </span>
            <span className="flex h-8 w-8 items-center justify-center border border-amber-600 bg-amber-50 text-amber-800">
              <Landmark className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-extrabold text-amber-700">
            ₹{payoutData.summary.pendingWithdrawal.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Total Paid Out
            </span>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f7ffe6] text-[#364c00]">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-extrabold text-[#364c00]">
            ₹{payoutData.summary.totalPaidOut.toLocaleString("en-IN")}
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

      {/* Withdrawal Form */}
      <form
        onSubmit={handleWithdraw}
        className="border border-[#09090b] bg-white p-5 sm:p-6"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
              <ArrowUpRight className="h-4 w-4 stroke-[2.5]" />
            </span>
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-zinc-950">
              Withdraw Earnings
            </h2>
          </div>

          {selectedWallet && selectedWallet.walletBalance >= 100 && (
            <button
              type="button"
              onClick={() => setAmount(String(selectedWallet.walletBalance))}
              className="border border-[#09090b] bg-[#f7ffe6] px-3 py-1.5 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#b3fc00]"
            >
              Withdraw Max (₹
              {selectedWallet.walletBalance.toLocaleString("en-IN")})
            </button>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Source Wallet *
            </label>
            <AnimatedDropdown
              placeholder="Select business wallet"
              options={walletOptions}
              value={profileId}
              onChange={setProfileId}
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Amount (₹) *
            </label>
            <input
              type="number"
              step="any"
              min="100"
              max={selectedWallet?.walletBalance || undefined}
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
              Method *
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
              placeholder="Full legal name"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00] disabled:bg-zinc-100 disabled:text-zinc-500"
            />
          </div>

          {method === "upi" ? (
            <div className="sm:col-span-2">
              <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                UPI ID *
              </label>
              <input
                type="text"
                required
                disabled={!canWithdraw}
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="yourname@ybl"
                className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00] disabled:bg-zinc-100 disabled:text-zinc-500"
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
            Request Payout
          </button>
        </div>
      </form>

      {/* Withdrawal Requests History */}
      {payoutData.payouts.length > 0 && (
        <div className="border border-[#09090b] bg-white">
          <div className="border-b border-[#09090b] bg-[#f5f6f2] px-5 py-4">
            <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
              Withdrawal Requests ({payoutData.payouts.length})
            </h2>
          </div>
          <div className="divide-y divide-zinc-200">
            {payoutData.payouts.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs transition-colors hover:bg-[#f7ffe6]/50"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[11px] font-extrabold text-zinc-900">
                      {p.payoutNumber}
                    </span>
                    <span
                      className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                        STATUS_STYLE[p.status] ??
                        "border-zinc-300 bg-zinc-100 text-zinc-700"
                      }`}
                    >
                      {p.status}
                    </span>
                    <span className="font-medium text-zinc-600">
                      via {p.businessName}
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-[11px] text-zinc-600">
                    {p.method === "upi"
                      ? `UPI: ${p.payoutDetails.upiId}`
                      : `${p.payoutDetails.bankName} (••••${p.payoutDetails.accountNumber.slice(-4)})`}
                    {p.transactionReference
                      ? ` · UTR: ${p.transactionReference}`
                      : ""}
                  </p>
                  {p.rejectionReason && (
                    <p className="mt-1 text-red-600">
                      Refunded: {p.rejectionReason}
                    </p>
                  )}
                </div>
                <span className="font-mono text-base font-extrabold text-zinc-950">
                  ₹{p.amount.toLocaleString("en-IN")}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Completed Job Payouts Ledger */}
      <div className="overflow-hidden border border-[#09090b] bg-white">
        <div className="border-b border-[#09090b] bg-[#f5f6f2] px-5 py-4">
          <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
            Completed Job Credits ({earnings.ledger.length})
          </h2>
        </div>

        {earnings.ledger.length === 0 ? (
          <div className="p-10 text-center text-xs font-bold text-zinc-600">
            No completed jobs recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b-2 border-[#b3fc00] bg-[#09090b] font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-300">
                <tr>
                  <th className="px-4 py-3.5">Completed Date</th>
                  <th className="px-4 py-3.5">Booking</th>
                  <th className="px-4 py-3.5">Service</th>
                  <th className="px-4 py-3.5">Business</th>
                  <th className="px-4 py-3.5 text-right text-[#b3fc00]">
                    Your Credit
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 text-xs">
                {earnings.ledger.map((row) => (
                  <tr
                    key={row.id}
                    className="transition-colors hover:bg-[#f7ffe6]/60"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-zinc-600">
                      {new Date(row.completedAt).toLocaleString("en-IN")}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono font-extrabold text-zinc-900">
                      {row.bookingNumber}
                    </td>
                    <td className="px-4 py-3 font-semibold text-zinc-950">
                      {row.serviceTitle}
                    </td>
                    <td className="px-4 py-3 text-zinc-700">
                      {row.businessName}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-extrabold text-[#364c00]">
                      +₹{row.payoutAmount.toLocaleString("en-IN")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
