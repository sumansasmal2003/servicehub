"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Ban,
  Bike,
  Building2,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Phone,
  Power,
  Radar,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  UserCheck,
  Wallet,
  XCircle,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface AdminDeliveryPartnerRow {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  userStatus: "active" | "suspended" | "pending";
  business: {
    id: string;
    name: string;
    city: string;
  };
  approvalStatus: "pending" | "approved" | "rejected" | "suspended";
  rejectionReason: string;
  kyc: {
    panMasked: string;
    aadhaarMasked: string;
    drivingLicenseNumber: string;
  };
  vehicle: {
    vehicleType: string;
    vehicleNumber: string;
    vehicleModel: string;
  };
  bankDetails: {
    bankName: string;
    accountNumberMasked: string;
    ifscCode: string;
    upiId: string;
    preferredMethod: "bank_transfer" | "upi";
  };
  servicePincodes: string[];
  maxRadiusKm: number;
  availabilityStatus: "online" | "busy" | "offline";
  gpsFresh: boolean;
  activeOrderCount: number;
  maxConcurrentOrders: number;
  payoutType: "fixed_per_delivery" | "base_plus_km";
  basePayoutAmount: number;
  perKmRate: number;
  walletBalance: number;
  totalDeliveriesCompleted: number;
  ratingAvg: number;
  ratingCount: number;
  createdAt: string;
}

interface DeliverySummary {
  total: number;
  pending: number;
  approved: number;
  onlineNow: number;
  suspended: number;
}

const APPROVAL_FILTER: DropdownOption[] = [
  { value: "all", label: "All Approval Statuses" },
  { value: "pending", label: "Pending Approval" },
  { value: "approved", label: "Approved Fleet" },
  { value: "rejected", label: "Rejected" },
  { value: "suspended", label: "Suspended" },
];

const DUTY_FILTER: DropdownOption[] = [
  { value: "all", label: "All Duty States" },
  { value: "online", label: "Online Now" },
  { value: "busy", label: "Busy (On Delivery)" },
  { value: "offline", label: "Offline" },
];

function approvalBadge(status: AdminDeliveryPartnerRow["approvalStatus"]) {
  switch (status) {
    case "approved":
      return "border-[#09090b] bg-[#b3fc00] text-[#09090b]";
    case "pending":
      return "border-amber-600 bg-amber-50 text-amber-900";
    case "rejected":
      return "border-red-600 bg-red-50 text-red-700";
    default:
      return "border-zinc-400 bg-zinc-200 text-zinc-700";
  }
}

export default function AdminDeliveryPartnersPage() {
  const [approvalStatus, setApprovalStatus] = useState("all");
  const [dutyFilter, setDutyFilter] = useState("all");
  const [q, setQ] = useState("");

  const [summary, setSummary] = useState<DeliverySummary>({
    total: 0,
    pending: 0,
    approved: 0,
    onlineNow: 0,
    suspended: 0,
  });
  const [partners, setPartners] = useState<AdminDeliveryPartnerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [reasonPrompt, setReasonPrompt] = useState<{
    partnerId: string;
    mode: "reject" | "suspend";
  } | null>(null);
  const [reasonText, setReasonText] = useState("");

  const loadPartners = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (approvalStatus !== "all") params.set("status", approvalStatus);
      if (dutyFilter !== "all") params.set("availability", dutyFilter);
      if (q.trim()) params.set("q", q.trim());

      const res = await fetch(
        `/api/v1/admin/delivery-partners?${params.toString()}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load delivery partners.");
        return;
      }
      setSummary(
        json.data.summary ?? {
          total: 0,
          pending: 0,
          approved: 0,
          onlineNow: 0,
          suspended: 0,
        }
      );
      setPartners(json.data.partners || []);
    } catch {
      setError("Network error while loading delivery partners.");
    } finally {
      setLoading(false);
    }
  }, [approvalStatus, dutyFilter, q]);

  useEffect(() => {
    const timer = setTimeout(loadPartners, 250);
    return () => clearTimeout(timer);
  }, [loadPartners]);

  async function runAction(
    partnerId: string,
    payload: {
      action: "approve" | "reject" | "suspend" | "reactivate";
      reason?: string;
    }
  ) {
    setBusyId(partnerId);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/admin/delivery-partners/${partnerId}`, {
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
      await loadPartners();
    } catch {
      setError("Network error while updating delivery partner.");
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
            FLEET GOVERNANCE
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Delivery Partners &amp; Fleet Control
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Oversee delivery partners across every business—verify KYC, suspend
            or reactivate riders, and monitor live fleet capacity.
          </p>
        </div>

        <button
          type="button"
          onClick={loadPartners}
          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-zinc-950 hover:bg-[#f7ffe6]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Fleet
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Pending Approval
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-amber-600 bg-amber-50 text-amber-800">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-amber-700">
            {summary.pending}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Approved Fleet
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
              <UserCheck className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {summary.approved}
          </p>
          <p className="mt-1 font-mono text-[10px] text-zinc-500">
            {summary.total} total registered
          </p>
        </div>

        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Online Right Now
            </p>
            <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
              <Radar className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-[#b3fc00]">
            {summary.onlineNow}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Suspended Riders
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-red-600 bg-red-50 text-red-700">
              <Ban className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-red-600">
            {summary.suspended}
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
            placeholder="Search rider name, phone, plate, business..."
            className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />
        </div>

        <AnimatedDropdown
          options={APPROVAL_FILTER}
          value={approvalStatus}
          onChange={setApprovalStatus}
        />

        <AnimatedDropdown
          options={DUTY_FILTER}
          value={dutyFilter}
          onChange={setDutyFilter}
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
          Loading delivery partners...
        </div>
      ) : partners.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
          <Bike className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
          <p className="text-sm font-extrabold text-zinc-950">
            No delivery partners match your filters.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {partners.map((p) => {
            const isBusy = busyId === p.id;
            const isPromptOpen = reasonPrompt?.partnerId === p.id;

            return (
              <div
                key={p.id}
                className="border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b] sm:p-6"
              >
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-extrabold text-zinc-950">
                        {p.name}
                      </h3>
                      <span
                        className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${approvalBadge(
                          p.approvalStatus
                        )}`}
                      >
                        {p.approvalStatus}
                      </span>
                      {p.approvalStatus === "approved" && (
                        <span
                          className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                            p.availabilityStatus === "online"
                              ? "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
                              : p.availabilityStatus === "busy"
                              ? "border-amber-600 bg-amber-50 text-amber-900"
                              : "border-zinc-300 bg-zinc-100 text-zinc-600"
                          }`}
                        >
                          {p.availabilityStatus}
                        </span>
                      )}
                      {p.gpsFresh && (
                        <span className="inline-flex items-center gap-1 border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-[#121900]">
                          <span className="h-1.5 w-1.5 bg-[#09090b]" />
                          Live GPS
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-600">
                      <span className="inline-flex items-center gap-1 font-bold text-zinc-950">
                        <Building2 className="h-3.5 w-3.5 text-[#486500]" />
                        {p.business.name} ({p.business.city})
                      </span>
                      <span>{p.email}</span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                        <Phone className="h-3 w-3 text-zinc-400" />
                        {p.phone}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                    {p.ratingCount > 0 && (
                      <span className="inline-flex items-center gap-1 border border-amber-600 bg-amber-50 px-2.5 py-1 font-extrabold text-amber-900">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                        {p.ratingAvg.toFixed(1)} ({p.ratingCount})
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 border border-[#09090b] bg-[#09090b] px-3 py-1 font-extrabold text-[#b3fc00]">
                      <Wallet className="h-3.5 w-3.5" />
                      ₹{p.walletBalance.toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>

                {/* Details Matrix */}
                <div className="mt-4 grid gap-3 border border-zinc-300 bg-[#f5f6f2] p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <p className="font-mono text-[9px] font-bold uppercase text-zinc-500">
                      Vehicle &amp; Plate
                    </p>
                    <p className="mt-1 font-bold capitalize text-zinc-950">
                      {p.vehicle.vehicleType.replace(/_/g, " ")}
                    </p>
                    <p className="font-mono text-[11px] text-zinc-600">
                      {p.vehicle.vehicleNumber || "No plate"}
                    </p>
                  </div>

                  <div>
                    <p className="font-mono text-[9px] font-bold uppercase text-zinc-500">
                      Masked KYC Vault
                    </p>
                    <p className="mt-1 font-mono font-bold text-zinc-900">
                      PAN: {p.kyc.panMasked || "—"}
                    </p>
                    <p className="font-mono text-[11px] text-zinc-600">
                      ID: {p.kyc.aadhaarMasked || "—"}
                    </p>
                  </div>

                  <div>
                    <p className="font-mono text-[9px] font-bold uppercase text-zinc-500">
                      Payout Account &amp; Terms
                    </p>
                    <p className="mt-1 truncate font-bold text-zinc-950">
                      {p.bankDetails.bankName || "UPI"} (
                      {p.bankDetails.accountNumberMasked || p.bankDetails.upiId})
                    </p>
                    <p className="font-mono text-[11px] font-bold text-[#364c00]">
                      {p.payoutType === "base_plus_km"
                        ? `₹${p.basePayoutAmount} + ₹${p.perKmRate}/km`
                        : `₹${p.basePayoutAmount} / delivery`}
                    </p>
                  </div>

                  <div>
                    <p className="font-mono text-[9px] font-bold uppercase text-zinc-500">
                      Coverage &amp; Load
                    </p>
                    <p className="mt-1 flex items-center gap-1 font-mono text-[11px] font-bold text-zinc-900">
                      <MapPin className="h-3 w-3 text-[#486500]" />
                      {p.servicePincodes.slice(0, 3).join(", ")}
                      {p.servicePincodes.length > 3
                        ? ` +${p.servicePincodes.length - 3}`
                        : ""}{" "}
                      ({p.maxRadiusKm}km)
                    </p>
                    <p className="font-mono text-[11px] text-zinc-600">
                      Load {p.activeOrderCount}/{p.maxConcurrentOrders} ·{" "}
                      {p.totalDeliveriesCompleted} drops
                    </p>
                  </div>
                </div>

                {p.rejectionReason && (
                  <p className="mt-3 border border-red-600 bg-red-50 px-3 py-2 text-xs text-red-700">
                    <strong>Note:</strong> {p.rejectionReason}
                  </p>
                )}

                {/* Inline Reason Prompt */}
                {isPromptOpen && reasonPrompt && (
                  <div className="mt-4 border-2 border-red-600 bg-red-50 p-4">
                    <label className="mb-1.5 block font-mono text-[10px] font-extrabold uppercase tracking-wider text-red-900">
                      {reasonPrompt.mode === "reject"
                        ? "Rejection reason (emailed to rider & logged in audit trail)"
                        : "Suspension reason (blocks rider dispatch & logged in audit trail)"}
                    </label>
                    <input
                      type="text"
                      value={reasonText}
                      onChange={(e) => setReasonText(e.target.value)}
                      placeholder="Enter a clear administrative reason..."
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
                          runAction(p.id, {
                            action: reasonPrompt.mode,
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

                {/* Admin Governance Controls */}
                {!isPromptOpen && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-4">
                    <div className="flex flex-wrap items-center gap-2">
                      {p.approvalStatus === "pending" && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => runAction(p.id, { action: "approve" })}
                            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Approve Partner
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setReasonPrompt({
                                partnerId: p.id,
                                mode: "reject",
                              });
                              setReasonText("");
                            }}
                            className="inline-flex items-center gap-1.5 border border-amber-600 bg-amber-50 px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-amber-950 hover:bg-amber-100 disabled:opacity-55"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject KYC
                          </button>
                        </>
                      )}
                    </div>

                    {p.approvalStatus === "approved" ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setReasonPrompt({
                            partnerId: p.id,
                            mode: "suspend",
                          });
                          setReasonText("");
                        }}
                        className="inline-flex items-center gap-1.5 border border-red-600 bg-white px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-red-600 hover:bg-red-50 disabled:opacity-55"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        Suspend Rider
                      </button>
                    ) : p.approvalStatus === "suspended" ||
                      p.approvalStatus === "rejected" ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          runAction(p.id, {
                            action:
                              p.approvalStatus === "rejected"
                                ? "approve"
                                : "reactivate",
                          })
                        }
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-4 py-2 font-mono text-[11px] font-extrabold uppercase text-[#b3fc00] hover:bg-zinc-900 disabled:opacity-55"
                      >
                        <Power className="h-3.5 w-3.5" />
                        {p.approvalStatus === "rejected"
                          ? "Approve Partner"
                          : "Reactivate Rider"}
                      </button>
                    ) : null}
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
