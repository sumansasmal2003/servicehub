"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowRightLeft,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  Link2,
  Loader2,
  Mail,
  Plus,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";
import {
  DocumentPreviewModal,
  type PreviewDocumentTarget,
} from "@/components/billing/DocumentPreviewModal";

interface CrmOption {
  id: string;
  name: string;
  email: string;
  companyName: string;
}

interface CatalogServiceOption {
  id: string;
  title: string;
  basePrice: number;
  pricingType: string;
}

interface QuotationRow {
  id: string;
  quoteNumber: string;
  bookingId?: string | null;
  title: string;
  customerSnapshot: { name: string; email: string; phone: string };
  subtotal: number;
  discountAmount: number;
  taxTotal: number;
  grandTotal: number;
  validUntil: string;
  status: string;
  customerFeedback: string;
  createdAt: string;
}

interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  sourceType: string;
  title: string;
  customerSnapshot: { name: string; email: string; phone: string };
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
  dueDate: string;
  status: string;
  createdAt: string;
}

interface LineItemDraft {
  description: string;
  itemType: "service" | "product" | "labor" | "other";
  quantity: string;
  unitPrice: string;
  taxRate: string;
}

const ITEM_TYPE_OPTIONS: DropdownOption[] = [
  { value: "service", label: "Service" },
  { value: "product", label: "Product / Part" },
  { value: "labor", label: "Labor" },
  { value: "other", label: "Other" },
];

const PAYMENT_METHOD_OPTIONS: DropdownOption[] = [
  { value: "upi", label: "UPI" },
  { value: "bank_transfer", label: "Bank Transfer (NEFT/IMPS)" },
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "online", label: "Online Gateway" },
];

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function createBlankLineItem(): LineItemDraft {
  return {
    description: "",
    itemType: "service",
    quantity: "1",
    unitPrice: "0",
    taxRate: "18",
  };
}

function BusinessBillingContent() {
  const params = useParams<{ businessId: string }>();
  const searchParams = useSearchParams();
  const businessId = params.businessId;

  const [activeTab, setActiveTab] = useState<
    "quotations" | "invoices" | "builder"
  >("quotations");
  const [builderMode, setBuilderMode] = useState<"quotation" | "invoice">(
    "quotation"
  );

  const [customers, setCustomers] = useState<CrmOption[]>([]);
  const [catalogServices, setCatalogServices] = useState<CatalogServiceOption[]>(
    []
  );
  const [pickedServiceId, setPickedServiceId] = useState("");
  const [quotations, setQuotations] = useState<QuotationRow[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [invoiceSummary, setInvoiceSummary] = useState({
    totalBilled: 0,
    totalCollected: 0,
    totalOutstanding: 0,
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // PDF Preview Modal State
  const [previewDoc, setPreviewDoc] = useState<PreviewDocumentTarget | null>(
    null
  );

  // Builder Form State
  const [linkedBookingId, setLinkedBookingId] = useState("");
  const [crmCustomerId, setCrmCustomerId] = useState("");
  const [docTitle, setDocTitle] = useState("");
  const [targetDate, setTargetDate] = useState(addDaysIso(7));
  const [discountAmount, setDiscountAmount] = useState("0");
  const [notes, setNotes] = useState("");
  const [terms, setTerms] = useState(
    "50% advance upon approval; balance due upon completion."
  );
  const [sendEmailNow, setSendEmailNow] = useState(true);
  const [lineItems, setLineItems] = useState<LineItemDraft[]>([
    createBlankLineItem(),
  ]);

  // Record Payment Modal State
  const [payModalInvoice, setPayModalInvoice] = useState<InvoiceRow | null>(
    null
  );
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("upi");
  const [payReference, setPayReference] = useState("");

  // Pre-fill Builder when navigated from Bookings Dispatch Board
  useEffect(() => {
    const tabParam = searchParams.get("tab");
    const modeParam = searchParams.get("mode");
    const custParam = searchParams.get("customerId");
    const titleParam = searchParams.get("title");
    const bkParam = searchParams.get("bookingId");

    if (
      tabParam === "builder" ||
      tabParam === "quotations" ||
      tabParam === "invoices"
    ) {
      setActiveTab(tabParam);
    }
    if (modeParam === "invoice" || modeParam === "quotation") {
      setBuilderMode(modeParam);
    }
    if (custParam) setCrmCustomerId(custParam);
    if (titleParam) setDocTitle(titleParam);
    if (bkParam) setLinkedBookingId(bkParam);
  }, [searchParams]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [custRes, svcRes, quoteRes, invRes] = await Promise.all([
        fetch(`/api/v1/business/${businessId}/customers`, { cache: "no-store" }),
        fetch(`/api/v1/business/${businessId}/services`, { cache: "no-store" }),
        fetch(`/api/v1/business/${businessId}/quotations`, {
          cache: "no-store",
        }),
        fetch(`/api/v1/business/${businessId}/invoices`, { cache: "no-store" }),
      ]);
      const [custJson, svcJson, quoteJson, invJson] = await Promise.all([
        custRes.json(),
        svcRes.json(),
        quoteRes.json(),
        invRes.json(),
      ]);

      if (custRes.ok && custJson.success) {
        setCustomers(custJson.data.customers);
      }
      if (svcRes.ok && svcJson.success) {
        setCatalogServices(svcJson.data.services);
      }
      if (quoteRes.ok && quoteJson.success) {
        setQuotations(quoteJson.data.quotations);
      }
      if (invRes.ok && invJson.success) {
        setInvoices(invJson.data.invoices);
        setInvoiceSummary(invJson.data.summary);
      }
    } catch {
      setError("Network error while loading billing data.");
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    if (businessId) loadAll();
  }, [businessId, loadAll]);

  const customerOptions: DropdownOption[] = customers.map((c) => ({
    value: c.id,
    label: c.name,
    description: c.companyName ? `${c.companyName} · ${c.email}` : c.email,
  }));

  const serviceCatalogOptions: DropdownOption[] = catalogServices.map((s) => ({
    value: s.id,
    label: s.title,
    badge: s.pricingType === "quote" ? "Quote" : `₹${s.basePrice}`,
  }));

  function updateLineItem(
    index: number,
    field: keyof LineItemDraft,
    value: string
  ) {
    setLineItems((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    );
  }

  function addLineItem() {
    setLineItems((prev) => [...prev, createBlankLineItem()]);
  }

  function removeLineItem(index: number) {
    setLineItems((prev) =>
      prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== index)
    );
  }

  function handleInsertCatalogService(svcId: string) {
    const found = catalogServices.find((s) => s.id === svcId);
    if (!found) return;

    setLineItems((prev) => {
      const isSingleBlank = prev.length === 1 && !prev[0].description.trim();
      const nextRow: LineItemDraft = {
        description: found.title,
        itemType: "service",
        quantity: "1",
        unitPrice: String(found.basePrice || 0),
        taxRate: "18",
      };
      return isSingleBlank ? [nextRow] : [...prev, nextRow];
    });
    setPickedServiceId("");
  }

  // Live preview math
  const preview = lineItems.reduce(
    (acc, row) => {
      const qty = Math.max(0, Number(row.quantity) || 0);
      const rate = Math.max(0, Number(row.unitPrice) || 0);
      const taxPct = Math.min(28, Math.max(0, Number(row.taxRate) || 0));
      const base = qty * rate;
      const tax = (base * taxPct) / 100;
      acc.subtotal += base;
      acc.taxTotal += tax;
      return acc;
    },
    { subtotal: 0, taxTotal: 0 }
  );
  const safeDiscount = Math.min(
    Math.max(0, Number(discountAmount) || 0),
    preview.subtotal
  );
  const grandTotalPreview = Math.max(
    0,
    preview.subtotal - safeDiscount + preview.taxTotal
  );

  async function handleCreateDocument(e: FormEvent) {
    e.preventDefault();
    if (!crmCustomerId) {
      setError("Please select a CRM customer first.");
      return;
    }

    setError("");
    setNotice("");
    setSaving(true);

    const cleanItems = lineItems.map((row) => ({
      description: row.description.trim(),
      itemType: row.itemType,
      quantity: Number(row.quantity),
      unitPrice: Number(row.unitPrice),
      taxRate: Number(row.taxRate),
    }));

    try {
      const isQuote = builderMode === "quotation";
      const url = isQuote
        ? `/api/v1/business/${businessId}/quotations`
        : `/api/v1/business/${businessId}/invoices`;

      const payload = isQuote
        ? {
            crmCustomerId,
            bookingId: linkedBookingId || undefined,
            title: docTitle,
            lineItems: cleanItems,
            discountAmount: Number(discountAmount) || 0,
            validUntil: targetDate,
            notes,
            terms,
            sendNow: sendEmailNow,
          }
        : {
            crmCustomerId,
            title: docTitle,
            lineItems: cleanItems,
            discountAmount: Number(discountAmount) || 0,
            dueDate: targetDate,
            notes,
            terms,
            sendEmailNow,
          };

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setError(json.message || "Could not create document.");
        return;
      }

      setNotice(json.data.message);
      setDocTitle("");
      setLinkedBookingId("");
      setDiscountAmount("0");
      setNotes("");
      setLineItems([createBlankLineItem()]);
      setActiveTab(isQuote ? "quotations" : "invoices");
      await loadAll();
    } catch {
      setError("Network error while creating billing document.");
    } finally {
      setSaving(false);
    }
  }

  async function runQuoteAction(
    quoteId: string,
    action: "send_email" | "convert_to_invoice"
  ) {
    setBusyId(quoteId);
    setError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/quotations/${quoteId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Action failed.");
        return;
      }
      setNotice(json.data.message);
      if (action === "convert_to_invoice") {
        setActiveTab("invoices");
      }
      await loadAll();
    } catch {
      setError("Network error while updating quotation.");
    } finally {
      setBusyId(null);
    }
  }

  async function runInvoiceAction(
    invoiceId: string,
    payload: {
      action: "send_email" | "void" | "record_payment";
      amount?: number;
      method?: string;
      reference?: string;
    }
  ) {
    setBusyId(invoiceId);
    setError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/invoices/${invoiceId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Invoice action failed.");
        return;
      }
      setNotice(json.data.message);
      setPayModalInvoice(null);
      await loadAll();
    } catch {
      setError("Network error while updating invoice.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRecordPaymentSubmit(e: FormEvent) {
    e.preventDefault();
    if (!payModalInvoice) return;
    await runInvoiceAction(payModalInvoice.id, {
      action: "record_payment",
      amount: Number(payAmount),
      method: payMethod,
      reference: payReference,
    });
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            BILLING &amp; TAX DESK
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Quotations &amp; Invoices
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Preview and send itemized quotations with PDF attachments, convert
            approvals into tax invoices, and track receivables.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setBuilderMode("quotation");
              setActiveTab("builder");
            }}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-zinc-950 transition-colors hover:bg-[#f7ffe6]"
          >
            <Plus className="h-4 w-4 text-[#486500]" />
            New Quotation
          </button>
          <button
            type="button"
            onClick={() => {
              setBuilderMode("invoice");
              setActiveTab("builder");
            }}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            New Invoice
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-[#09090b] bg-white p-4">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Total Billed
          </p>
          <p className="mt-2 font-mono text-2xl font-extrabold text-zinc-950">
            ₹{invoiceSummary.totalBilled.toLocaleString("en-IN")}
          </p>
        </div>
        <div className="border border-[#09090b] bg-[#09090b] p-4 text-white">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Collected
          </p>
          <p className="mt-2 font-mono text-2xl font-extrabold text-[#b3fc00]">
            ₹{invoiceSummary.totalCollected.toLocaleString("en-IN")}
          </p>
        </div>
        <div className="border border-[#09090b] bg-white p-4">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Outstanding Due
          </p>
          <p className="mt-2 font-mono text-2xl font-extrabold text-amber-700">
            ₹{invoiceSummary.totalOutstanding.toLocaleString("en-IN")}
          </p>
        </div>
        <div className="border border-[#09090b] bg-white p-4">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Total Quotations
          </p>
          <p className="mt-2 font-mono text-2xl font-extrabold text-zinc-950">
            {quotations.length}
          </p>
        </div>
      </div>

      {/* Alerts */}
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

      {/* Workspace Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#09090b] pb-3">
        {[
          {
            key: "quotations" as const,
            label: `Quotations (${quotations.length})`,
            icon: FileSpreadsheet,
          },
          {
            key: "invoices" as const,
            label: `Invoices (${invoices.length})`,
            icon: FileText,
          },
          {
            key: "builder" as const,
            label:
              builderMode === "quotation"
                ? "Create Quotation"
                : "Create Invoice",
            icon: Plus,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-1.5 border px-4 py-2 text-xs font-extrabold uppercase tracking-wider transition-colors ${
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

      {/* TAB 1: QUOTATIONS LIST */}
      {activeTab === "quotations" && (
        <div className="space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-16 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
              Loading quotations...
            </div>
          ) : quotations.length === 0 ? (
            <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
              <FileSpreadsheet className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
              <p className="text-sm font-bold text-zinc-800">
                No quotations created yet.
              </p>
            </div>
          ) : (
            quotations.map((q) => {
              const isBusy = busyId === q.id;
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
                              : "border-zinc-300 bg-[#f7ffe6] text-[#121900]"
                          }`}
                        >
                          {q.status.replace(/_/g, " ")}
                        </span>
                        {q.bookingId && (
                          <span className="inline-flex items-center gap-1 border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#b3fc00]">
                            <Link2 className="h-3 w-3" />
                            Linked to Booking
                          </span>
                        )}
                      </div>
                      <h3 className="mt-2 text-base font-extrabold text-zinc-950">
                        {q.title}
                      </h3>
                      <p className="mt-1 text-xs text-zinc-600">
                        Client:{" "}
                        <strong className="text-zinc-950">
                          {q.customerSnapshot.name}
                        </strong>{" "}
                        ({q.customerSnapshot.email}) · Valid until{" "}
                        <span className="font-mono font-semibold text-zinc-900">
                          {q.validUntil}
                        </span>
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="font-mono text-xl font-extrabold text-zinc-950">
                        ₹{q.grandTotal.toLocaleString("en-IN")}
                      </p>
                      <p className="font-mono text-[11px] text-zinc-500">
                        Tax: ₹{q.taxTotal.toLocaleString("en-IN")}
                      </p>
                    </div>
                  </div>

                  {q.customerFeedback && (
                    <div className="mt-3 border border-amber-600 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                      <strong>Customer Feedback:</strong> {q.customerFeedback}
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-zinc-200 pt-3.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewDoc({
                          type: "quotation",
                          id: q.id,
                          docNumber: q.quoteNumber,
                          title: q.title,
                          customerName: q.customerSnapshot.name,
                          customerEmail: q.customerSnapshot.email,
                          status: q.status,
                          grandTotal: q.grandTotal,
                          dateLabel: `Valid until ${q.validUntil}`,
                        })
                      }
                      className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-3 py-1.5 font-mono text-[11px] font-extrabold uppercase text-[#b3fc00] transition-colors hover:bg-zinc-900"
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
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => runQuoteAction(q.id, "send_email")}
                      className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900 hover:bg-[#f7ffe6] disabled:opacity-55"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      Email PDF
                    </button>
                    {q.status !== "converted" && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          runQuoteAction(q.id, "convert_to_invoice")
                        }
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ArrowRightLeft className="h-3.5 w-3.5" />
                        )}
                        Convert to Invoice
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: INVOICES LIST */}
      {activeTab === "invoices" && (
        <div className="space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-16 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
              Loading invoices...
            </div>
          ) : invoices.length === 0 ? (
            <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
              <FileText className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
              <p className="text-sm font-bold text-zinc-800">
                No invoices generated yet.
              </p>
            </div>
          ) : (
            invoices.map((inv) => {
              const isBusy = busyId === inv.id;
              return (
                <div
                  key={inv.id}
                  className="border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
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
                              ? "border-zinc-400 bg-zinc-200 text-zinc-600"
                              : "border-amber-600 bg-amber-50 text-amber-900"
                          }`}
                        >
                          {inv.status}
                        </span>
                        <span className="border border-zinc-300 bg-white px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-zinc-600">
                          from {inv.sourceType}
                        </span>
                      </div>
                      <h3 className="mt-2 text-base font-extrabold text-zinc-950">
                        {inv.title}
                      </h3>
                      <p className="mt-1 text-xs text-zinc-600">
                        Client:{" "}
                        <strong className="text-zinc-950">
                          {inv.customerSnapshot.name}
                        </strong>{" "}
                        ({inv.customerSnapshot.email}) · Due{" "}
                        <span className="font-mono font-semibold text-zinc-900">
                          {inv.dueDate}
                        </span>
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="font-mono text-xl font-extrabold text-zinc-950">
                        ₹{inv.grandTotal.toLocaleString("en-IN")}
                      </p>
                      <p className="font-mono text-[11px] text-zinc-600">
                        Paid: ₹{inv.amountPaid.toLocaleString("en-IN")} · Due:{" "}
                        <strong
                          className={
                            inv.balanceDue > 0
                              ? "text-amber-700"
                              : "text-[#364c00]"
                          }
                        >
                          ₹{inv.balanceDue.toLocaleString("en-IN")}
                        </strong>
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-zinc-200 pt-3.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewDoc({
                          type: "invoice",
                          id: inv.id,
                          docNumber: inv.invoiceNumber,
                          title: inv.title,
                          customerName: inv.customerSnapshot.name,
                          customerEmail: inv.customerSnapshot.email,
                          status: inv.status,
                          grandTotal: inv.grandTotal,
                          balanceDue: inv.balanceDue,
                          dateLabel: `Due ${inv.dueDate}`,
                        })
                      }
                      className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-3 py-1.5 font-mono text-[11px] font-extrabold uppercase text-[#b3fc00] transition-colors hover:bg-zinc-900"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View Preview
                    </button>
                    <a
                      href={`/api/v1/documents/invoice/${inv.id}/pdf`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900 hover:bg-[#f7ffe6]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download PDF
                    </a>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        runInvoiceAction(inv.id, { action: "send_email" })
                      }
                      className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900 hover:bg-[#f7ffe6] disabled:opacity-55"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      Email PDF
                    </button>
                    {inv.status !== "paid" && inv.status !== "void" && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setPayModalInvoice(inv);
                            setPayAmount(String(inv.balanceDue));
                            setPayReference("");
                          }}
                          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                        >
                          <IndianRupee className="h-3.5 w-3.5" />
                          Record Payment
                        </button>
                        {inv.amountPaid === 0 && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              runInvoiceAction(inv.id, { action: "void" })
                            }
                            className="inline-flex items-center gap-1 border border-red-600 bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-red-600 hover:bg-red-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Void
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: DYNAMIC QUOTATION / INVOICE BUILDER */}
      {activeTab === "builder" && (
        <form
          onSubmit={handleCreateDocument}
          className="space-y-6 border border-[#09090b] bg-white p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base font-extrabold text-zinc-950">
                {builderMode === "quotation"
                  ? "Itemized Quotation Builder"
                  : "Tax Invoice Builder"}
              </h2>
              {builderMode === "quotation" && linkedBookingId && (
                <span className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-[#09090b]">
                  <Link2 className="h-3 w-3" />
                  Linked to Booking
                  <button
                    type="button"
                    onClick={() => setLinkedBookingId("")}
                    className="ml-0.5 p-0.5 hover:bg-[#09090b] hover:text-[#b3fc00]"
                    aria-label="Unlink booking"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
            </div>

            <div className="inline-flex border border-[#09090b] bg-[#f5f6f2] p-0.5">
              <button
                type="button"
                onClick={() => setBuilderMode("quotation")}
                className={`px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase transition-colors ${
                  builderMode === "quotation"
                    ? "bg-[#b3fc00] text-[#09090b]"
                    : "text-zinc-600 hover:text-zinc-950"
                }`}
              >
                Quotation
              </button>
              <button
                type="button"
                onClick={() => setBuilderMode("invoice")}
                className={`px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase transition-colors ${
                  builderMode === "invoice"
                    ? "bg-[#b3fc00] text-[#09090b]"
                    : "text-zinc-600 hover:text-zinc-950"
                }`}
              >
                Invoice
              </button>
            </div>
          </div>

          {customers.length === 0 && (
            <div className="border-2 border-amber-600 bg-amber-50 p-3.5 text-xs font-medium text-amber-950">
              No CRM customers yet.{" "}
              <Link
                href={`/business/${businessId}/customers`}
                className="font-extrabold underline"
              >
                Add a customer in your CRM first →
              </Link>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                Select Customer *
              </label>
              <AnimatedDropdown
                placeholder="Choose CRM client"
                options={customerOptions}
                value={crmCustomerId}
                onChange={setCrmCustomerId}
              />
            </div>

            <div>
              <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                Project / Subject Title *
              </label>
              <input
                type="text"
                required
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="e.g., 3BHK Interior Painting & Putty"
                className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
            </div>

            <div>
              <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                {builderMode === "quotation" ? "Valid Until *" : "Due Date *"}
              </label>
              <input
                type="date"
                required
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
            </div>
          </div>

          {/* Line Items Editor */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-mono text-[11px] font-extrabold uppercase tracking-wider text-zinc-600">
                Line Items
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {serviceCatalogOptions.length > 0 && (
                  <div className="w-64">
                    <AnimatedDropdown
                      placeholder="+ Insert from Services Catalog"
                      options={serviceCatalogOptions}
                      value={pickedServiceId}
                      onChange={handleInsertCatalogService}
                    />
                  </div>
                )}
                <button
                  type="button"
                  onClick={addLineItem}
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#f7ffe6] px-3.5 py-2.5 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#b3fc00]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Line Item
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {lineItems.map((row, idx) => (
                <div
                  key={idx}
                  className="grid items-end gap-3 border border-zinc-300 bg-[#f5f6f2] p-3.5 sm:grid-cols-12"
                >
                  <div className="sm:col-span-4">
                    <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-600">
                      Description *
                    </label>
                    <input
                      type="text"
                      required
                      value={row.description}
                      onChange={(e) =>
                        updateLineItem(idx, "description", e.target.value)
                      }
                      placeholder="e.g., R32 AC Gas Refill (1.5 Ton)"
                      className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-600">
                      Type
                    </label>
                    <AnimatedDropdown
                      options={ITEM_TYPE_OPTIONS}
                      value={row.itemType}
                      onChange={(val) => updateLineItem(idx, "itemType", val)}
                    />
                  </div>

                  <div className="sm:col-span-1">
                    <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-600">
                      Qty
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      value={row.quantity}
                      onWheel={(e) => e.currentTarget.blur()}
                      onChange={(e) =>
                        updateLineItem(idx, "quantity", e.target.value)
                      }
                      className="w-full border border-zinc-300 bg-white px-2.5 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-600">
                      Rate (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      required
                      value={row.unitPrice}
                      onWheel={(e) => e.currentTarget.blur()}
                      onChange={(e) =>
                        updateLineItem(idx, "unitPrice", e.target.value)
                      }
                      className="w-full border border-zinc-300 bg-white px-2.5 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-600">
                      GST (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="28"
                      step="any"
                      value={row.taxRate}
                      onWheel={(e) => e.currentTarget.blur()}
                      onChange={(e) =>
                        updateLineItem(idx, "taxRate", e.target.value)
                      }
                      className="w-full border border-zinc-300 bg-white px-2.5 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>

                  <div className="flex items-end justify-end sm:col-span-1">
                    <button
                      type="button"
                      disabled={lineItems.length <= 1}
                      onClick={() => removeLineItem(idx)}
                      className="border border-red-600 bg-white p-2.5 text-red-600 hover:bg-red-50 disabled:opacity-35"
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Discount, Notes & Live Summary */}
          <div className="grid gap-6 border-t border-zinc-200 pt-5 lg:grid-cols-2">
            <div className="space-y-3.5">
              <div>
                <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Discount Amount (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={discountAmount}
                  onWheel={(e) => e.currentTarget.blur()}
                  onChange={(e) => setDiscountAmount(e.target.value)}
                  className="w-44 border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Material warranty details or site schedule..."
                  className="w-full border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Terms &amp; Conditions
                </label>
                <textarea
                  rows={2}
                  value={terms}
                  onChange={(e) => setTerms(e.target.value)}
                  className="w-full border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-zinc-900">
                <input
                  type="checkbox"
                  checked={sendEmailNow}
                  onChange={(e) => setSendEmailNow(e.target.checked)}
                  className="h-4 w-4 border-[#09090b] accent-[#09090b]"
                />
                Email PDF immediately to customer upon creation
              </label>
            </div>

            <div className="flex flex-col justify-between border-2 border-[#09090b] bg-[#09090b] p-5 text-white shadow-[5px_5px_0px_#b3fc00]">
              <div className="space-y-2.5 text-sm">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#b3fc00]">
                  LIVE TOTAL SUMMARY
                </p>
                <div className="flex justify-between text-zinc-300">
                  <span>Subtotal</span>
                  <span className="font-mono">
                    ₹
                    {preview.subtotal.toLocaleString("en-IN", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
                {safeDiscount > 0 && (
                  <div className="flex justify-between text-[#b3fc00]">
                    <span>Discount</span>
                    <span className="font-mono">
                      -₹
                      {safeDiscount.toLocaleString("en-IN", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-zinc-300">
                  <span>Total Tax (GST)</span>
                  <span className="font-mono">
                    ₹
                    {preview.taxTotal.toLocaleString("en-IN", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
                <div className="flex justify-between border-t border-zinc-800 pt-3 font-mono text-lg font-extrabold text-[#b3fc00]">
                  <span>GRAND TOTAL</span>
                  <span>
                    ₹
                    {grandTotalPreview.toLocaleString("en-IN", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={saving || customers.length === 0}
                className="mt-6 flex w-full items-center justify-center gap-2 border border-[#b3fc00] bg-[#b3fc00] px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-colors hover:bg-[#a1e300] disabled:opacity-55"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {builderMode === "quotation"
                  ? sendEmailNow
                    ? "Create & Email Quotation PDF"
                    : "Save Draft Quotation"
                  : sendEmailNow
                  ? "Generate & Email Invoice PDF"
                  : "Generate Invoice"}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Quotation / Invoice PDF Preview Popup */}
      <DocumentPreviewModal
        target={previewDoc}
        onClose={() => setPreviewDoc(null)}
        emailBusy={previewDoc ? busyId === previewDoc.id : false}
        onEmailPdf={(doc) => {
          if (doc.type === "quotation") {
            runQuoteAction(doc.id, "send_email");
          } else {
            runInvoiceAction(doc.id, { action: "send_email" });
          }
        }}
      />

      {/* Record Payment Modal */}
      <AnimatePresence>
        {payModalInvoice && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPayModalInvoice(null)}
              className="fixed inset-0 bg-zinc-950/65"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              className="relative z-10 w-full max-w-md border-2 border-[#09090b] bg-white p-6 shadow-[8px_8px_0px_#b3fc00]"
            >
              <div className="flex items-start justify-between border-b border-zinc-200 pb-3.5">
                <div>
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#486500]">
                    SETTLE RECEIVABLE
                  </span>
                  <h3 className="mt-0.5 text-base font-extrabold text-zinc-950">
                    Record Payment · {payModalInvoice.invoiceNumber}
                  </h3>
                  <p className="mt-0.5 font-mono text-xs font-semibold text-zinc-600">
                    Balance Due: ₹
                    {payModalInvoice.balanceDue.toLocaleString("en-IN")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPayModalInvoice(null)}
                  className="border border-zinc-300 p-1.5 text-zinc-600 hover:border-[#09090b] hover:bg-[#f7ffe6] hover:text-[#09090b]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form
                onSubmit={handleRecordPaymentSubmit}
                className="mt-4 space-y-4"
              >
                <div>
                  <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                    Amount Received (₹) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    max={payModalInvoice.balanceDue}
                    required
                    value={payAmount}
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-sm font-bold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                    Payment Method
                  </label>
                  <AnimatedDropdown
                    options={PAYMENT_METHOD_OPTIONS}
                    value={payMethod}
                    onChange={setPayMethod}
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                    Transaction Reference / UTR (Optional)
                  </label>
                  <input
                    type="text"
                    value={payReference}
                    onChange={(e) => setPayReference(e.target.value)}
                    placeholder="e.g., UPI/4239019823"
                    className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                </div>

                <div className="flex justify-end gap-2.5 border-t border-zinc-200 pt-4">
                  <button
                    type="button"
                    onClick={() => setPayModalInvoice(null)}
                    className="border border-[#09090b] bg-white px-4 py-2 text-xs font-bold uppercase tracking-wider text-zinc-900 hover:bg-[#f5f6f2]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busyId === payModalInvoice.id}
                    className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                  >
                    {busyId === payModalInvoice.id && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Confirm Payment
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function BusinessBillingPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading billing workspace...
        </div>
      }
    >
      <BusinessBillingContent />
    </Suspense>
  );
}
