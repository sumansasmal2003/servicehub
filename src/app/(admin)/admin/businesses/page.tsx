"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Ban,
  Building2,
  CheckCircle2,
  Loader2,
  MapPin,
  Percent,
  Power,
  Search,
  ShieldCheck,
  Star,
  XCircle,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface AdminBusinessRow {
  id: string;
  name: string;
  slug: string;
  contactEmail: string;
  contactPhone: string;
  city: string;
  state: string;
  servicePincodes: string[];
  isActive: boolean;
  kyc: {
    status: "pending" | "approved" | "rejected";
    gstNumber: string;
    panNumber: string;
    tradeLicenseNumber: string;
    rejectionReason: string;
  };
  commissionOverride: number | null;
  sectorDefaultCommission: number;
  effectiveCommission: number;
  ratingAvg: number;
  ratingCount: number;
  sectorName: string;
  owner: { name: string; email: string; status: string };
  counts: { services: number; products: number; technicians: number };
  createdAt: string;
}

const KYC_FILTER: DropdownOption[] = [
  { value: "all", label: "All KYC Statuses" },
  { value: "pending", label: "Pending Review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];

const ACTIVE_FILTER: DropdownOption[] = [
  { value: "all", label: "All Storefronts" },
  { value: "active", label: "Active Only" },
  { value: "suspended", label: "Suspended Only" },
];

export default function AdminBusinessesPage() {
  const [kycStatus, setKycStatus] = useState("all");
  const [activeFilter, setActiveFilter] = useState("all");
  const [q, setQ] = useState("");
  const [businesses, setBusinesses] = useState<AdminBusinessRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Inline action states
  const [reasonPrompt, setReasonPrompt] = useState<{
    businessId: string;
    mode: "kyc_reject" | "suspend";
  } | null>(null);
  const [reasonText, setReasonText] = useState("");
  const [commissionDrafts, setCommissionDrafts] = useState<
    Record<string, string>
  >({});

  const loadBusinesses = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (kycStatus !== "all") params.set("kycStatus", kycStatus);
      if (activeFilter !== "all") params.set("active", activeFilter);
      if (q.trim()) params.set("q", q.trim());

      const res = await fetch(
        `/api/v1/admin/businesses?${params.toString()}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load businesses.");
        return;
      }
      setBusinesses(json.data.businesses);
    } catch {
      setError("Network error while loading businesses.");
    } finally {
      setLoading(false);
    }
  }, [kycStatus, activeFilter, q]);

  useEffect(() => {
    const timer = setTimeout(loadBusinesses, 250);
    return () => clearTimeout(timer);
  }, [loadBusinesses]);

  async function runAction(
    businessId: string,
    payload: Record<string, unknown>
  ) {
    setBusyId(businessId);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/admin/businesses/${businessId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Action failed.");
        return;
      }
      setNotice(json.data.message);
      setReasonPrompt(null);
      setReasonText("");
      await loadBusinesses();
    } catch {
      setError("Network error while updating business.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            KYC &amp; STOREFRONT CONTROL
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Businesses, KYC &amp; Commission Control
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Verify KYC registrations, suspend or activate storefronts, and set
            custom platform commission overrides without viewing private CRM or
            billing records.
          </p>
        </div>

        <div className="border border-[#09090b] bg-white px-4 py-2 text-right">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Registered Ventures
          </p>
          <p className="font-mono text-lg font-extrabold text-zinc-950">
            {businesses.length}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="grid gap-3 border border-[#09090b] bg-white p-4 sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search business name, email, city..."
            className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />
        </div>

        <AnimatedDropdown
          options={KYC_FILTER}
          value={kycStatus}
          onChange={setKycStatus}
        />

        <AnimatedDropdown
          options={ACTIVE_FILTER}
          value={activeFilter}
          onChange={setActiveFilter}
        />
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
          Loading registered businesses...
        </div>
      ) : businesses.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
          <Building2 className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
          <p className="text-sm font-extrabold text-zinc-950">
            No businesses match your filters.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {businesses.map((b) => {
            const isBusy = busyId === b.id;
            const isPromptOpen = reasonPrompt?.businessId === b.id;
            const commVal =
              commissionDrafts[b.id] ??
              (b.commissionOverride !== null
                ? String(b.commissionOverride)
                : "");

            return (
              <div
                key={b.id}
                className="border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b] sm:p-6"
              >
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-extrabold text-zinc-950">
                        {b.name}
                      </h3>
                      <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#121900]">
                        {b.sectorName}
                      </span>
                      <span
                        className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                          b.kyc.status === "approved"
                            ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                            : b.kyc.status === "rejected"
                            ? "border-red-600 bg-red-50 text-red-700"
                            : "border-amber-600 bg-amber-50 text-amber-900"
                        }`}
                      >
                        KYC: {b.kyc.status}
                      </span>
                      <span
                        className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                          b.isActive
                            ? "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
                            : "border-red-600 bg-red-50 text-red-700"
                        }`}
                      >
                        {b.isActive ? "Storefront Live" : "Suspended"}
                      </span>
                    </div>

                    <p className="mt-1.5 text-xs text-zinc-600">
                      Owner:{" "}
                      <strong className="text-zinc-950">{b.owner.name}</strong>{" "}
                      ({b.owner.email}) ·{" "}
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-[#486500]" />
                        {b.city}, {b.state}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-3 font-mono text-xs">
                    {b.ratingCount > 0 && (
                      <span className="inline-flex items-center gap-1 border border-amber-600 bg-amber-50 px-2.5 py-1 font-extrabold text-amber-900">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                        {b.ratingAvg.toFixed(1)} ({b.ratingCount})
                      </span>
                    )}
                    <div className="border border-zinc-300 bg-[#f5f6f2] px-3 py-1.5 text-right text-[11px] text-zinc-700">
                      <strong className="text-zinc-950">
                        {b.counts.services}
                      </strong>{" "}
                      svc ·{" "}
                      <strong className="text-zinc-950">
                        {b.counts.products}
                      </strong>{" "}
                      prod ·{" "}
                      <strong className="text-zinc-950">
                        {b.counts.technicians}
                      </strong>{" "}
                      tech
                    </div>
                  </div>
                </div>

                {/* KYC Credentials + Commission Override Row */}
                <div className="mt-4 grid gap-4 border border-zinc-300 bg-[#f5f6f2] p-4 text-xs sm:grid-cols-2">
                  <div>
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                      KYC Registration Identifiers
                    </p>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono font-bold text-zinc-900">
                      <span>GST: {b.kyc.gstNumber || "—"}</span>
                      <span>PAN: {b.kyc.panNumber || "—"}</span>
                      <span>License: {b.kyc.tradeLicenseNumber || "—"}</span>
                    </div>
                    {b.kyc.rejectionReason && (
                      <p className="mt-2 border border-red-300 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700">
                        Last Rejection: {b.kyc.rejectionReason}
                      </p>
                    )}
                  </div>

                  <div>
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-600">
                      Commission (Effective:{" "}
                      <strong className="text-[#364c00]">
                        {b.effectiveCommission}%
                      </strong>{" "}
                      · Default: {b.sectorDefaultCommission}%)
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <div className="relative w-28">
                        <input
                          type="number"
                          min="0"
                          max="50"
                          step="any"
                          value={commVal}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) =>
                            setCommissionDrafts((prev) => ({
                              ...prev,
                              [b.id]: e.target.value,
                            }))
                          }
                          placeholder={`${b.sectorDefaultCommission}`}
                          className="w-full border border-zinc-300 bg-white py-1.5 pl-2.5 pr-6 font-mono text-xs font-bold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                        />
                        <Percent className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-zinc-500" />
                      </div>
                      <button
                        type="button"
                        disabled={isBusy || commVal.trim() === ""}
                        onClick={() =>
                          runAction(b.id, {
                            action: "set_commission",
                            commissionOverride: Number(commVal),
                          })
                        }
                        className="border border-[#09090b] bg-[#b3fc00] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-45"
                      >
                        Set Override
                      </button>
                      {b.commissionOverride !== null && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setCommissionDrafts((prev) => ({
                              ...prev,
                              [b.id]: "",
                            }));
                            runAction(b.id, {
                              action: "set_commission",
                              commissionOverride: null,
                            });
                          }}
                          className="border border-[#09090b] bg-white px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase text-zinc-800 hover:bg-zinc-100"
                        >
                          Reset Default
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Inline Reason Prompt (KYC Reject / Storefront Suspend) */}
                {isPromptOpen && reasonPrompt && (
                  <div className="mt-4 border-2 border-red-600 bg-red-50 p-4">
                    <label className="mb-1.5 block font-mono text-[10px] font-extrabold uppercase tracking-wider text-red-900">
                      {reasonPrompt.mode === "kyc_reject"
                        ? "KYC rejection reason (emailed to business owner)"
                        : "Storefront suspension reason (emailed to business owner)"}
                    </label>
                    <input
                      type="text"
                      value={reasonText}
                      onChange={(e) => setReasonText(e.target.value)}
                      placeholder="Enter clear reason..."
                      className="w-full border border-red-400 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                    <div className="mt-3 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setReasonPrompt(null);
                          setReasonText("");
                        }}
                        className="border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || reasonText.trim().length < 4}
                        onClick={() =>
                          reasonPrompt.mode === "kyc_reject"
                            ? runAction(b.id, {
                                action: "kyc_decision",
                                decision: "rejected",
                                reason: reasonText.trim(),
                              })
                            : runAction(b.id, {
                                action: "toggle_active",
                                isActive: false,
                                reason: reasonText.trim(),
                              })
                        }
                        className="border border-red-700 bg-red-600 px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase text-white hover:bg-red-700 disabled:opacity-55"
                      >
                        Confirm
                      </button>
                    </div>
                  </div>
                )}

                {/* Governance Action Controls */}
                {!isPromptOpen && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-4">
                    <div className="flex flex-wrap items-center gap-2">
                      {b.kyc.status !== "approved" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            runAction(b.id, {
                              action: "kyc_decision",
                              decision: "approved",
                            })
                          }
                          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-55 disabled:shadow-none"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Approve KYC
                        </button>
                      )}
                      {b.kyc.status !== "rejected" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setReasonPrompt({
                              businessId: b.id,
                              mode: "kyc_reject",
                            });
                            setReasonText("");
                          }}
                          className="inline-flex items-center gap-1.5 border border-amber-600 bg-amber-50 px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-amber-950 hover:bg-amber-100 disabled:opacity-55"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject KYC
                        </button>
                      )}
                    </div>

                    {b.isActive ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setReasonPrompt({
                            businessId: b.id,
                            mode: "suspend",
                          });
                          setReasonText("");
                        }}
                        className="inline-flex items-center gap-1.5 border border-red-600 bg-white px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-red-600 hover:bg-red-50 disabled:opacity-55"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        Suspend Storefront
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          runAction(b.id, {
                            action: "toggle_active",
                            isActive: true,
                          })
                        }
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-4 py-2 font-mono text-[11px] font-extrabold uppercase text-[#b3fc00] hover:bg-zinc-900 disabled:opacity-55"
                      >
                        <Power className="h-3.5 w-3.5" />
                        Reactivate Storefront
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
