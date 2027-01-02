"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  Truck,
  Wrench,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface BusinessWarrantyClaim {
  id: string;
  claimNumber: string;
  sourceType: "booking" | "order";
  sourceReference: string;
  itemTitle: string;
  customerName: string;
  customerPhone: string;
  warrantyPeriodLabel: string;
  remainingDaysAtClaim: number;
  issueCategory: string;
  issueDescription: string;
  revisitBookingId: string | null;
  revisitBookingNumber: string;
  revisitStatus: string | null;
  revisitSchedule: string;
  status: string;
  slaResponseDueAt: string;
  isSlaBreached: boolean;
  businessResponseNote: string;
  replacementTrackingRef: string;
  createdAt: string;
}

const FILTER_OPTIONS: DropdownOption[] = [
  { value: "open", label: "Active / Open Claims" },
  { value: "all", label: "All Warranty Claims" },
  { value: "resolved", label: "Resolved" },
  { value: "rejected", label: "Rejected" },
];

function BusinessWarrantyContent() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;

  const [statusFilter, setStatusFilter] = useState("open");
  const [claims, setClaims] = useState<BusinessWarrantyClaim[]>([]);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [trackingDrafts, setTrackingDrafts] = useState<Record<string, string>>(
    {}
  );
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadClaims = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/warranty-claims?status=${encodeURIComponent(
          statusFilter
        )}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load warranty claims.");
        return;
      }
      setClaims(json.data.claims || []);
    } catch {
      setError("Network error while loading warranty claims.");
    } finally {
      setLoading(false);
    }
  }, [businessId, statusFilter]);

  useEffect(() => {
    if (businessId) loadClaims();
  }, [businessId, loadClaims]);

  async function updateClaim(
    claimId: string,
    action:
      | "approve_replacement"
      | "dispatch_replacement"
      | "mark_resolved"
      | "reject"
  ) {
    setBusyId(claimId);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/business/${businessId}/warranty-claims`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          claimId,
          action,
          businessResponseNote: (noteDrafts[claimId] || "").trim(),
          replacementTrackingRef: (trackingDrafts[claimId] || "").trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update warranty claim.");
        return;
      }
      setNotice(json.data.message);
      await loadClaims();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            WARRANTY &amp; ₹0 RE-VISIT SLA
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Warranty Claims &amp; Re-Visit Tickets
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Manage priority ₹0 service re-visits (0% platform commission) and
            product warranty replacements under a 4-hour response SLA.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-56">
            <AnimatedDropdown
              options={FILTER_OPTIONS}
              value={statusFilter}
              onChange={setStatusFilter}
            />
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={loadClaims}
            className="inline-flex h-10 items-center gap-1.5 border border-[#09090b] bg-white px-3.5 font-mono text-xs font-bold uppercase text-zinc-950 hover:bg-[#f7ffe6]"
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

      {notice && (
        <div className="flex items-start gap-2.5 border border-[#09090b] bg-[#f7ffe6] p-3.5 text-xs font-semibold text-[#121900]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#486500]" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading warranty tickets...
        </div>
      ) : claims.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
          <ShieldCheck className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
          <p className="text-sm font-extrabold text-zinc-950">
            No warranty claims in this queue
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {claims.map((c) => {
            const isClosed =
              c.status === "resolved" || c.status === "rejected";
            const isBusy = busyId === c.id;

            return (
              <div
                key={c.id}
                className={`border-2 bg-white p-5 space-y-3 text-xs ${
                  c.isSlaBreached ? "border-red-600" : "border-[#09090b]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#b3fc00]">
                        {c.claimNumber}
                      </span>
                      <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                        {c.sourceReference}
                      </span>
                      <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#121900]">
                        {c.status.replace(/_/g, " ")}
                      </span>
                      {c.isSlaBreached && (
                        <span className="border border-red-600 bg-red-600 px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-white">
                          SLA OVERDUE
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 text-base font-extrabold text-zinc-950">
                      {c.itemTitle}
                    </h3>
                    <p className="mt-0.5 text-zinc-600">
                      Customer: <strong>{c.customerName}</strong> (
                      <span className="font-mono">{c.customerPhone}</span>) ·{" "}
                      {c.warrantyPeriodLabel} ({c.remainingDaysAtClaim}d left at
                      claim)
                    </p>
                  </div>

                  <div className="text-right font-mono text-[10px]">
                    <p className="inline-flex items-center gap-1 font-bold text-zinc-600">
                      <Clock className="h-3 w-3" />
                      SLA Due:{" "}
                      {new Date(c.slaResponseDueAt).toLocaleString("en-IN")}
                    </p>
                    {c.revisitBookingNumber && (
                      <div className="mt-1.5">
                        <Link
                          href={`/business/${businessId}/bookings`}
                          className="inline-flex items-center gap-1 border border-[#09090b] bg-[#b3fc00] px-2.5 py-1 font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                        >
                          <Wrench className="h-3 w-3" />
                          ₹0 Re-Visit {c.revisitBookingNumber} (
                          {c.revisitStatus || "confirmed"})
                        </Link>
                      </div>
                    )}
                  </div>
                </div>

                <div className="border border-zinc-200 bg-[#f5f6f2] p-3 text-zinc-800">
                  <strong className="font-mono text-[10px] uppercase text-zinc-950">
                    {c.issueCategory.replace(/_/g, " ")}:
                  </strong>{" "}
                  {c.issueDescription}
                  {c.revisitSchedule && (
                    <span className="mt-1 block font-mono text-[10px] font-bold text-[#364c00]">
                      Re-Visit Slot: {c.revisitSchedule}
                    </span>
                  )}
                </div>

                {!isClosed ? (
                  <div className="space-y-2.5 border-t border-zinc-200 pt-3">
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <input
                        type="text"
                        value={noteDrafts[c.id] ?? c.businessResponseNote}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({
                            ...prev,
                            [c.id]: e.target.value,
                          }))
                        }
                        placeholder="Resolution note or rejection reason..."
                        className="w-full border border-zinc-300 px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none"
                      />
                      {c.sourceType === "order" && (
                        <input
                          type="text"
                          value={
                            trackingDrafts[c.id] ?? c.replacementTrackingRef
                          }
                          onChange={(e) =>
                            setTrackingDrafts((prev) => ({
                              ...prev,
                              [c.id]: e.target.value,
                            }))
                          }
                          placeholder="Replacement courier / tracking ref (optional)"
                          className="w-full border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none"
                        />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {c.sourceType === "order" && c.status === "open" && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              updateClaim(c.id, "approve_replacement")
                            }
                            className="inline-flex items-center gap-1 border border-[#09090b] bg-[#f7ffe6] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#b3fc00]"
                          >
                            <PackageCheck className="h-3.5 w-3.5" />
                            Approve Replacement
                          </button>
                        )}
                        {c.sourceType === "order" &&
                          (c.status === "open" ||
                            c.status === "replacement_approved") && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                updateClaim(c.id, "dispatch_replacement")
                              }
                              className="inline-flex items-center gap-1 border border-[#09090b] bg-[#09090b] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#b3fc00]"
                            >
                              <Truck className="h-3.5 w-3.5" />
                              Mark Dispatched
                            </button>
                          )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => updateClaim(c.id, "mark_resolved")}
                          className="inline-flex items-center gap-1 border border-[#09090b] bg-[#b3fc00] px-3.5 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Mark Resolved
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => updateClaim(c.id, "reject")}
                        className="border border-red-600 bg-white px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-red-600 hover:bg-red-50"
                      >
                        Reject Claim
                      </button>
                    </div>
                  </div>
                ) : (
                  c.businessResponseNote && (
                    <p className="border-t border-zinc-200 pt-2.5 text-zinc-700">
                      <strong className="font-mono text-[10px] uppercase">
                        Closing Note:
                      </strong>{" "}
                      {c.businessResponseNote}
                      {c.replacementTrackingRef
                        ? ` · Tracking: ${c.replacementTrackingRef}`
                        : ""}
                    </p>
                  )
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function BusinessWarrantyPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading warranty console...
        </div>
      }
    >
      <BusinessWarrantyContent />
    </Suspense>
  );
}
