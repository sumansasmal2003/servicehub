"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Download,
  Landmark,
  Loader2,
  Lock,
  RefreshCw,
  Wallet,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface WalletPayload {
  ownerType: "business" | "technician" | "delivery";
  ownerName: string;
  minWithdrawal: number;
  wallet: {
    availableBalance: number;
    pendingLockedBalance: number;
    totalSettled: number;
  };
  beneficiary: {
    preferredMode: "bank_transfer" | "upi";
    accountHolderName: string;
    bankName: string;
    accountLast4: string;
    hasBankDetails: boolean;
    ifscCode: string;
    upiId: string;
    isVerified: boolean;
  } | null;
  payouts: Array<{
    id: string;
    payoutNumber: string;
    batchCode: string;
    amount: number;
    tdsAmount: number;
    netPayableAmount: number;
    payoutMode: "bank_transfer" | "upi";
    accountLast4: string;
    bankName: string;
    upiId: string;
    status: "pending" | "processing" | "settled" | "rejected";
    utrNumber: string;
    settlementChannel: string;
    rejectionReason: string;
    createdAt: string;
    settledAt: string | null;
  }>;
}

const MODE_OPTIONS: DropdownOption[] = [
  { value: "bank_transfer", label: "Bank Transfer (IMPS / NEFT)" },
  { value: "upi", label: "UPI Instant Transfer" },
];

const STATUS_BADGE: Record<string, string> = {
  pending: "border-amber-500 bg-amber-50 text-amber-900",
  processing: "border-[#09090b] bg-[#09090b] text-[#b3fc00]",
  settled: "border-[#09090b] bg-[#b3fc00] text-[#09090b]",
  rejected: "border-red-600 bg-red-50 text-red-700",
};

function formatInr(n: number) {
  return `₹${Number(n || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  })}`;
}

export function PayoutWalletPanel({
  scope,
  businessId,
  heading,
  subtitle,
}: {
  scope: "business" | "technician" | "delivery";
  businessId?: string;
  heading: string;
  subtitle: string;
}) {
  const [data, setData] = useState<WalletPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingBen, setSavingBen] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Beneficiary form state
  const [preferredMode, setPreferredMode] = useState("bank_transfer");
  const [accountHolderName, setAccountHolderName] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [upiId, setUpiId] = useState("");

  // Withdrawal form state
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawMode, setWithdrawMode] = useState("bank_transfer");

  const loadWallet = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ scope });
      if (businessId) qs.set("businessId", businessId);
      const res = await fetch(`/api/v1/payouts/wallet?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not load payout wallet.");
        return;
      }
      const d: WalletPayload = json.data;
      setData(d);

      if (d.beneficiary) {
        setPreferredMode(d.beneficiary.preferredMode);
        setWithdrawMode(d.beneficiary.preferredMode);
        setAccountHolderName(d.beneficiary.accountHolderName || "");
        setBankName(d.beneficiary.bankName || "");
        setIfscCode(d.beneficiary.ifscCode || "");
        setUpiId(d.beneficiary.upiId || "");
      }
      if (d.wallet.availableBalance >= d.minWithdrawal) {
        setWithdrawAmount((prev) => prev || String(d.wallet.availableBalance));
      }
    } catch {
      setError("Network error while loading payout wallet.");
    } finally {
      setLoading(false);
    }
  }, [scope, businessId]);

  useEffect(() => {
    loadWallet();
  }, [loadWallet]);

  async function handleSaveBeneficiary(e: FormEvent) {
    e.preventDefault();
    setSavingBen(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/v1/payouts/wallet", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope,
          businessId,
          preferredMode,
          accountHolderName: accountHolderName.trim(),
          bankName: bankName.trim(),
          accountNumber: accountNumber.trim(),
          ifscCode: ifscCode.trim().toUpperCase(),
          upiId: upiId.trim().toLowerCase(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not save beneficiary details.");
        return;
      }
      setNotice(json.data.message);
      setAccountNumber("");
      await loadWallet();
    } finally {
      setSavingBen(false);
    }
  }

  async function handleRequestWithdrawal(e: FormEvent) {
    e.preventDefault();
    setRequesting(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/v1/payouts/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope,
          businessId,
          amount: Number(withdrawAmount || 0),
          payoutMode: withdrawMode,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Withdrawal request failed.");
        return;
      }
      setNotice(json.data.message);
      setWithdrawAmount("");
      await loadWallet();
    } finally {
      setRequesting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            WALLET &amp; BANK SETTLEMENTS
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            {heading}
          </h1>
          <p className="mt-1 text-sm text-zinc-600">{subtitle}</p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={loadWallet}
          className="inline-flex h-10 items-center gap-1.5 border border-[#09090b] bg-white px-3.5 font-mono text-xs font-bold uppercase text-zinc-950 hover:bg-[#f7ffe6] disabled:opacity-55"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
          />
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

      {loading || !data ? (
        <div className="flex items-center justify-center border border-[#09090b] bg-white py-20 font-mono text-xs font-bold uppercase text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading payout wallet...
        </div>
      ) : (
        <>
          {/* KPI Strip */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[10px] font-bold uppercase text-zinc-400">
                  Available to Withdraw
                </p>
                <Wallet className="h-4 w-4 text-[#b3fc00]" />
              </div>
              <p className="mt-2 font-mono text-3xl font-extrabold tabular-nums text-[#b3fc00]">
                {formatInr(data.wallet.availableBalance)}
              </p>
              <p className="mt-1 font-mono text-[10px] text-zinc-400">
                Min withdrawal: {formatInr(data.minWithdrawal)}
              </p>
            </div>

            <div className="border border-[#09090b] bg-white p-5">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[10px] font-bold uppercase text-zinc-500">
                  Locked in Pending Payouts
                </p>
                <Lock className="h-4 w-4 text-amber-600" />
              </div>
              <p className="mt-2 font-mono text-3xl font-extrabold tabular-nums text-zinc-950">
                {formatInr(data.wallet.pendingLockedBalance)}
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Awaiting bank/UPI UTR confirmation
              </p>
            </div>

            <div className="border border-[#09090b] bg-white p-5">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[10px] font-bold uppercase text-zinc-500">
                  Lifetime Settled
                </p>
                <Building2 className="h-4 w-4 text-[#486500]" />
              </div>
              <p className="mt-2 font-mono text-3xl font-extrabold tabular-nums text-[#364c00]">
                {formatInr(data.wallet.totalSettled)}
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Transferred directly to bank / UPI
              </p>
            </div>
          </div>

          {/* Request Withdrawal + Beneficiary Setup */}
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Withdraw Form */}
            <form
              onSubmit={handleRequestWithdrawal}
              className="flex flex-col justify-between border border-[#09090b] bg-white p-6 lg:col-span-5"
            >
              <div className="space-y-4">
                <div className="flex items-center gap-2 border-b border-zinc-200 pb-3">
                  <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
                    <ArrowUpRight className="h-4 w-4 stroke-[2.5]" />
                  </span>
                  <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                    Request Payout Withdrawal
                  </h2>
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                    Withdrawal Amount (₹) *
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={data.minWithdrawal}
                      max={data.wallet.availableBalance}
                      step="any"
                      required
                      value={withdrawAmount}
                      onChange={(e) => setWithdrawAmount(e.target.value)}
                      placeholder={`Min ₹${data.minWithdrawal}`}
                      className="min-w-0 flex-1 border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-extrabold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                    <button
                      type="button"
                      disabled={data.wallet.availableBalance < data.minWithdrawal}
                      onClick={() =>
                        setWithdrawAmount(String(data.wallet.availableBalance))
                      }
                      className="border border-[#09090b] bg-[#f5f6f2] px-3 font-mono text-[10px] font-extrabold uppercase hover:bg-[#b3fc00] disabled:opacity-40"
                    >
                      MAX
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                    Payout Rail *
                  </label>
                  <AnimatedDropdown
                    options={MODE_OPTIONS}
                    value={withdrawMode}
                    onChange={setWithdrawMode}
                  />
                </div>

                {!data.beneficiary && (
                  <p className="border border-amber-500 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
                    Save your Bank Account or UPI ID on the right before
                    requesting your first payout.
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={
                  requesting ||
                  !data.beneficiary ||
                  data.wallet.availableBalance < data.minWithdrawal
                }
                className="mt-5 flex w-full items-center justify-center gap-2 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-45"
              >
                {requesting && <Loader2 className="h-4 w-4 animate-spin" />}
                Lock &amp; Request Payout
              </button>
            </form>

            {/* Beneficiary Bank / UPI Form */}
            <form
              onSubmit={handleSaveBeneficiary}
              className="border border-[#09090b] bg-white p-6 lg:col-span-7"
            >
              <div className="mb-4 flex items-center justify-between gap-2 border-b border-zinc-200 pb-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#09090b] text-[#b3fc00]">
                    <Landmark className="h-4 w-4" />
                  </span>
                  <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                    Bank &amp; UPI Beneficiary Details
                  </h2>
                </div>
                {data.beneficiary?.hasBankDetails && (
                  <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#121900]">
                    A/C ****{data.beneficiary.accountLast4}
                  </span>
                )}
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                    Preferred Mode
                  </label>
                  <AnimatedDropdown
                    options={MODE_OPTIONS}
                    value={preferredMode}
                    onChange={setPreferredMode}
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                    Account Holder Name
                  </label>
                  <input
                    type="text"
                    value={accountHolderName}
                    onChange={(e) => setAccountHolderName(e.target.value)}
                    placeholder="As per bank passbook"
                    className="w-full border border-zinc-300 px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                    Bank Name
                  </label>
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="e.g., HDFC Bank / SBI"
                    className="w-full border border-zinc-300 px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                    IFSC Code
                  </label>
                  <input
                    type="text"
                    value={ifscCode}
                    onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                    placeholder="SBIN0001234"
                    className="w-full border border-zinc-300 px-3 py-2 font-mono text-xs font-bold uppercase text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                    Account Number{" "}
                    {data.beneficiary?.hasBankDetails
                      ? "(leave blank to keep existing)"
                      : ""}
                  </label>
                  <input
                    type="text"
                    value={accountNumber}
                    onChange={(e) =>
                      setAccountNumber(e.target.value.replace(/\D/g, ""))
                    }
                    placeholder={
                      data.beneficiary?.hasBankDetails
                        ? `Saved: ****${data.beneficiary.accountLast4}`
                        : "9–18 digits"
                    }
                    className="w-full border border-zinc-300 px-3 py-2 font-mono text-xs font-bold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                    UPI ID (VPA)
                  </label>
                  <input
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value.toLowerCase())}
                    placeholder="merchant@okaxis"
                    className="w-full border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                </div>
              </div>

              <div className="mt-4 flex justify-end border-t border-zinc-200 pt-3.5">
                <button
                  type="submit"
                  disabled={savingBen}
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-4 py-2 font-mono text-[11px] font-extrabold uppercase text-[#b3fc00] hover:bg-zinc-800 disabled:opacity-55"
                >
                  {savingBen && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Beneficiary Details
                </button>
              </div>
            </form>
          </div>

          {/* Payout History Table (Desktop) + Cards (Mobile) */}
          <div className="border border-[#09090b] bg-white">
            <div className="border-b-2 border-[#b3fc00] bg-[#09090b] px-5 py-3 text-white">
              <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider">
                Withdrawal &amp; Settlement History ({data.payouts.length})
              </h2>
            </div>

            {data.payouts.length === 0 ? (
              <p className="p-10 text-center text-xs text-zinc-500">
                No payout withdrawals requested yet.
              </p>
            ) : (
              <>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-200 bg-[#f5f6f2] font-mono text-[10px] font-extrabold uppercase text-zinc-600">
                      <tr>
                        <th className="px-4 py-3">Payout #</th>
                        <th className="px-3 py-3">Requested</th>
                        <th className="px-3 py-3">Destination</th>
                        <th className="px-3 py-3 text-right">Net Amount</th>
                        <th className="px-3 py-3">Status</th>
                        <th className="px-3 py-3">UTR / Note</th>
                        <th className="px-4 py-3 text-right">Advice</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 font-mono tabular-nums">
                      {data.payouts.map((p) => (
                        <tr key={p.id} className="hover:bg-[#f7ffe6]">
                          <td className="px-4 py-3 font-bold text-zinc-950">
                            {p.payoutNumber}
                            {p.batchCode && (
                              <span className="block text-[9px] text-zinc-500">
                                {p.batchCode}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-zinc-600">
                            {new Date(p.createdAt).toLocaleDateString("en-IN")}
                          </td>
                          <td className="px-3 py-3 font-sans text-zinc-800">
                            {p.payoutMode === "upi"
                              ? `UPI: ${p.upiId}`
                              : `${p.bankName || "Bank"} ****${p.accountLast4}`}
                          </td>
                          <td className="px-3 py-3 text-right font-extrabold text-zinc-950">
                            {formatInr(p.netPayableAmount)}
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`inline-block border px-2 py-0.5 text-[9px] font-extrabold uppercase ${
                                STATUS_BADGE[p.status] || ""
                              }`}
                            >
                              {p.status}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-[11px] text-zinc-700">
                            {p.status === "settled"
                              ? p.utrNumber
                              : p.status === "rejected"
                              ? p.rejectionReason
                              : "In settlement queue"}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {p.status === "settled" ? (
                              <a
                                href={`/api/v1/documents/payout-advice/${p.id}/pdf`}
                                className="inline-flex items-center gap-1 border border-[#09090b] bg-[#09090b] px-2.5 py-1 text-[10px] font-extrabold uppercase text-[#b3fc00]"
                              >
                                <Download className="h-3 w-3" />
                                PDF
                              </a>
                            ) : (
                              <span className="text-zinc-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="divide-y divide-zinc-200 md:hidden">
                  {data.payouts.map((p) => (
                    <div key={p.id} className="space-y-2 p-4 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-mono font-extrabold text-zinc-950">
                            {p.payoutNumber}
                          </p>
                          <p className="text-[11px] text-zinc-600">
                            {p.payoutMode === "upi"
                              ? p.upiId
                              : `${p.bankName || "Bank"} ****${p.accountLast4}`}
                          </p>
                        </div>
                        <span
                          className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                            STATUS_BADGE[p.status] || ""
                          }`}
                        >
                          {p.status}
                        </span>
                      </div>
                      <div className="flex items-center justify-between font-mono">
                        <span className="text-sm font-extrabold text-zinc-950">
                          {formatInr(p.netPayableAmount)}
                        </span>
                        {p.status === "settled" && (
                          <a
                            href={`/api/v1/documents/payout-advice/${p.id}/pdf`}
                            className="inline-flex items-center gap-1 border border-[#09090b] bg-[#09090b] px-2.5 py-1 text-[10px] font-extrabold uppercase text-[#b3fc00]"
                          >
                            <Download className="h-3 w-3" />
                            Advice PDF
                          </a>
                        )}
                      </div>
                      {(p.utrNumber || p.rejectionReason) && (
                        <p className="font-mono text-[10px] text-zinc-600">
                          {p.utrNumber
                            ? `UTR: ${p.utrNumber}`
                            : `Rejected: ${p.rejectionReason}`}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
