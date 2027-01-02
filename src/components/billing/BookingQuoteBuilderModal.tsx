"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  FileSpreadsheet,
  Loader2,
  Plus,
  Send,
  Trash2,
  X,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface QuoteLineDraft {
  id: string;
  description: string;
  itemType: "service" | "product" | "labor" | "other";
  quantity: string;
  unitPrice: string;
  taxRate: string;
}

interface BookingQuoteBuilderModalProps {
  open: boolean;
  portal: "business" | "technician";
  businessId?: string;
  bookingId: string;
  bookingNumber: string;
  serviceTitle: string;
  onClose: () => void;
  onIssued: (message: string) => void;
}

const ITEM_TYPE_OPTIONS: DropdownOption[] = [
  { value: "product", label: "Spare Part" },
  { value: "labor", label: "Labor" },
  { value: "service", label: "Service" },
  { value: "other", label: "Other" },
];

function makeRow(defaultTax = 18): QuoteLineDraft {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    description: "",
    itemType: "labor",
    quantity: "1",
    unitPrice: "",
    taxRate: String(defaultTax),
  };
}

function defaultExpiryDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return d.toISOString().slice(0, 10);
}

export function BookingQuoteBuilderModal({
  open,
  portal,
  businessId,
  bookingId,
  bookingNumber,
  serviceTitle,
  onClose,
  onIssued,
}: BookingQuoteBuilderModalProps) {
  const [loadingContext, setLoadingContext] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [defaultTaxRate, setDefaultTaxRate] = useState(18);
  const [lastFeedback, setLastFeedback] = useState("");

  const [title, setTitle] = useState("");
  const [rows, setRows] = useState<QuoteLineDraft[]>([makeRow(18)]);
  const [discountAmount, setDiscountAmount] = useState("0");
  const [validUntil, setValidUntil] = useState(defaultExpiryDate);
  const [notes, setNotes] = useState("");

  const endpoint =
    portal === "business"
      ? `/api/v1/business/${businessId}/bookings/${bookingId}/quotation`
      : `/api/v1/technician/jobs/${bookingId}/quotation`;

  useEffect(() => {
    if (!open || !bookingId) return;
    let cancelled = false;

    async function load() {
      setLoadingContext(true);
      setError("");
      setLastFeedback("");
      try {
        const res = await fetch(endpoint, { cache: "no-store" });
        const json = await res.json();
        if (cancelled) return;

        if (!res.ok || !json.success) {
          setError(json.message || "Could not load booking quotation context.");
          return;
        }

        const tax = Number(json.data.defaultTaxRate ?? 18);
        setDefaultTaxRate(tax);

        const latest = json.data.quotations?.[0];
        if (latest && Array.isArray(latest.lineItems) && latest.lineItems.length > 0) {
          setTitle(latest.title || `${serviceTitle} — On-Site Inspection Quote`);
          setDiscountAmount(String(latest.discountAmount || 0));
          setNotes(latest.notes || "");
          if (latest.customerFeedback) setLastFeedback(latest.customerFeedback);
          setRows(
            latest.lineItems.map(
              (li: {
                description: string;
                itemType: "service" | "product" | "labor" | "other";
                quantity: number;
                unitPrice: number;
                taxRate: number;
              }) => ({
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                description: li.description,
                itemType: li.itemType || "labor",
                quantity: String(li.quantity),
                unitPrice: String(li.unitPrice),
                taxRate: String(li.taxRate ?? tax),
              })
            )
          );
        } else {
          setTitle(`${serviceTitle} — On-Site Inspection Quote`);
          setDiscountAmount("0");
          setNotes("");
          setRows([
            {
              id: `row-init-1`,
              description: `${serviceTitle} (Inspection & Labor)`,
              itemType: "labor",
              quantity: "1",
              unitPrice: "",
              taxRate: String(tax),
            },
          ]);
        }
      } catch {
        if (!cancelled) setError("Network error while loading quotation context.");
      } finally {
        if (!cancelled) setLoadingContext(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [open, bookingId, endpoint, serviceTitle]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let taxTotal = 0;
    for (const r of rows) {
      const qty = Math.max(0, Number(r.quantity) || 0);
      const price = Math.max(0, Number(r.unitPrice) || 0);
      const rate = Math.min(28, Math.max(0, Number(r.taxRate) || 0));
      const base = qty * price;
      subtotal += base;
      taxTotal += (base * rate) / 100;
    }
    const disc = Math.min(subtotal, Math.max(0, Number(discountAmount) || 0));
    const grandTotal = Math.max(0, subtotal - disc + taxTotal);
    return {
      subtotal: Math.round(subtotal * 100) / 100,
      discount: Math.round(disc * 100) / 100,
      taxTotal: Math.round(taxTotal * 100) / 100,
      grandTotal: Math.round(grandTotal * 100) / 100,
    };
  }, [rows, discountAmount]);

  function updateRow(id: string, patch: Partial<QuoteLineDraft>) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  function removeRow(id: string) {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError("");

    const cleanedItems = rows
      .map((r) => ({
        description: r.description.trim(),
        itemType: r.itemType,
        quantity: Number(r.quantity || 0),
        unitPrice: Number(r.unitPrice || 0),
        taxRate: Number(r.taxRate || 0),
      }))
      .filter((r) => r.description.length > 0);

    if (cleanedItems.length === 0) {
      setError("Add at least one itemized spare part or labor charge.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          lineItems: cleanedItems,
          discountAmount: Number(discountAmount || 0),
          validUntil,
          notes: notes.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        const firstErr = json.errors
          ? Object.values(json.errors as Record<string, string[]>).flat()[0]
          : null;
        setError(firstErr || json.message || "Could not send inspection quote.");
        return;
      }

      onIssued(json.data.message);
      onClose();
    } catch {
      setError("Network error while sending inspection quote.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !submitting && onClose()}
            className="fixed inset-0 bg-zinc-950/75"
          />

          <motion.form
            onSubmit={handleSubmit}
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            className="relative z-10 flex max-h-[92vh] w-full max-w-3xl flex-col border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#b3fc00]"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b-2 border-[#b3fc00] bg-[#09090b] px-5 py-4 text-white">
              <div className="min-w-0">
                <p className="font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#b3fc00]">
                  ON-SITE INSPECTION QUOTATION · {bookingNumber}
                </p>
                <h2 className="mt-0.5 truncate text-base font-extrabold">
                  {serviceTitle}
                </h2>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="border border-zinc-700 p-1.5 text-zinc-300 hover:bg-[#b3fc00] hover:text-[#09090b]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              {loadingContext ? (
                <div className="flex items-center justify-center py-12 font-mono text-xs font-bold uppercase text-zinc-600">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading booking quote details...
                </div>
              ) : (
                <>
                  {lastFeedback && (
                    <div className="border border-amber-600 bg-amber-50 p-3 text-amber-950">
                      <strong className="font-mono text-[10px] uppercase">
                        Customer Revision Feedback:
                      </strong>{" "}
                      {lastFeedback}
                    </div>
                  )}

                  {error && (
                    <div className="flex items-start gap-2 border border-red-600 bg-red-50 p-3 font-semibold text-red-700">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                        Quotation Headline *
                      </label>
                      <input
                        type="text"
                        required
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="e.g., AC Compressor Replacement & Gas Refill"
                        className="w-full border border-zinc-300 px-3 py-2 text-xs font-semibold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                        Valid Until *
                      </label>
                      <input
                        type="date"
                        required
                        value={validUntil}
                        onChange={(e) => setValidUntil(e.target.value)}
                        className="w-full border border-zinc-300 px-3 py-2 font-mono text-xs font-bold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                    </div>
                  </div>

                  {/* Line Items */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-900">
                        <FileSpreadsheet className="h-3.5 w-3.5 text-[#486500]" />
                        Spare Parts, Labor &amp; GST Line Items
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setRows((prev) => [...prev, makeRow(defaultTaxRate)])
                        }
                        className="inline-flex items-center gap-1 border border-[#09090b] bg-[#f7ffe6] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#b3fc00]"
                      >
                        <Plus className="h-3 w-3" />
                        Add Item
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {rows.map((row, idx) => (
                        <div
                          key={row.id}
                          className="grid gap-2 border border-zinc-300 bg-[#f5f6f2] p-3 sm:grid-cols-12"
                        >
                          <div className="sm:col-span-4">
                            <label className="mb-1 block font-mono text-[9px] font-bold uppercase text-zinc-500">
                              Item #{idx + 1} Description *
                            </label>
                            <input
                              type="text"
                              required
                              value={row.description}
                              onChange={(e) =>
                                updateRow(row.id, { description: e.target.value })
                              }
                              placeholder="Part name or labor charge"
                              className="w-full border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="mb-1 block font-mono text-[9px] font-bold uppercase text-zinc-500">
                              Type
                            </label>
                            <AnimatedDropdown
                              options={ITEM_TYPE_OPTIONS}
                              value={row.itemType}
                              onChange={(val) =>
                                updateRow(row.id, {
                                  itemType: val as QuoteLineDraft["itemType"],
                                })
                              }
                            />
                          </div>

                          <div className="grid grid-cols-3 gap-2 sm:col-span-5">
                            <div>
                              <label className="mb-1 block font-mono text-[9px] font-bold uppercase text-zinc-500">
                                Qty
                              </label>
                              <input
                                type="number"
                                step="any"
                                min="0.01"
                                required
                                value={row.quantity}
                                onChange={(e) =>
                                  updateRow(row.id, { quantity: e.target.value })
                                }
                                className="w-full border border-zinc-300 bg-white px-2 py-1.5 font-mono text-xs font-bold text-zinc-950"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block font-mono text-[9px] font-bold uppercase text-zinc-500">
                                Rate (₹)
                              </label>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                required
                                value={row.unitPrice}
                                onChange={(e) =>
                                  updateRow(row.id, { unitPrice: e.target.value })
                                }
                                placeholder="0"
                                className="w-full border border-zinc-300 bg-white px-2 py-1.5 font-mono text-xs font-bold text-zinc-950"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block font-mono text-[9px] font-bold uppercase text-zinc-500">
                                GST %
                              </label>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                max="28"
                                value={row.taxRate}
                                onChange={(e) =>
                                  updateRow(row.id, { taxRate: e.target.value })
                                }
                                className="w-full border border-zinc-300 bg-white px-2 py-1.5 font-mono text-xs font-bold text-zinc-950"
                              />
                            </div>
                          </div>

                          <div className="flex items-end justify-end sm:col-span-1">
                            <button
                              type="button"
                              disabled={rows.length === 1}
                              onClick={() => removeRow(row.id)}
                              aria-label="Remove item"
                              className="border border-red-300 bg-white p-1.5 text-red-600 hover:border-red-600 hover:bg-red-50 disabled:opacity-35"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Discount + Notes + Live Totals */}
                  <div className="grid gap-4 sm:grid-cols-12">
                    <div className="space-y-3 sm:col-span-7">
                      <div>
                        <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                          Seller Discount (₹, Optional)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={discountAmount}
                          onChange={(e) => setDiscountAmount(e.target.value)}
                          className="w-44 border border-zinc-300 px-3 py-1.5 font-mono text-xs font-bold text-zinc-950"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                          Inspection Findings / Notes
                        </label>
                        <textarea
                          rows={2}
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Explain diagnosed fault and parts required..."
                          className="w-full border border-zinc-300 px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="border border-[#09090b] bg-[#09090b] p-4 font-mono text-white sm:col-span-5">
                      <div className="flex justify-between text-[11px] text-zinc-400">
                        <span>Subtotal</span>
                        <span>₹{totals.subtotal.toLocaleString("en-IN")}</span>
                      </div>
                      {totals.discount > 0 && (
                        <div className="mt-1 flex justify-between text-[11px] text-[#b3fc00]">
                          <span>Discount</span>
                          <span>-₹{totals.discount.toLocaleString("en-IN")}</span>
                        </div>
                      )}
                      <div className="mt-1 flex justify-between text-[11px] text-zinc-400">
                        <span>GST Total</span>
                        <span>₹{totals.taxTotal.toLocaleString("en-IN")}</span>
                      </div>
                      <div className="mt-3 flex items-baseline justify-between border-t border-zinc-800 pt-2.5">
                        <span className="text-[10px] font-bold uppercase text-zinc-300">
                          Quote Total
                        </span>
                        <span className="text-lg font-extrabold text-[#b3fc00]">
                          ₹{totals.grandTotal.toLocaleString("en-IN")}
                        </span>
                      </div>
                      <p className="mt-2 font-sans text-[10px] text-zinc-400">
                        Customer can apply promo codes or referral credits when
                        approving.
                      </p>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-2 border-t border-zinc-200 bg-[#f5f6f2] px-5 py-3.5">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="border border-[#09090b] bg-white px-4 py-2 font-mono text-[11px] font-bold uppercase text-zinc-900"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || loadingContext}
                className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Send Quote to Customer
              </button>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
}
