"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Bike,
  Building2,
  Download,
  IndianRupee,
  Layers,
  Loader2,
  ReceiptText,
  RefreshCw,
  Search,
  Users,
  Wrench,
  X,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";
import type {
  AdminEntityLedgerSummary,
  LedgerRowDTO,
  LedgerSummaryDTO,
} from "@/lib/ledger-service";
import type { LedgerEntityType } from "@/models/LedgerEntry";

type AdminTab = "all" | LedgerEntityType;

const ENTITY_TABS: Array<{
  key: AdminTab;
  label: string;
  icon: typeof Layers;
}> = [
  { key: "all", label: "All Platform", icon: Layers },
  { key: "business", label: "Businesses", icon: Building2 },
  { key: "technician", label: "Technicians", icon: Wrench },
  { key: "delivery_partner", label: "Delivery Partners", icon: Bike },
  { key: "customer", label: "Customers", icon: Users },
];

const DIRECTION_OPTIONS: DropdownOption[] = [
  { value: "all", label: "All Directions" },
  { value: "credit", label: "Credits" },
  { value: "debit", label: "Debits" },
];

const STATUS_OPTIONS: DropdownOption[] = [
  { value: "all", label: "All Statuses" },
  { value: "posted", label: "Posted" },
  { value: "pending", label: "Pending" },
  { value: "reversed", label: "Reversed" },
];

function statusClass(status: string): string {
  if (status === "posted" || status === "approved" || status === "active") {
    return "border-[#09090b] bg-[#b3fc00] text-[#09090b]";
  }
  if (status === "pending") {
    return "border-amber-600 bg-amber-50 text-amber-900";
  }
  return "border-zinc-400 bg-zinc-200 text-zinc-700";
}

function entityBadge(type: LedgerEntityType): string {
  switch (type) {
    case "business":
      return "border-[#09090b] bg-[#09090b] text-[#b3fc00]";
    case "technician":
      return "border-[#09090b] bg-[#f7ffe6] text-[#121900]";
    case "delivery_partner":
      return "border-[#09090b] bg-[#b3fc00] text-[#09090b]";
    default:
      return "border-zinc-300 bg-[#f5f6f2] text-zinc-800";
  }
}

function exportAdminCsv(rows: LedgerRowDTO[], tab: string) {
  const headers = [
    "Date",
    "Entity Type",
    "Account",
    "Business",
    "Reference",
    "Category",
    "Direction",
    "Status",
    "Gross (INR)",
    "Platform Fee (INR)",
    "Net Amount (INR)",
    "Running Balance (INR)",
    "Description",
  ];
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [
    headers.map(esc).join(","),
    ...rows.map((r) =>
      [
        new Date(r.occurredAt).toLocaleString("en-IN"),
        r.entityType,
        r.entityName,
        r.businessName,
        r.referenceNumber || r.entryNumber,
        r.category,
        r.direction,
        r.status,
        r.grossAmount,
        r.platformFee,
        r.netAmount,
        r.runningBalance,
        r.description,
      ]
        .map(esc)
        .join(",")
    ),
  ];

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `admin-ledger-${tab}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function AdminGlobalLedgerPage() {
  const [activeTab, setActiveTab] = useState<AdminTab>("business");
  const [selectedEntity, setSelectedEntity] =
    useState<AdminEntityLedgerSummary | null>(null);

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
  const [entities, setEntities] = useState<AdminEntityLedgerSummary[]>([]);
  const [entries, setEntries] = useState<LedgerRowDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Filters
  const [entitySearch, setEntitySearch] = useState("");
  const [txSearch, setTxSearch] = useState("");
  const [direction, setDirection] = useState("all");
  const [status, setStatus] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const loadAdminLedger = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ entityType: activeTab });
      if (selectedEntity && selectedEntity.entityType === activeTab) {
        qs.set("entityId", selectedEntity.entityId);
      }
      if (direction !== "all") qs.set("direction", direction);
      if (status !== "all") qs.set("status", status);
      if (txSearch.trim()) qs.set("q", txSearch.trim());
      if (fromDate) qs.set("from", fromDate);
      if (toDate) qs.set("to", toDate);

      const res = await fetch(`/api/v1/admin/ledger?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not load admin ledger.");
        return;
      }

      setSummary(json.data.summary);
      setEntries(json.data.entries || []);
      setEntities(json.data.entities || []);
    } catch {
      setError("Network error while loading admin ledger.");
    } finally {
      setLoading(false);
    }
  }, [activeTab, selectedEntity, direction, status, txSearch, fromDate, toDate]);

  useEffect(() => {
    const timer = setTimeout(loadAdminLedger, 200);
    return () => clearTimeout(timer);
  }, [loadAdminLedger]);

  function handleSwitchTab(nextTab: AdminTab) {
    setActiveTab(nextTab);
    setSelectedEntity(null);
    setEntitySearch("");
  }

  const visibleEntities = entities.filter((ent) => {
    const q = entitySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      ent.name.toLowerCase().includes(q) ||
      ent.subtitle.toLowerCase().includes(q)
    );
  });

  const isCustomerTab = activeTab === "customer";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            GLOBAL FINANCIAL AUDIT
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Platform Revenue &amp; Earnings Ledger
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Complete financial audit across every Business, Technician, Delivery
            Partner, and Customer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={entries.length === 0}
            onClick={() => exportAdminCsv(entries, activeTab)}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-zinc-950 hover:bg-[#f7ffe6] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5 text-[#486500]" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={loadAdminLedger}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync All Ledgers
          </button>
        </div>
      </div>

      {/* Entity Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#09090b] pb-3.5">
        {ENTITY_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => handleSwitchTab(tab.key)}
              className={`inline-flex items-center gap-2 border px-4 py-2 font-mono text-xs font-extrabold uppercase tracking-wider transition-colors ${
                active
                  ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                  : "border-zinc-300 bg-white text-zinc-700 hover:border-[#09090b] hover:bg-[#f7ffe6] hover:text-[#09090b]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Selected Entity Drilldown Banner */}
      {selectedEntity && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-[#09090b] bg-[#f7ffe6] px-5 py-3.5 shadow-[4px_4px_0px_#09090b]">
          <div>
            <p className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#364c00]">
              Viewing Individual Ledger ·{" "}
              {selectedEntity.entityType.replace(/_/g, " ")}
            </p>
            <p className="mt-0.5 text-sm font-extrabold text-zinc-950">
              {selectedEntity.name}{" "}
              <span className="font-mono text-xs font-normal text-zinc-600">
                ({selectedEntity.subtitle})
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSelectedEntity(null)}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#b3fc00]"
          >
            <X className="h-3.5 w-3.5" />
            Show All {activeTab.replace(/_/g, " ")}s
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Gross Volume
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
              <IndianRupee className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-extrabold text-zinc-950">
            ₹{summary.grossVolume.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 font-mono text-[11px] text-zinc-500">
            {summary.totalEntries} ledger entries
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              {isCustomerTab ? "Customer Refunds" : "Total Credits Earned"}
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f7ffe6] text-[#364c00]">
              <ArrowDownLeft className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-extrabold text-zinc-950">
            ₹{summary.totalCredits.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 font-mono text-[11px] text-zinc-500">
            Pending: ₹{summary.pendingCredits.toLocaleString("en-IN")}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              {isCustomerTab ? "Total Customer Spend" : "Payouts Settled"}
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
              <ArrowUpRight className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-extrabold text-zinc-950">
            ₹
            {(isCustomerTab
              ? summary.totalDebits
              : summary.paidPayouts
            ).toLocaleString("en-IN")}
          </p>
          <p className="mt-1 font-mono text-[11px] text-zinc-500">
            {isCustomerTab
              ? "Verified orders & services"
              : `Pending payouts: ₹${summary.pendingPayouts.toLocaleString("en-IN")}`}
          </p>
        </div>

        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Platform Commission
            </p>
            <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
              <ReceiptText className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-extrabold text-[#b3fc00]">
            ₹{summary.totalPlatformFees.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 font-mono text-[11px] text-zinc-400">
            Across posted revenue entries
          </p>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 border border-red-600 bg-red-50 p-3.5 text-xs font-semibold text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Per-Account Directory Table */}
      {activeTab !== "all" && !selectedEntity && (
        <div className="overflow-hidden border border-[#09090b] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#09090b] bg-[#f5f6f2] px-5 py-4">
            <div>
              <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                Every {activeTab.replace(/_/g, " ")} ({visibleEntities.length})
              </h2>
              <p className="mt-0.5 text-xs text-zinc-600">
                Select any account to inspect its complete itemized transaction
                ledger below.
              </p>
            </div>
            <div className="relative w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={entitySearch}
                onChange={(e) => setEntitySearch(e.target.value)}
                placeholder={`Filter ${activeTab.replace(/_/g, " ")}s...`}
                className="w-full border border-zinc-300 bg-white py-2 pl-8 pr-3 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
            </div>
          </div>

          <div className="max-h-96 overflow-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b-2 border-[#b3fc00] bg-[#09090b] font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-300">
                <tr>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Entries</th>
                  <th className="px-4 py-3 text-right">
                    {isCustomerTab ? "Total Spent" : "Net Earned"}
                  </th>
                  <th className="px-4 py-3 text-right">
                    {isCustomerTab ? "Refunded" : "Payouts Paid"}
                  </th>
                  <th className="px-4 py-3 text-right text-[#b3fc00]">
                    {isCustomerTab ? "Net Spend" : "Wallet / Balance"}
                  </th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {visibleEntities.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-10 text-center font-semibold text-zinc-500"
                    >
                      No matching accounts found.
                    </td>
                  </tr>
                ) : (
                  visibleEntities.map((ent) => (
                    <tr
                      key={ent.entityId}
                      className="transition-colors hover:bg-[#f7ffe6]/60"
                    >
                      <td className="px-4 py-3">
                        <p className="font-extrabold text-zinc-950">
                          {ent.name}
                        </p>
                        <p className="font-mono text-[10px] text-zinc-500">
                          {ent.subtitle}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${statusClass(
                            ent.status
                          )}`}
                        >
                          {ent.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-zinc-800">
                        {ent.entryCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-extrabold text-[#364c00]">
                        ₹
                        {(isCustomerTab
                          ? ent.totalDebits
                          : ent.totalCredits
                        ).toLocaleString("en-IN")}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-zinc-700">
                        ₹
                        {(isCustomerTab
                          ? ent.totalCredits
                          : ent.paidPayouts
                        ).toLocaleString("en-IN")}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-extrabold text-zinc-950">
                        ₹
                        {(ent.walletBalance ?? ent.netBalance).toLocaleString(
                          "en-IN"
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedEntity(ent)}
                          className="border border-[#09090b] bg-[#f7ffe6] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#b3fc00]"
                        >
                          View Ledger
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Transaction Filter Bar */}
      <div className="grid gap-3 border border-[#09090b] bg-white p-4 md:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={txSearch}
            onChange={(e) => setTxSearch(e.target.value)}
            placeholder="Search order #, booking #, payout #, account..."
            className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />
        </div>

        <AnimatedDropdown
          options={DIRECTION_OPTIONS}
          value={direction}
          onChange={setDirection}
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

      {/* Itemized Ledger Table */}
      <div className="overflow-hidden border border-[#09090b] bg-white">
        {loading ? (
          <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
            Syncing platform financial ledger...
          </div>
        ) : entries.length === 0 ? (
          <div className="p-14 text-center">
            <ReceiptText className="mx-auto h-9 w-9 text-zinc-400" />
            <p className="mt-3 text-sm font-extrabold text-zinc-950">
              No ledger entries match your filter
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b-2 border-[#b3fc00] bg-[#09090b] font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-300">
                  <th className="px-4 py-3.5">Date</th>
                  <th className="px-4 py-3.5">Account / Role</th>
                  <th className="px-4 py-3.5">Reference</th>
                  <th className="px-4 py-3.5">Particulars</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Gross / Fee</th>
                  <th className="px-4 py-3.5 text-right text-[#b3fc00]">
                    Amount
                  </th>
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

                    <td className="px-4 py-3.5">
                      <p className="font-extrabold text-zinc-950">
                        {row.entityName || "Account"}
                      </p>
                      <span
                        className={`mt-1 inline-block border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${entityBadge(
                          row.entityType
                        )}`}
                      >
                        {row.entityType.replace(/_/g, " ")}
                      </span>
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
                        {row.description}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5">
                      <span
                        className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${statusClass(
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
                      {row.platformFee > 0 && (
                        <p className="text-[10px] font-semibold text-amber-700">
                          Fee ₹{row.platformFee.toLocaleString("en-IN")}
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
