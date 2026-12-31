"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  Wallet,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface WalletItem {
  profileId: string;
  businessName: string;
  walletBalance: number;
  bankName: string;
  accountNumberMasked: string;
  ifscCode: string;
  upiId: string;
  preferredMethod: "bank_transfer" | "upi";
}

interface PayoutItem {
  id: string;
  payoutNumber: string;
  businessName: string;
  amount: number;
  method: string;
  status: "pending" | "approved" | "paid" | "rejected";
  transactionReference: string;
  rejectionReason: string;
  paidAt: string | null;
  createdAt: string;
}

const METHOD_OPTIONS: DropdownOption[] = [
  { value: "bank_transfer", label: "Bank Account Transfer" },
  { value: "upi", label: "UPI Transfer" },
];

const PAYOUT_STATUS_STYLE: Record<string, string> = {
  pending: "border-amber-600 bg-amber-50 text-amber-900",
  approved: "border-[#09090b] bg-[#f7ffe6] text-[#121900]",
  paid: "border-[#09090b] bg-[#b3fc00] text-[#09090b]",
  rejected: "border-red-600 bg-red-50 text-red-700",
};

export default function DeliveryEarningsPage() {
  const [summary, setSummary] = useState({
    totalAvailable: 0,
    pendingWithdrawal: 0,
    totalPaidOut: 0,
  });
  const [wallets, setWallets] = useState<WalletItem[]>([]);
  const [payouts, setPayouts] = useState<PayoutItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedProfileId, setSelectedProfileId] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("bank_transfer");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadPayouts = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/v1/delivery/payouts", {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not load earnings.");
        return;
      }
      setSummary(json.data.summary);
      const list: WalletItem[] = json.data.wallets || [];
      setWallets(list);
      setPayouts(json.data.payouts || []);

      if (list.length > 0) {
        setSelectedProfileId((prev) => {
          if (prev) return prev;
          setMethod(list[0].preferredMethod || "bank_transfer");
          return list[0].profileId;
        });
      }
    } catch {
      setError("Network error while loading earnings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPayouts();
  }, [loadPayouts]);

  async function handleWithdraw(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/delivery/payouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: selectedProfileId,
          amount: Number(amount),
          method,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not submit withdrawal request.");
        return;
      }
      setNotice(json.data.message);
      setAmount("");
      await loadPayouts();
    } catch {
      setError("Network error while requesting payout.");
    } finally {
      setSubmitting(false);
    }
  }

  const walletOptions: DropdownOption[] = wallets.map((w) => ({
    value: w.profileId,
    label: w.businessName,
    badge: `₹${w.walletBalance.toLocaleString("en-IN")}`,
  }));

  const selectedWallet = wallets.find((w) => w.profileId === selectedProfileId);
  const canWithdraw = Boolean(
    selectedWallet && selectedWallet.walletBalance >= 100
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b border-zinc-300 pb-5">
        <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
          FLEET WALLET
        </span>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
          Earnings &amp; Payouts
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Withdraw completed delivery earnings directly to your verified bank
          account or UPI ID.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Available Balance
            </p>
            <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold tracking-tight text-[#b3fc00]">
            ₹{summary.totalAvailable.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Pending Settlement
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-amber-600 bg-amber-50 text-amber-800">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold tracking-tight text-amber-700">
            ₹{summary.pendingWithdrawal.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Total Paid Out
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f7ffe6] text-[#364c00]">
              <CreditCard className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold tracking-tight text-zinc-950">
            ₹{summary.totalPaidOut.toLocaleString("en-IN")}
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
          Loading wallet details...
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Withdrawal Form */}
          <form
            onSubmit={handleWithdraw}
            className="space-y-4 border border-[#09090b] bg-white p-6 lg:col-span-5"
          >
            <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-3.5">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
                  <ArrowUpRight className="h-4 w-4 stroke-[2.5]" />
                </span>
                <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                  Request Withdrawal
                </h2>
              </div>

              {selectedWallet && selectedWallet.walletBalance >= 100 && (
                <button
                  type="button"
                  onClick={() => setAmount(String(selectedWallet.walletBalance))}
                  className="border border-[#09090b] bg-[#f7ffe6] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#b3fc00]"
                >
                  Max ₹{selectedWallet.walletBalance.toLocaleString("en-IN")}
                </button>
              )}
            </div>

            <div>
              <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                Select Business Wallet
              </label>
              <AnimatedDropdown
                options={walletOptions}
                value={selectedProfileId}
                onChange={(val) => {
                  setSelectedProfileId(val);
                  const nextW = wallets.find((w) => w.profileId === val);
                  if (nextW?.preferredMethod) {
                    setMethod(nextW.preferredMethod);
                  }
                }}
              />
            </div>

            {selectedWallet && (
              <div className="border border-zinc-300 bg-[#f5f6f2] p-3.5 text-xs text-zinc-700">
                <p className="font-extrabold text-zinc-950">
                  {selectedWallet.bankName} (
                  <span className="font-mono">
                    {selectedWallet.accountNumberMasked}
                  </span>
                  )
                </p>
                <p className="mt-1 font-mono text-[11px] text-zinc-600">
                  IFSC: {selectedWallet.ifscCode}
                  {selectedWallet.upiId
                    ? ` · UPI: ${selectedWallet.upiId}`
                    : ""}
                </p>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Amount (₹) *
                </label>
                <input
                  type="number"
                  min={100}
                  max={selectedWallet?.walletBalance || undefined}
                  step="1"
                  required
                  disabled={!canWithdraw}
                  value={amount}
                  onWheel={(e) => e.currentTarget.blur()}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Min ₹100"
                  className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-sm font-bold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00] disabled:bg-zinc-100 disabled:text-zinc-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Payout Method
                </label>
                <AnimatedDropdown
                  options={METHOD_OPTIONS}
                  value={method}
                  onChange={setMethod}
                  disabled={!canWithdraw}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || !selectedProfileId || !canWithdraw}
              className="flex w-full items-center justify-center gap-2 border border-[#09090b] bg-[#b3fc00] px-4 py-3 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Submit Payout Request
            </button>
          </form>

          {/* Payout History */}
          <div className="border border-[#09090b] bg-white lg:col-span-7">
            <div className="border-b-2 border-[#b3fc00] bg-[#09090b] px-6 py-4 text-white">
              <h2 className="font-mono text-xs font-extrabold uppercase tracking-[0.16em] text-[#b3fc00]">
                Payout History ({payouts.length})
              </h2>
            </div>

            {payouts.length === 0 ? (
              <p className="p-10 text-center text-xs font-semibold text-zinc-600">
                No withdrawal requests submitted yet.
              </p>
            ) : (
              <div className="divide-y divide-zinc-200">
                {payouts.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 text-xs transition-colors hover:bg-[#f7ffe6]/50"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[11px] font-extrabold text-zinc-950">
                          {p.payoutNumber}
                        </span>
                        <span
                          className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                            PAYOUT_STATUS_STYLE[p.status] ??
                            "border-zinc-300 bg-zinc-100 text-zinc-700"
                          }`}
                        >
                          {p.status}
                        </span>
                      </div>
                      <p className="mt-1.5 text-zinc-600">
                        <strong className="text-zinc-950">
                          {p.businessName}
                        </strong>{" "}
                        · {p.method.replace(/_/g, " ")} ·{" "}
                        <span className="font-mono">
                          {new Date(p.createdAt).toLocaleDateString("en-IN")}
                        </span>
                      </p>
                      {p.transactionReference && (
                        <p className="mt-1 inline-block border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#121900]">
                          UTR: {p.transactionReference}
                        </p>
                      )}
                      {p.rejectionReason && (
                        <p className="mt-1 text-[11px] font-semibold text-red-600">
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
            )}
          </div>
        </div>
      )}
    </div>
  );
}
