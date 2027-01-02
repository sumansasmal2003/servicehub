"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  ReceiptText,
  RefreshCw,
  Search,
} from "lucide-react";

interface Gstr1Summary {
  totalInvoices: number;
  voidInvoices: number;
  b2bCount: number;
  b2clCount: number;
  b2csInvoiceCount: number;
  totalTaxableValue: number;
  totalIgst: number;
  totalCgst: number;
  totalSgst: number;
  totalTax: number;
  totalInvoiceValue: number;
}

interface TaxExportPayload {
  gstr1: {
    month: string;
    periodLabel: string;
    business: {
      name: string;
      gstin: string;
      placeOfSupply: string;
      isGstRegistered: boolean;
    };
    summary: Gstr1Summary;
    b2b: Array<{
      recipientGstin: string;
      receiverName: string;
      invoiceNumber: string;
      invoiceDate: string;
      invoiceValue: number;
      placeOfSupply: string;
      taxRate: number;
      taxableValue: number;
      igstAmount: number;
      cgstAmount: number;
      sgstAmount: number;
    }>;
    b2cl: Array<{
      invoiceNumber: string;
      invoiceDate: string;
      invoiceValue: number;
      placeOfSupply: string;
      taxRate: number;
      taxableValue: number;
      igstAmount: number;
    }>;
    b2cs: Array<{
      placeOfSupply: string;
      taxRate: number;
      taxableValue: number;
      igstAmount: number;
      cgstAmount: number;
      sgstAmount: number;
      invoiceCount: number;
    }>;
    hsn: Array<{
      hsnCode: string;
      description: string;
      uqc: string;
      totalQuantity: number;
      taxRate: number;
      taxableValue: number;
      igstAmount: number;
      cgstAmount: number;
      sgstAmount: number;
      totalValue: number;
    }>;
    docsIssued: {
      srNoFrom: string;
      srNoTo: string;
      totalNumber: number;
      cancelled: number;
      netIssued: number;
    };
  };
  commission: {
    month: string;
    periodLabel: string;
    totals: {
      transactionsCount: number;
      ordersCount: number;
      bookingsCount: number;
      amcCount: number;
      grossGmv: number;
      taxCollected: number;
      promoDiscount: number;
      platformCommission: number;
      gstOnCommission: number;
      totalPlatformRevenueWithGst: number;
      ecomTcsAmount: number;
      technicianPayout: number;
      businessNetSettlement: number;
    };
    transactions: Array<{
      date: string;
      sourceType: "order" | "booking" | "amc";
      referenceNumber: string;
      paymentStatus: string;
      grossAmount: number;
      platformCommission: number;
      gstOnCommission: number;
      ecomTcsAmount: number;
      technicianPayout: number;
      businessNetSettlement: number;
    }>;
  };
}

function currentMonthYyyyMm(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function formatInr(amount: number): string {
  return `₹${Number(amount || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  })}`;
}

function BusinessTaxReportsContent() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;

  const [month, setMonth] = useState(currentMonthYyyyMm);
  const [tab, setTab] = useState<"gstr1" | "commission">("gstr1");
  const [gstrTab, setGstrTab] = useState<"b2cs" | "b2b" | "b2cl" | "hsn">(
    "b2cs"
  );
  const [txSourceFilter, setTxSourceFilter] = useState<
    "all" | "order" | "booking" | "amc"
  >("all");
  const [txSearch, setTxSearch] = useState("");
  const [data, setData] = useState<TaxExportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/tax/exports?month=${encodeURIComponent(
          month
        )}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not load tax statements.");
        return;
      }
      setData(json.data);
    } catch {
      setError("Network error while loading tax reports.");
    } finally {
      setLoading(false);
    }
  }, [businessId, month]);

  useEffect(() => {
    if (businessId) loadReports();
  }, [businessId, loadReports]);

  const filteredTransactions = useMemo(() => {
    if (!data) return [];
    const q = txSearch.trim().toLowerCase();
    return data.commission.transactions.filter((t) => {
      if (txSourceFilter !== "all" && t.sourceType !== txSourceFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.referenceNumber.toLowerCase().includes(q) ||
        t.paymentStatus.toLowerCase().includes(q) ||
        t.date.toLowerCase().includes(q)
      );
    });
  }, [data, txSearch, txSourceFilter]);

  const baseDownloadUrl = `/api/v1/business/${businessId}/tax/exports?month=${encodeURIComponent(
    month
  )}`;

  const b2clRows = data?.gstr1.b2cl ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            TAX COMPLIANCE &amp; FILINGS
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            GSTR-1 &amp; Commission Statements
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Export monthly GSTR-1 workbooks (B2B, B2CL, B2CS, HSN, Docs),
            commission ledgers, and ITC tax invoice PDFs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            aria-label="Select reporting month"
            className="h-10 border border-[#09090b] bg-white px-3 font-mono text-xs font-extrabold text-zinc-950 focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />

          <button
            type="button"
            disabled={loading}
            onClick={loadReports}
            className="inline-flex h-10 items-center gap-1.5 border border-[#09090b] bg-white px-3.5 font-mono text-xs font-bold uppercase text-zinc-950 transition-colors hover:bg-[#f7ffe6] disabled:opacity-55"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 border border-red-600 bg-red-50 p-3.5 text-xs font-semibold text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading || !data ? (
        <div className="flex items-center justify-center border border-[#09090b] bg-white py-24 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Compiling GST &amp; commission ledgers...
        </div>
      ) : (
        <>
          {/* Supplier GSTIN Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border border-[#09090b] bg-[#f7ffe6] px-5 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono font-bold text-[#121900]">
              <span>SUPPLIER: {data.gstr1.business.name}</span>
              <span>GSTIN: {data.gstr1.business.gstin}</span>
              <span>HOME STATE: {data.gstr1.business.placeOfSupply}</span>
            </div>
            <span className="border border-[#09090b] bg-[#09090b] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#b3fc00]">
              {data.gstr1.periodLabel}
            </span>
          </div>

          {!data.gstr1.business.isGstRegistered && (
            <div className="flex items-start gap-2.5 border border-amber-600 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>
                Your business GSTIN is currently set to{" "}
                <strong className="font-mono">UNREGISTERED</strong>. Add your
                15-character GSTIN under Business Settings to include it on
                GSTR-1 filings and claim ITC on platform commission invoices.
              </span>
            </div>
          )}

          {/* Primary Tab Switcher + Quick Exports */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="grid w-full grid-cols-1 border border-[#09090b] bg-white p-0.5 sm:inline-flex sm:w-auto">
              <button
                type="button"
                onClick={() => setTab("gstr1")}
                className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 font-mono text-xs font-extrabold uppercase tracking-wider transition-colors ${
                  tab === "gstr1"
                    ? "bg-[#b3fc00] text-[#09090b]"
                    : "text-zinc-600 hover:text-zinc-950"
                }`}
              >
                <ReceiptText className="h-3.5 w-3.5 shrink-0" />
                GSTR-1 Outward ({data.gstr1.summary.totalInvoices})
              </button>
              <button
                type="button"
                onClick={() => setTab("commission")}
                className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 font-mono text-xs font-extrabold uppercase tracking-wider transition-colors ${
                  tab === "commission"
                    ? "bg-[#b3fc00] text-[#09090b]"
                    : "text-zinc-600 hover:text-zinc-950"
                }`}
              >
                <FileText className="h-3.5 w-3.5 shrink-0" />
                Commission Statement ({data.commission.totals.transactionsCount})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {tab === "gstr1" ? (
                <>
                  <a
                    href={`${baseDownloadUrl}&format=xlsx&report=gstr1`}
                    className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    GSTR-1 (.xlsx)
                  </a>
                  <a
                    href={`${baseDownloadUrl}&format=csv&section=${gstrTab}`}
                    className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2 font-mono text-[11px] font-bold uppercase text-zinc-950 transition-colors hover:bg-[#f7ffe6]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {gstrTab.toUpperCase()} CSV
                  </a>
                  <a
                    href={`${baseDownloadUrl}&format=csv&section=docs`}
                    className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2 font-mono text-[11px] font-bold uppercase text-zinc-950 transition-colors hover:bg-[#f7ffe6]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Docs CSV
                  </a>
                </>
              ) : (
                <>
                  <a
                    href={`${baseDownloadUrl}&format=xlsx&report=commission`}
                    className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    Commission (.xlsx)
                  </a>
                  {data.commission.totals.platformCommission > 0 && (
                    <a
                      href={`/api/v1/business/${businessId}/tax/commission-invoice?month=${encodeURIComponent(
                        month
                      )}`}
                      className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-4 py-2 font-mono text-[11px] font-extrabold uppercase text-[#b3fc00] transition-colors hover:bg-zinc-800"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      ITC Tax Invoice PDF
                    </a>
                  )}
                  <a
                    href={`${baseDownloadUrl}&format=csv&section=commission`}
                    className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2 font-mono text-[11px] font-bold uppercase text-zinc-950 transition-colors hover:bg-[#f7ffe6]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Ledger CSV
                  </a>
                </>
              )}
            </div>
          </div>

          {tab === "gstr1" ? (
            <div className="space-y-5">
              {/* GSTR-1 KPI Strip */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Total Output GST
                  </p>
                  <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-[#b3fc00]">
                    {formatInr(data.gstr1.summary.totalTax)}
                  </p>
                  <p className="mt-1.5 font-mono text-[10px] text-zinc-400">
                    CGST {formatInr(data.gstr1.summary.totalCgst)} · SGST{" "}
                    {formatInr(data.gstr1.summary.totalSgst)} · IGST{" "}
                    {formatInr(data.gstr1.summary.totalIgst)}
                  </p>
                </div>

                <div className="border border-[#09090b] bg-white p-5">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    Taxable Outward Value
                  </p>
                  <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-zinc-950">
                    {formatInr(data.gstr1.summary.totalTaxableValue)}
                  </p>
                  <p className="mt-1.5 text-xs text-zinc-600">
                    Gross {formatInr(data.gstr1.summary.totalInvoiceValue)}
                  </p>
                </div>

                <div className="border border-[#09090b] bg-white p-5">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    B2B vs B2C Split
                  </p>
                  <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-zinc-950">
                    {data.gstr1.summary.b2bCount} /{" "}
                    {data.gstr1.summary.b2csInvoiceCount}
                  </p>
                  <p className="mt-1.5 text-xs text-zinc-600">
                    B2B rows / B2CS invoices ({data.gstr1.summary.b2clCount}{" "}
                    B2CL)
                  </p>
                </div>

                <div className="border border-[#09090b] bg-white p-5">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    Invoice Series
                  </p>
                  <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-zinc-950">
                    {data.gstr1.docsIssued.netIssued}{" "}
                    <span className="text-sm font-bold text-zinc-500">
                      Issued
                    </span>
                  </p>
                  <p className="mt-1.5 truncate font-mono text-[10px] text-zinc-500">
                    {data.gstr1.docsIssued.srNoFrom} →{" "}
                    {data.gstr1.docsIssued.srNoTo} (
                    {data.gstr1.docsIssued.cancelled} void)
                  </p>
                </div>
              </div>

              {/* GSTR-1 Sub-Tabs */}
              <div className="border border-[#09090b] bg-white">
                <div className="flex flex-wrap items-center gap-1 border-b border-[#09090b] bg-[#f5f6f2] p-2">
                  {(
                    [
                      {
                        key: "b2cs",
                        label: `B2CS (${data.gstr1.b2cs.length})`,
                      },
                      {
                        key: "b2b",
                        label: `B2B (${data.gstr1.b2b.length})`,
                      },
                      {
                        key: "b2cl",
                        label: `B2CL (${b2clRows.length})`,
                      },
                      {
                        key: "hsn",
                        label: `HSN / SAC (${data.gstr1.hsn.length})`,
                      },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setGstrTab(t.key)}
                      className={`px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase transition-colors ${
                        gstrTab === t.key
                          ? "bg-[#09090b] text-[#b3fc00]"
                          : "text-zinc-700 hover:bg-white"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {/* B2CS */}
                {gstrTab === "b2cs" && (
                  <>
                    {data.gstr1.b2cs.length === 0 ? (
                      <p className="p-10 text-center text-xs text-zinc-500">
                        No B2CS invoices for {data.gstr1.periodLabel}.
                      </p>
                    ) : (
                      <>
                        <div className="hidden overflow-x-auto md:block">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-zinc-200 bg-[#f5f6f2] font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-600">
                              <tr>
                                <th className="px-4 py-3">Place of Supply</th>
                                <th className="px-4 py-3 text-right">Rate</th>
                                <th className="px-4 py-3 text-right">
                                  Invoices
                                </th>
                                <th className="px-4 py-3 text-right">
                                  Taxable
                                </th>
                                <th className="px-4 py-3 text-right">CGST</th>
                                <th className="px-4 py-3 text-right">SGST</th>
                                <th className="px-4 py-3 text-right">IGST</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-200 font-mono tabular-nums">
                              {data.gstr1.b2cs.map((r, i) => (
                                <tr
                                  key={i}
                                  className="transition-colors hover:bg-[#f7ffe6]"
                                >
                                  <td className="px-4 py-3 font-sans font-bold text-zinc-950">
                                    {r.placeOfSupply}
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    {r.taxRate}%
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    {r.invoiceCount}
                                  </td>
                                  <td className="px-4 py-3 text-right font-bold text-zinc-950">
                                    {formatInr(r.taxableValue)}
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    {formatInr(r.cgstAmount)}
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    {formatInr(r.sgstAmount)}
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    {formatInr(r.igstAmount)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <div className="divide-y divide-zinc-200 md:hidden">
                          {data.gstr1.b2cs.map((r, i) => (
                            <div key={i} className="space-y-2 p-4 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <p className="font-extrabold text-zinc-950">
                                  {r.placeOfSupply}
                                </p>
                                <span className="border border-[#09090b] bg-[#b3fc00] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#09090b]">
                                  {r.taxRate}% GST · {r.invoiceCount} inv
                                </span>
                              </div>
                              <div className="grid grid-cols-2 gap-2 border border-zinc-200 bg-[#f5f6f2] p-2.5 font-mono tabular-nums">
                                <div>
                                  <p className="text-[9px] font-bold uppercase text-zinc-500">
                                    Taxable
                                  </p>
                                  <p className="font-extrabold text-zinc-950">
                                    {formatInr(r.taxableValue)}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[9px] font-bold uppercase text-zinc-500">
                                    CGST / SGST / IGST
                                  </p>
                                  <p className="font-bold text-[#364c00]">
                                    {r.igstAmount > 0
                                      ? `IGST ${formatInr(r.igstAmount)}`
                                      : `${formatInr(r.cgstAmount)} + ${formatInr(r.sgstAmount)}`}
                                  </p>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </>
                )}

                {/* B2B */}
                {gstrTab === "b2b" && (
                  <>
                    {data.gstr1.b2b.length === 0 ? (
                      <p className="p-10 text-center text-xs text-zinc-500">
                        No B2B (GSTIN-registered customer) invoices for{" "}
                        {data.gstr1.periodLabel}.
                      </p>
                    ) : (
                      <>
                        <div className="hidden overflow-x-auto md:block">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-zinc-200 bg-[#f5f6f2] font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-600">
                              <tr>
                                <th className="px-4 py-3">Recipient GSTIN</th>
                                <th className="px-4 py-3">Receiver</th>
                                <th className="px-4 py-3">Invoice #</th>
                                <th className="px-4 py-3">Date</th>
                                <th className="px-4 py-3 text-right">Rate</th>
                                <th className="px-4 py-3 text-right">
                                  Taxable
                                </th>
                                <th className="px-4 py-3 text-right">
                                  Total Tax
                                </th>
                                <th className="px-4 py-3 text-right">
                                  Inv Value
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-200 font-mono tabular-nums">
                              {data.gstr1.b2b.map((r, i) => (
                                <tr
                                  key={i}
                                  className="transition-colors hover:bg-[#f7ffe6]"
                                >
                                  <td className="px-4 py-3 font-bold text-zinc-950">
                                    {r.recipientGstin}
                                  </td>
                                  <td className="px-4 py-3 font-sans font-semibold text-zinc-800">
                                    {r.receiverName}
                                  </td>
                                  <td className="px-4 py-3">
                                    {r.invoiceNumber}
                                  </td>
                                  <td className="px-4 py-3">{r.invoiceDate}</td>
                                  <td className="px-4 py-3 text-right">
                                    {r.taxRate}%
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    {formatInr(r.taxableValue)}
                                  </td>
                                  <td className="px-4 py-3 text-right text-[#364c00]">
                                    {formatInr(
                                      r.igstAmount + r.cgstAmount + r.sgstAmount
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-right font-extrabold text-zinc-950">
                                    {formatInr(r.invoiceValue)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <div className="divide-y divide-zinc-200 md:hidden">
                          {data.gstr1.b2b.map((r, i) => (
                            <div key={i} className="space-y-2 p-4 text-xs">
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="font-extrabold text-zinc-950">
                                    {r.receiverName}
                                  </p>
                                  <p className="font-mono text-[10px] font-bold text-zinc-600">
                                    {r.recipientGstin}
                                  </p>
                                </div>
                                <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[10px] font-bold">
                                  {r.invoiceNumber}
                                </span>
                              </div>
                              <div className="grid grid-cols-3 gap-2 border border-zinc-200 bg-[#f5f6f2] p-2.5 font-mono tabular-nums">
                                <div>
                                  <p className="text-[9px] font-bold uppercase text-zinc-500">
                                    Taxable
                                  </p>
                                  <p className="font-bold text-zinc-950">
                                    {formatInr(r.taxableValue)}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[9px] font-bold uppercase text-zinc-500">
                                    GST ({r.taxRate}%)
                                  </p>
                                  <p className="font-bold text-[#364c00]">
                                    {formatInr(
                                      r.igstAmount + r.cgstAmount + r.sgstAmount
                                    )}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[9px] font-bold uppercase text-zinc-500">
                                    Inv Value
                                  </p>
                                  <p className="font-extrabold text-zinc-950">
                                    {formatInr(r.invoiceValue)}
                                  </p>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </>
                )}

                {/* B2CL */}
                {gstrTab === "b2cl" && (
                  <>
                    {b2clRows.length === 0 ? (
                      <p className="p-10 text-center text-xs text-zinc-500">
                        No B2CL (inter-state B2C invoices above ₹2,50,000) for{" "}
                        {data.gstr1.periodLabel}.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-zinc-200 bg-[#f5f6f2] font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-600">
                            <tr>
                              <th className="px-4 py-3">Invoice #</th>
                              <th className="px-4 py-3">Date</th>
                              <th className="px-4 py-3">Place of Supply</th>
                              <th className="px-4 py-3 text-right">Rate</th>
                              <th className="px-4 py-3 text-right">Taxable</th>
                              <th className="px-4 py-3 text-right">IGST</th>
                              <th className="px-4 py-3 text-right">
                                Inv Value
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-200 font-mono tabular-nums">
                            {b2clRows.map((r, i) => (
                              <tr
                                key={i}
                                className="transition-colors hover:bg-[#f7ffe6]"
                              >
                                <td className="px-4 py-3 font-bold text-zinc-950">
                                  {r.invoiceNumber}
                                </td>
                                <td className="px-4 py-3">{r.invoiceDate}</td>
                                <td className="px-4 py-3 font-sans font-semibold text-zinc-800">
                                  {r.placeOfSupply}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  {r.taxRate}%
                                </td>
                                <td className="px-4 py-3 text-right">
                                  {formatInr(r.taxableValue)}
                                </td>
                                <td className="px-4 py-3 text-right text-[#364c00]">
                                  {formatInr(r.igstAmount)}
                                </td>
                                <td className="px-4 py-3 text-right font-extrabold text-zinc-950">
                                  {formatInr(r.invoiceValue)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}

                {/* HSN / SAC */}
                {gstrTab === "hsn" && (
                  <>
                    {data.gstr1.hsn.length === 0 ? (
                      <p className="p-10 text-center text-xs text-zinc-500">
                        No HSN/SAC entries for {data.gstr1.periodLabel}.
                      </p>
                    ) : (
                      <>
                        <div className="hidden overflow-x-auto md:block">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-zinc-200 bg-[#f5f6f2] font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-600">
                              <tr>
                                <th className="px-4 py-3">HSN/SAC</th>
                                <th className="px-4 py-3">Description</th>
                                <th className="px-4 py-3 text-right">Qty</th>
                                <th className="px-4 py-3 text-right">Rate</th>
                                <th className="px-4 py-3 text-right">
                                  Taxable
                                </th>
                                <th className="px-4 py-3 text-right">
                                  CGST+SGST
                                </th>
                                <th className="px-4 py-3 text-right">IGST</th>
                                <th className="px-4 py-3 text-right">Total</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-200 font-mono tabular-nums">
                              {data.gstr1.hsn.map((r, i) => (
                                <tr
                                  key={i}
                                  className="transition-colors hover:bg-[#f7ffe6]"
                                >
                                  <td className="px-4 py-3 font-extrabold text-zinc-950">
                                    {r.hsnCode}
                                  </td>
                                  <td className="px-4 py-3 font-sans font-semibold text-zinc-800">
                                    {r.description}
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    {r.totalQuantity}
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    {r.taxRate}%
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    {formatInr(r.taxableValue)}
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    {formatInr(r.cgstAmount + r.sgstAmount)}
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    {formatInr(r.igstAmount)}
                                  </td>
                                  <td className="px-4 py-3 text-right font-extrabold text-zinc-950">
                                    {formatInr(r.totalValue)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <div className="divide-y divide-zinc-200 md:hidden">
                          {data.gstr1.hsn.map((r, i) => (
                            <div key={i} className="space-y-2 p-4 text-xs">
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <span className="border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#b3fc00]">
                                    {r.hsnCode}
                                  </span>
                                  <p className="mt-1 font-bold text-zinc-900">
                                    {r.description}
                                  </p>
                                </div>
                                <span className="font-mono text-[10px] font-bold text-zinc-600">
                                  Qty {r.totalQuantity} · {r.taxRate}%
                                </span>
                              </div>
                              <div className="grid grid-cols-3 gap-2 border border-zinc-200 bg-[#f5f6f2] p-2.5 font-mono tabular-nums">
                                <div>
                                  <p className="text-[9px] font-bold uppercase text-zinc-500">
                                    Taxable
                                  </p>
                                  <p className="font-bold text-zinc-950">
                                    {formatInr(r.taxableValue)}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[9px] font-bold uppercase text-zinc-500">
                                    Tax
                                  </p>
                                  <p className="font-bold text-[#364c00]">
                                    {formatInr(
                                      r.cgstAmount + r.sgstAmount + r.igstAmount
                                    )}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[9px] font-bold uppercase text-zinc-500">
                                    Total
                                  </p>
                                  <p className="font-extrabold text-zinc-950">
                                    {formatInr(r.totalValue)}
                                  </p>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Commission Statement KPI Strip */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Net Business Settlement
                  </p>
                  <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-[#b3fc00]">
                    {formatInr(data.commission.totals.businessNetSettlement)}
                  </p>
                  <p className="mt-1.5 font-mono text-[10px] text-zinc-400">
                    From {formatInr(data.commission.totals.grossGmv)} Gross GMV
                  </p>
                </div>

                <div className="border border-[#09090b] bg-white p-5">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    Platform Commission
                  </p>
                  <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-zinc-950">
                    {formatInr(data.commission.totals.platformCommission)}
                  </p>
                  <p className="mt-1.5 text-xs text-zinc-600">
                    +{formatInr(data.commission.totals.gstOnCommission)} GST
                    (18% ITC eligible)
                  </p>
                </div>

                <div className="border border-[#09090b] bg-white p-5">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    E-Com TCS (0.5%)
                  </p>
                  <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-[#364c00]">
                    {formatInr(data.commission.totals.ecomTcsAmount)}
                  </p>
                  <p className="mt-1.5 text-xs text-zinc-600">
                    Sec 52 CGST credit preview
                  </p>
                </div>

                <div className="border border-[#09090b] bg-white p-5">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    Technician Payouts
                  </p>
                  <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-zinc-950">
                    {formatInr(data.commission.totals.technicianPayout)}
                  </p>
                  <p className="mt-1.5 text-xs text-zinc-600">
                    {data.commission.totals.ordersCount} orders ·{" "}
                    {data.commission.totals.bookingsCount} bookings ·{" "}
                    {data.commission.totals.amcCount} AMCs
                  </p>
                </div>
              </div>

              {/* Commission Transactions Container */}
              <div className="border border-[#09090b] bg-white">
                {/* Filter & Search Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#b3fc00] bg-[#09090b] px-4 py-3 text-white">
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { key: "all", label: "All" },
                        { key: "order", label: "Orders" },
                        { key: "booking", label: "Bookings" },
                        { key: "amc", label: "AMC" },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setTxSourceFilter(f.key)}
                        className={`px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase transition-colors ${
                          txSourceFilter === f.key
                            ? "bg-[#b3fc00] text-[#09090b]"
                            : "text-zinc-300 hover:text-white"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {data.commission.transactions.length > 0 && (
                    <div className="relative w-full sm:w-60">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                      <input
                        type="text"
                        value={txSearch}
                        onChange={(e) => setTxSearch(e.target.value)}
                        placeholder="Search ref # or status..."
                        className="w-full border border-zinc-700 bg-zinc-950 py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-zinc-500 focus:border-[#b3fc00] focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                {filteredTransactions.length === 0 ? (
                  <p className="p-10 text-center text-xs text-zinc-500">
                    {data.commission.transactions.length === 0
                      ? `No billable transactions in ${data.commission.periodLabel}.`
                      : "No transactions match the current filter."}
                  </p>
                ) : (
                  <>
                    {/* Desktop Table */}
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-zinc-200 bg-[#f5f6f2] font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-600">
                          <tr>
                            <th className="px-4 py-3">Date</th>
                            <th className="px-3 py-3">Type</th>
                            <th className="px-3 py-3">Reference</th>
                            <th className="px-3 py-3">Status</th>
                            <th className="px-3 py-3 text-right">Gross</th>
                            <th className="px-3 py-3 text-right">Commission</th>
                            <th className="px-3 py-3 text-right">GST (18%)</th>
                            <th className="px-3 py-3 text-right">TCS (0.5%)</th>
                            <th className="px-4 py-3 text-right">
                              Net Settlement
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-200 font-mono tabular-nums">
                          {filteredTransactions.map((t, i) => (
                            <tr
                              key={i}
                              className="transition-colors hover:bg-[#f7ffe6]"
                            >
                              <td className="px-4 py-3 text-zinc-700">
                                {t.date}
                              </td>
                              <td className="px-3 py-3 uppercase">
                                <span className="border border-zinc-300 bg-[#f5f6f2] px-1.5 py-0.5 text-[10px] font-extrabold text-zinc-900">
                                  {t.sourceType}
                                </span>
                              </td>
                              <td className="px-3 py-3 font-bold text-zinc-950">
                                {t.referenceNumber}
                              </td>
                              <td className="px-3 py-3 uppercase">
                                <span
                                  className={`border px-1.5 py-0.5 text-[9px] font-extrabold ${
                                    t.paymentStatus === "paid"
                                      ? "border-[#09090b] bg-[#f7ffe6] text-[#121900]"
                                      : "border-zinc-300 bg-white text-zinc-600"
                                  }`}
                                >
                                  {t.paymentStatus}
                                </span>
                              </td>
                              <td className="px-3 py-3 text-right font-bold text-zinc-950">
                                {formatInr(t.grossAmount)}
                              </td>
                              <td className="px-3 py-3 text-right text-red-700">
                                -{formatInr(t.platformCommission)}
                              </td>
                              <td className="px-3 py-3 text-right text-zinc-600">
                                {formatInr(t.gstOnCommission)}
                              </td>
                              <td className="px-3 py-3 text-right text-zinc-600">
                                {formatInr(t.ecomTcsAmount)}
                              </td>
                              <td className="px-4 py-3 text-right font-extrabold text-[#364c00]">
                                {formatInr(t.businessNetSettlement)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        {txSourceFilter === "all" && !txSearch.trim() && (
                          <tfoot className="border-t-2 border-[#09090b] bg-[#f5f6f2] font-mono text-xs font-extrabold tabular-nums text-zinc-950">
                            <tr>
                              <td colSpan={4} className="px-4 py-3 uppercase">
                                Total ({data.commission.totals.transactionsCount}{" "}
                                Transactions)
                              </td>
                              <td className="px-3 py-3 text-right">
                                {formatInr(data.commission.totals.grossGmv)}
                              </td>
                              <td className="px-3 py-3 text-right text-red-700">
                                -
                                {formatInr(
                                  data.commission.totals.platformCommission
                                )}
                              </td>
                              <td className="px-3 py-3 text-right">
                                {formatInr(
                                  data.commission.totals.gstOnCommission
                                )}
                              </td>
                              <td className="px-3 py-3 text-right">
                                {formatInr(
                                  data.commission.totals.ecomTcsAmount
                                )}
                              </td>
                              <td className="px-4 py-3 text-right text-[#364c00]">
                                {formatInr(
                                  data.commission.totals.businessNetSettlement
                                )}
                              </td>
                            </tr>
                          </tfoot>
                        )}
                      </table>
                    </div>

                    {/* Mobile Cards */}
                    <div className="divide-y divide-zinc-200 md:hidden">
                      {filteredTransactions.map((t, i) => (
                        <div key={i} className="space-y-2.5 p-4 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="border border-zinc-300 bg-[#f5f6f2] px-1.5 py-0.5 font-mono text-[9px] font-extrabold uppercase text-zinc-900">
                                  {t.sourceType}
                                </span>
                                <span className="font-mono text-xs font-extrabold text-zinc-950">
                                  {t.referenceNumber}
                                </span>
                              </div>
                              <p className="mt-1 font-mono text-[10px] text-zinc-500">
                                {t.date}
                              </p>
                            </div>
                            <span
                              className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                                t.paymentStatus === "paid"
                                  ? "border-[#09090b] bg-[#f7ffe6] text-[#121900]"
                                  : "border-zinc-300 bg-white text-zinc-600"
                              }`}
                            >
                              {t.paymentStatus}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 border border-zinc-200 bg-[#f5f6f2] p-2.5 font-mono tabular-nums">
                            <div>
                              <p className="text-[9px] font-bold uppercase text-zinc-500">
                                Gross Amount
                              </p>
                              <p className="font-extrabold text-zinc-950">
                                {formatInr(t.grossAmount)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[9px] font-bold uppercase text-zinc-500">
                                Comm + 18% GST
                              </p>
                              <p className="font-bold text-red-700">
                                -{formatInr(t.platformCommission)}{" "}
                                <span className="text-[10px] text-zinc-600">
                                  (+{formatInr(t.gstOnCommission)})
                                </span>
                              </p>
                            </div>
                            <div>
                              <p className="text-[9px] font-bold uppercase text-zinc-500">
                                Sec 52 TCS (0.5%)
                              </p>
                              <p className="font-bold text-zinc-800">
                                {formatInr(t.ecomTcsAmount)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[9px] font-bold uppercase text-zinc-500">
                                Net Settlement
                              </p>
                              <p className="font-extrabold text-[#364c00]">
                                {formatInr(t.businessNetSettlement)}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function BusinessTaxReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-24 font-mono text-xs font-bold uppercase text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading tax exports...
        </div>
      }
    >
      <BusinessTaxReportsContent />
    </Suspense>
  );
}
