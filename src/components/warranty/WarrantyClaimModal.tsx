"use client";

import { useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Loader2, ShieldCheck, X } from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

export interface WarrantyClaimTarget {
  sourceType: "booking" | "order";
  sourceId: string;
  sourceReference: string;
  productId?: string;
  itemTitle: string;
  periodLabel: string;
  remainingDays: number;
}

const SERVICE_ISSUES: DropdownOption[] = [
  { value: "issue_recurred", label: "Same Problem Recurred" },
  { value: "part_defective", label: "Replaced Part Stopped Working" },
  { value: "improper_installation", label: "Installation / Fitting Issue" },
  { value: "other", label: "Other Service Warranty Issue" },
];

const PRODUCT_ISSUES: DropdownOption[] = [
  { value: "product_malfunction", label: "Product Stopped Working / Faulty" },
  { value: "part_defective", label: "Manufacturing / Component Defect" },
  { value: "other", label: "Other Warranty Claim" },
];

const SLOT_OPTIONS: DropdownOption[] = [
  { value: "09:00 AM - 11:00 AM", label: "09:00 AM - 11:00 AM" },
  { value: "11:00 AM - 01:00 PM", label: "11:00 AM - 01:00 PM" },
  { value: "01:00 PM - 03:00 PM", label: "01:00 PM - 03:00 PM" },
  { value: "03:00 PM - 05:00 PM", label: "03:00 PM - 05:00 PM" },
  { value: "05:00 PM - 07:00 PM", label: "05:00 PM - 07:00 PM" },
];

function tomorrowDate(): string {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function WarrantyClaimModal({
  target,
  onClose,
  onSubmitted,
}: {
  target: WarrantyClaimTarget | null;
  onClose: () => void;
  onSubmitted: (message: string) => void;
}) {
  const isBooking = target?.sourceType === "booking";
  const [issueCategory, setIssueCategory] = useState(
    isBooking ? "issue_recurred" : "product_malfunction"
  );
  const [issueDescription, setIssueDescription] = useState("");
  const [preferredDate, setPreferredDate] = useState(tomorrowDate);
  const [preferredSlot, setPreferredSlot] = useState("11:00 AM - 01:00 PM");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!target || submitting) return;
    setSubmitting(true);
    setError("");

    try {
      const res = await fetch("/api/v1/customer/warranty-claims", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceType: target.sourceType,
          sourceId: target.sourceId,
          productId: target.productId,
          issueCategory,
          issueDescription: issueDescription.trim(),
          preferredDate: isBooking ? preferredDate : "",
          preferredSlot: isBooking ? preferredSlot : "",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not submit warranty claim.");
        return;
      }
      setIssueDescription("");
      onSubmitted(json.data.message);
      onClose();
    } catch {
      setError("Network error while submitting warranty claim.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AnimatePresence>
      {target && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !submitting && onClose()}
            className="fixed inset-0 bg-zinc-950/75"
          />

          <motion.form
            onSubmit={handleSubmit}
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            className="relative z-10 w-full max-w-lg border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#b3fc00]"
          >
            <div className="flex items-start justify-between gap-3 border-b-2 border-[#b3fc00] bg-[#09090b] px-5 py-4 text-white">
              <div>
                <p className="font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#b3fc00]">
                  {isBooking
                    ? "₹0 WARRANTY RE-VISIT TICKET"
                    : "PRODUCT WARRANTY REPLACEMENT"}
                </p>
                <h2 className="mt-1 text-base font-extrabold">
                  {target.itemTitle}
                </h2>
                <p className="mt-0.5 font-mono text-[10px] text-zinc-400">
                  {target.sourceReference} · {target.periodLabel} (
                  {target.remainingDays}d left)
                </p>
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

            <div className="space-y-4 p-5 text-xs">
              {error && (
                <div className="flex items-start gap-2 border border-red-600 bg-red-50 p-3 font-semibold text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="border border-[#09090b] bg-[#f7ffe6] p-3 text-[#121900]">
                {isBooking ? (
                  <>
                    <strong>Zero Charges (₹0):</strong> Submitting immediately
                    spawns a linked ₹0 priority re-visit ticket assigned back to
                    the original provider under a tighter SLA timer.
                  </>
                ) : (
                  <>
                    <strong>Active Warranty Coverage:</strong> The original
                    seller will be notified under a 4-hour priority SLA to
                    arrange free replacement or repair.
                  </>
                )}
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                  Issue Category *
                </label>
                <AnimatedDropdown
                  options={isBooking ? SERVICE_ISSUES : PRODUCT_ISSUES}
                  value={issueCategory}
                  onChange={setIssueCategory}
                />
              </div>

              {isBooking && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                      Preferred Re-Visit Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={preferredDate}
                      onChange={(e) => setPreferredDate(e.target.value)}
                      className="w-full border border-zinc-300 px-3 py-2 font-mono text-xs font-bold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                      Preferred Time Slot *
                    </label>
                    <AnimatedDropdown
                      options={SLOT_OPTIONS}
                      value={preferredSlot}
                      onChange={setPreferredSlot}
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                  Describe the Issue *
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={8}
                  value={issueDescription}
                  onChange={(e) => setIssueDescription(e.target.value)}
                  placeholder="Describe what stopped working or recurred so the technician/seller comes prepared..."
                  className="w-full border border-zinc-300 px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-zinc-200 bg-[#f5f6f2] px-5 py-3.5">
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
                disabled={submitting}
                className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                {isBooking ? "Spawn ₹0 Re-Visit Ticket" : "Submit Warranty Claim"}
              </button>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
}
