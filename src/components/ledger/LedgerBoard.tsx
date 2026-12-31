"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  IndianRupee,
  Loader2,
  ReceiptText,
  RefreshCw,
  Search,
  Wallet,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";
import type { LedgerRowDTO, LedgerSummaryDTO } from "@/lib/ledger-service";

interface LedgerBoardProps {
  endpoint: string;
  title: string;
  subtitle: string;
  mode: "business" | "technician" | "delivery_partner";
  categoryOptions: DropdownOption[];
}

const DIRECTION_OPTIONS: DropdownOption[] = [
  { value: "all", label: "All Directions" },
  { value: "credit", label: "Credits (Earnings)" },
  { value: "debit", label: "Debits (Payouts)" },
];

const STATUS_OPTIONS: DropdownOption[] = [
  { value: "all", label: "All Statuses" },
  { value: "posted", label: "Posted / Settled" },
  { value: "pending", label: "Pending" },
  { value: "reversed", label: "Reversed" },
];

function categoryLabel(cat: string): string {
  return cat
    .replace(/_/g, " ")
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

function statusBadgeClass(status: string): string {
  if (status === "posted") {
    return "border-[#09090b] bg-[#b3fc00] text-[#09090b]";
  }
  if (status === "pending") {
    return "border-amber-600 bg-amber-50 text-amber-900";
  }
  return "border-zinc-400 bg-zinc-200 text-zinc-700";
}

function exportLedgerCsv(rows: LedgerRowDTO[], filename: string) {
  const headers = [
    "Date",
    "Entry #",
    "Reference",
    "Category",
    "Direction",
    "Status",
    "Counterparty",
    "Gross (INR)",
    "Platform Fee (INR)",
    "Deduction (INR)",
    "Net Amount (INR)",
    "Running Balance (INR)",
    "Description",
  ];

  const escape = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

  const lines = [
    headers.map(escape).join(","),
    ...rows.map((r) =>
      [
        new Date(r.occurredAt).toLocaleString("en-IN"),
        r.entryNumber,
        r.referenceNumber,
        categoryLabel(r.category),
        r.direction.toUpperCase(),
        r.status.toUpperCase(),
        r.counterpartyName,
        r.grossAmount,
        r.platformFee,
        r.deliveryDeduction,
        r.direction === "debit" ? -r.netAmount : r.netAmount,
        r.runningBalance,
        r.description,
      ]
        .map(escape)
        .join(",")
    ),
  ];

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function LedgerBoard({
  endpoint,
  title,
  subtitle,
  mode,
  categoryOptions,
}: LedgerBoardProps) {
  const [summary, setSummary] = useState<LedgerSummaryDTO>({
    totalEntries: 0,
    grossVolume: 0,
    totalCredits: 0,
    totalDebits: 0,
    totalPlatformFees: 0,
    totalDeliveryDeductions: 0,
    pendingCredits: 0,
    pendingPayouts: 0,
    paidPayouts: 0,
    netBalance: 0,
    walletBalance: null,
  });
  const [entries, setEntries] = useState<LedgerRowDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Filters
  const [search, setSearch] = useState("");
  const [direction, setDirection] = useState("all");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const loadLedger = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      if (direction !== "all") qs.set("direction", direction);
      if (category !== "all") qs.set("category", category);
      if (status !== "all") qs.set("status", status);
      if (search.trim()) qs.set("q", search.trim());
      if (fromDate) qs.set("from", fromDate);
      if (toDate) qs.set("to", toDate);

      const res = await fetch(`${endpoint}?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not load financial ledger.");
        return;
      }
      setSummary(json.data.summary);
      setEntries(json.data.entries || []);
    } catch {
      setError("Network error while loading ledger.");
    } finally {
      setLoading(false);
    }
  }, [endpoint, direction, category, status, search, fromDate, toDate]);

  useEffect(() => {
    const timer = setTimeout(loadLedger, 200);
    return () => clearTimeout(timer);
  }, [loadLedger]);

  const modeEyebrow =
    mode === "business"
      ? "BUSINESS AUDIT LEDGER"
      : mode === "technician"
      ? "TECHNICIAN EARNINGS LEDGER"
      : "FLEET EARNINGS LEDGER";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            {modeEyebrow}
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            {title}
          </h1>
          <p className="mt-1 text-sm text-zinc-600">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={entries.length === 0}
            onClick={() =>
              exportLedgerCsv(
                entries,
                `${mode}-ledger-${new Date().toISOString().slice(0, 10)}.csv`
              )
            }
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-4 py-2.5 font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-950 transition-colors hover:bg-[#f7ffe6] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5 text-[#486500]" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={loadLedger}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync Ledger
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              {mode === "business" ? "Net Credited Revenue" : "Total Net Earned"}
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f7ffe6] text-[#364c00]">
              <ArrowDownLeft className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-extrabold tracking-tight text-zinc-950">
            ₹{summary.totalCredits.toLocaleString("en-IN")}
          </p>
          <p className="mt-1.5 font-mono text-[11px] text-zinc-500">
            {summary.pendingCredits > 0
              ? `₹${summary.pendingCredits.toLocaleString("en-IN")} pending settlement`
              : `Gross ₹${summary.grossVolume.toLocaleString("en-IN")}`}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Payouts Withdrawn
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
              <ArrowUpRight className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-extrabold tracking-tight text-zinc-950">
            ₹{summary.paidPayouts.toLocaleString("en-IN")}
          </p>
          <p className="mt-1.5 font-mono text-[11px] text-zinc-500">
            {summary.pendingPayouts > 0
              ? `₹${summary.pendingPayouts.toLocaleString("en-IN")} processing`
              : "No pending withdrawals"}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              {mode === "business" ? "Platform & Fleet Fees" : "Ledger Entries"}
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-amber-600 bg-amber-50 text-amber-800">
              <IndianRupee className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-extrabold tracking-tight text-zinc-950">
            {mode === "business"
              ? `₹${(
                  summary.totalPlatformFees + summary.totalDeliveryDeductions
                ).toLocaleString("en-IN")}`
              : summary.totalEntries}
          </p>
          <p className="mt-1.5 font-mono text-[11px] text-zinc-500">
            {mode === "business"
              ? `Comm ₹${summary.totalPlatformFees.toLocaleString("en-IN")} · Fleet ₹${summary.totalDeliveryDeductions.toLocaleString("en-IN")}`
              : "Audited transactions"}
          </p>
        </div>

        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Current Wallet Balance
            </p>
            <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-extrabold tracking-tight text-[#b3fc00]">
            ₹
            {(summary.walletBalance ?? summary.netBalance).toLocaleString(
              "en-IN"
            )}
          </p>
          <p className="mt-1.5 font-mono text-[11px] text-zinc-400">
            Ledger Net: ₹{summary.netBalance.toLocaleString("en-IN")}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="grid gap-3 border border-[#09090b] bg-white p-4 md:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search reference #, entry #, customer..."
            className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />
        </div>

        <AnimatedDropdown
          options={DIRECTION_OPTIONS}
          value={direction}
          onChange={setDirection}
        />

        <AnimatedDropdown
          options={categoryOptions}
          value={category}
          onChange={setCategory}
        />

        <AnimatedDropdown
          options={STATUS_OPTIONS}
          value={status}
          onChange={setStatus}
        />

        <div className="grid grid-cols-2 gap-1.5">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="From date"
            className="w-full border border-zinc-300 bg-white px-2 py-2 font-mono text-[11px] text-zinc-800 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            aria-label="To date"
            className="w-full border border-zinc-300 bg-white px-2 py-2 font-mono text-[11px] text-zinc-800 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 border border-red-600 bg-red-50 p-3.5 text-xs font-semibold text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Ledger Table */}
      <div className="overflow-hidden border border-[#09090b] bg-white">
        {loading ? (
          <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
            Reconciling financial ledger...
          </div>
        ) : entries.length === 0 ? (
          <div className="p-14 text-center">
            <ReceiptText className="mx-auto h-9 w-9 text-zinc-400" />
            <p className="mt-3 text-sm font-extrabold text-zinc-950">
              No ledger transactions found
            </p>
            <p className="mt-1 text-xs text-zinc-600">
              Completed orders, service jobs, invoices, and payout withdrawals
              appear here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b-2 border-[#b3fc00] bg-[#09090b] font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-300">
                  <th className="px-4 py-3.5">Date &amp; Time</th>
                  <th className="px-4 py-3.5">Entry / Reference</th>
                  <th className="px-4 py-3.5">Particulars</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Gross / Fees</th>
                  <th className="px-4 py-3.5 text-right text-[#b3fc00]">
                    Credit / Debit
                  </th>
                  <th className="px-4 py-3.5 text-right">Running Bal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {entries.map((row) => (
                  <tr
                    key={row.id}
                    className="transition-colors hover:bg-[#f7ffe6]/60"
                  >
                    <td className="whitespace-nowrap px-4 py-3.5 text-zinc-600">
                      <p className="font-mono font-bold text-zinc-950">
                        {new Date(row.occurredAt).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </p>
                      <p className="font-mono text-[10px] text-zinc-500">
                        {new Date(row.occurredAt).toLocaleTimeString("en-IN", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5">
                      <p className="font-mono font-extrabold text-zinc-950">
                        {row.referenceNumber || row.entryNumber}
                      </p>
                      <p className="font-mono text-[10px] text-zinc-500">
                        {row.entryNumber}
                      </p>
                    </td>

                    <td className="max-w-xs px-4 py-3.5">
                      <p className="font-bold text-zinc-950">{row.title}</p>
                      <p className="mt-0.5 text-[11px] text-zinc-600">
                        {row.counterpartyName
                          ? `${row.counterpartyName} · `
                          : ""}
                        {row.description}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5">
                      <span
                        className={`inline-flex border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${statusBadgeClass(
                          row.status
                        )}`}
                      >
                        {row.status}
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono text-zinc-700">
                      <p className="font-bold text-zinc-900">
                        ₹{row.grossAmount.toLocaleString("en-IN")}
                      </p>
                      {(row.platformFee > 0 || row.deliveryDeduction > 0) && (
                        <p className="text-[10px] text-zinc-500">
                          -₹
                          {(
                            row.platformFee + row.deliveryDeduction
                          ).toLocaleString("en-IN")}{" "}
                          fees
                        </p>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <span
                        className={`font-mono text-sm font-extrabold ${
                          row.status === "reversed"
                            ? "text-zinc-400 line-through"
                            : row.direction === "credit"
                            ? "text-[#364c00]"
                            : "text-red-600"
                        }`}
                      >
                        {row.direction === "credit" ? "+" : "-"}₹
                        {row.netAmount.toLocaleString("en-IN")}
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono font-extrabold text-zinc-950">
                      ₹{row.runningBalance.toLocaleString("en-IN")}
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
