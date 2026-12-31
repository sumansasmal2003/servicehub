"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Ban,
  Bike,
  Building2,
  CheckCircle2,
  Loader2,
  Mail,
  Phone,
  Search,
  Star,
  UserCheck,
  Users,
  Wrench,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  portal: "customer" | "business" | "technician" | "delivery";
  role: string;
  status: "active" | "suspended" | "pending";
  isEmailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  customerStats: { bookingsCount: number; ordersCount: number } | null;
  ownerStats: { businessesCount: number } | null;
  technicianProfiles: Array<{
    profileId: string;
    businessName: string;
    designation: string;
    availabilityStatus: string;
    totalJobsCompleted: number;
    ratingAvg: number;
    isActive: boolean;
  }>;
  deliveryProfiles?: Array<{
    profileId: string;
    businessName: string;
    vehicleType: string;
    vehicleNumber: string;
    approvalStatus: string;
    availabilityStatus: string;
    totalDeliveriesCompleted: number;
    ratingAvg: number;
  }>;
}

const PORTAL_FILTER: DropdownOption[] = [
  { value: "all", label: "All Portals" },
  { value: "customer", label: "Customers" },
  { value: "business", label: "Business Owners" },
  { value: "technician", label: "Technicians" },
  { value: "delivery", label: "Delivery Partners" },
];

const STATUS_FILTER: DropdownOption[] = [
  { value: "all", label: "All Statuses" },
  { value: "active", label: "Active" },
  { value: "suspended", label: "Suspended" },
];

const PORTAL_BADGE: Record<string, string> = {
  customer: "border-zinc-300 bg-[#f5f6f2] text-zinc-900",
  business: "border-[#09090b] bg-[#09090b] text-[#b3fc00]",
  technician: "border-[#09090b] bg-[#f7ffe6] text-[#121900]",
  delivery: "border-[#09090b] bg-[#b3fc00] text-[#09090b]",
};

export default function AdminUsersPage() {
  const [portal, setPortal] = useState("all");
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [suspendingId, setSuspendingId] = useState<string | null>(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (portal !== "all") params.set("portal", portal);
      if (status !== "all") params.set("status", status);
      if (q.trim()) params.set("q", q.trim());

      const res = await fetch(`/api/v1/admin/users?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load users.");
        return;
      }
      setUsers(json.data.users);
    } catch {
      setError("Network error while loading user accounts.");
    } finally {
      setLoading(false);
    }
  }, [portal, status, q]);

  useEffect(() => {
    const timer = setTimeout(loadUsers, 250);
    return () => clearTimeout(timer);
  }, [loadUsers]);

  async function updateUserStatus(
    userId: string,
    nextStatus: "active" | "suspended",
    reason = ""
  ) {
    setBusyId(userId);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus, reason }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update user status.");
        return;
      }
      setNotice(json.data.message);
      setSuspendingId(null);
      setSuspendReason("");
      await loadUsers();
    } catch {
      setError("Network error while updating account.");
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
            USER GOVERNANCE
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            All Users &amp; Partner Accounts
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Inspect, suspend, or reactivate Customers, Business Owners,
            Technicians, and Delivery Partners across all portals.
          </p>
        </div>

        <div className="border border-[#09090b] bg-white px-4 py-2 text-right">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Matching Accounts
          </p>
          <p className="font-mono text-lg font-extrabold text-zinc-950">
            {users.length}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="grid gap-3 border border-[#09090b] bg-white p-4 sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, email, or phone..."
            className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />
        </div>

        <AnimatedDropdown
          options={PORTAL_FILTER}
          value={portal}
          onChange={setPortal}
        />

        <AnimatedDropdown
          options={STATUS_FILTER}
          value={status}
          onChange={setStatus}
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
          Loading portal users...
        </div>
      ) : users.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
          <Users className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
          <p className="text-sm font-extrabold text-zinc-950">
            No matching accounts found.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {users.map((u) => {
            const isBusy = busyId === u.id;
            const isSuspending = suspendingId === u.id;
            const deliveryProfiles = u.deliveryProfiles ?? [];

            return (
              <div
                key={u.id}
                className="border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-extrabold text-zinc-950">
                        {u.name}
                      </span>
                      <span
                        className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                          PORTAL_BADGE[u.portal] ??
                          "border-zinc-300 bg-zinc-100 text-zinc-800"
                        }`}
                      >
                        {u.portal === "delivery"
                          ? "Delivery Partner"
                          : u.portal}
                      </span>
                      <span
                        className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                          u.status === "active"
                            ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                            : "border-red-600 bg-red-50 text-red-700"
                        }`}
                      >
                        {u.status}
                      </span>
                      {!u.isEmailVerified && (
                        <span className="border border-amber-600 bg-amber-50 px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-amber-900">
                          Unverified Email
                        </span>
                      )}
                    </div>

                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600">
                      <span className="inline-flex items-center gap-1">
                        <Mail className="h-3.5 w-3.5 text-zinc-400" />
                        {u.email}
                      </span>
                      {u.phone && (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                          <Phone className="h-3.5 w-3.5 text-zinc-400" />
                          {u.phone}
                        </span>
                      )}
                      <span className="font-mono text-[11px] text-zinc-500">
                        Joined {new Date(u.createdAt).toLocaleDateString("en-IN")}
                      </span>
                      {u.lastLoginAt && (
                        <span className="font-mono text-[11px] text-zinc-500">
                          Last login{" "}
                          {new Date(u.lastLoginAt).toLocaleDateString("en-IN")}
                        </span>
                      )}
                    </div>

                    {u.customerStats && (
                      <p className="mt-2 text-xs text-zinc-700">
                        Marketplace activity:{" "}
                        <strong className="font-mono text-zinc-950">
                          {u.customerStats.bookingsCount}
                        </strong>{" "}
                        service booking
                        {u.customerStats.bookingsCount === 1 ? "" : "s"} ·{" "}
                        <strong className="font-mono text-zinc-950">
                          {u.customerStats.ordersCount}
                        </strong>{" "}
                        product order
                        {u.customerStats.ordersCount === 1 ? "" : "s"}
                      </p>
                    )}

                    {u.ownerStats && (
                      <p className="mt-2 flex items-center gap-1.5 text-xs text-zinc-700">
                        <Building2 className="h-3.5 w-3.5 text-[#486500]" />
                        Owns{" "}
                        <strong className="font-mono text-zinc-950">
                          {u.ownerStats.businessesCount}
                        </strong>{" "}
                        registered business
                        {u.ownerStats.businessesCount === 1 ? "" : "es"}
                      </p>
                    )}

                    {u.technicianProfiles.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {u.technicianProfiles.map((tp) => (
                          <span
                            key={tp.profileId}
                            className="inline-flex items-center gap-1.5 border border-zinc-300 bg-[#f5f6f2] px-2.5 py-1 text-[11px] text-zinc-800"
                          >
                            <Wrench className="h-3 w-3 text-[#486500]" />
                            <strong>{tp.businessName}</strong> ({tp.designation}
                            ) ·{" "}
                            <span className="font-mono">
                              {tp.totalJobsCompleted} jobs
                            </span>
                            {tp.ratingAvg > 0 && (
                              <span className="inline-flex items-center gap-0.5 font-mono font-extrabold text-amber-700">
                                <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                                {tp.ratingAvg.toFixed(1)}
                              </span>
                            )}
                            <span className="font-mono text-[10px] font-bold uppercase text-zinc-500">
                              [{tp.availabilityStatus}]
                            </span>
                          </span>
                        ))}
                      </div>
                    )}

                    {deliveryProfiles.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {deliveryProfiles.map((dp) => (
                          <span
                            key={dp.profileId}
                            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#f7ffe6] px-2.5 py-1 text-[11px] text-[#121900]"
                          >
                            <Bike className="h-3 w-3 text-[#486500]" />
                            <strong>{dp.businessName}</strong> (
                            {dp.vehicleType.replace(/_/g, " ")}
                            {dp.vehicleNumber ? ` · ${dp.vehicleNumber}` : ""})
                            ·{" "}
                            <span className="font-mono font-bold">
                              {dp.totalDeliveriesCompleted} drops
                            </span>
                            {dp.ratingAvg > 0 && (
                              <span className="inline-flex items-center gap-0.5 font-mono font-extrabold text-amber-700">
                                <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                                {dp.ratingAvg.toFixed(1)}
                              </span>
                            )}
                            <span className="font-mono text-[10px] font-extrabold uppercase text-[#364c00]">
                              [{dp.approvalStatus} / {dp.availabilityStatus}]
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Action Button */}
                  <div className="shrink-0">
                    {u.status === "active" ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setSuspendingId(u.id);
                          setSuspendReason("");
                        }}
                        className="inline-flex items-center gap-1.5 border border-red-600 bg-white px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-red-600 hover:bg-red-50 disabled:opacity-55"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        Suspend Account
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => updateUserStatus(u.id, "active")}
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <UserCheck className="h-3.5 w-3.5" />
                        )}
                        Reactivate
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Suspend Reason Prompt */}
                {isSuspending && (
                  <div className="mt-4 border-2 border-red-600 bg-red-50 p-4">
                    <label className="mb-1.5 block font-mono text-[10px] font-extrabold uppercase tracking-wider text-red-900">
                      Suspension reason (emailed to {u.email} &amp; logged in
                      audit trail)
                    </label>
                    <input
                      type="text"
                      value={suspendReason}
                      onChange={(e) => setSuspendReason(e.target.value)}
                      placeholder="e.g., Repeated policy violation / fraudulent activity"
                      className="w-full border border-red-400 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                    <div className="mt-3 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSuspendingId(null);
                          setSuspendReason("");
                        }}
                        className="border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || suspendReason.trim().length < 4}
                        onClick={() =>
                          updateUserStatus(
                            u.id,
                            "suspended",
                            suspendReason.trim()
                          )
                        }
                        className="border border-red-700 bg-red-600 px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase text-white hover:bg-red-700 disabled:opacity-55"
                      >
                        Confirm Suspension
                      </button>
                    </div>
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
