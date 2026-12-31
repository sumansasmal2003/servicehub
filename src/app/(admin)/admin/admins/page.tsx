"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Plus,
  ShieldCheck,
  UserCheck,
  UserX,
} from "lucide-react";

type AdminPermission =
  | "manage_kyc"
  | "manage_sectors"
  | "manage_disputes"
  | "manage_payouts"
  | "manage_moderation";

const ALL_PERMISSIONS: Array<{ key: AdminPermission; label: string }> = [
  { key: "manage_kyc", label: "Business KYC" },
  { key: "manage_sectors", label: "Sectors & Categories" },
  { key: "manage_disputes", label: "Disputes" },
  { key: "manage_payouts", label: "Payouts" },
  { key: "manage_moderation", label: "Moderation" },
];

interface AdminRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: "super_admin" | "admin";
  permissions: AdminPermission[];
  status: "active" | "suspended";
  lastLoginAt: string | null;
}

export default function AdminTeamPage() {
  const [admins, setAdmins] = useState<AdminRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // New Normal Admin Form
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [permissions, setPermissions] = useState<AdminPermission[]>([
    "manage_kyc",
    "manage_sectors",
  ]);

  async function fetchAdmins() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/v1/admin/admins", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load admin team.");
        return;
      }
      setAdmins(json.data.admins);
    } catch {
      setError("Network error while loading admin team.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchAdmins();
  }, []);

  function toggleFormPermission(perm: AdminPermission) {
    setPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  }

  async function handleCreateAdmin(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);

    try {
      const res = await fetch("/api/v1/admin/admins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, phone, password, permissions }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setError(json.message || "Could not create Normal Admin.");
        return;
      }

      const devInfo = json.data.devPassword
        ? ` (Dev temp password: ${json.data.devPassword})`
        : "";
      setNotice(`Normal Admin created & credentials emailed.${devInfo}`);
      setName("");
      setEmail("");
      setPhone("");
      setPassword("");
      await fetchAdmins();
    } catch {
      setError("Network error while creating admin.");
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateAdmin(
    adminId: string,
    payload: { permissions?: AdminPermission[]; status?: "active" | "suspended" }
  ) {
    setBusyId(adminId);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/admin/admins/${adminId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to update admin.");
        return;
      }
      setNotice("Admin permissions/status updated.");
      await fetchAdmins();
    } catch {
      setError("Network error while updating admin.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b border-zinc-300 pb-5">
        <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
          ACCESS CONTROL (RBAC)
        </span>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
          Admin Team &amp; Permissions
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Super Admin control: onboard Normal Admins and scope their operational
          permissions.
        </p>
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

      {/* Create Normal Admin Form */}
      <form
        onSubmit={handleCreateAdmin}
        className="border border-[#09090b] bg-white p-5 sm:p-6"
      >
        <div className="mb-5 flex items-center gap-2.5 border-b border-zinc-200 pb-3.5">
          <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
            <Plus className="h-4 w-4 stroke-[2.5]" />
          </span>
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-zinc-950">
            Add Normal Admin
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Full Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Operations Manager"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>
          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Email Address *
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ops@servicehub.local"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>
          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Phone (Optional)
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>
          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Password (Optional)
            </label>
            <input
              type="text"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Auto-generated & emailed"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>
        </div>

        <div className="mt-4">
          <p className="mb-2 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
            Assign Permissions
          </p>
          <div className="flex flex-wrap gap-2">
            {ALL_PERMISSIONS.map((perm) => {
              const active = permissions.includes(perm.key);
              return (
                <button
                  key={perm.key}
                  type="button"
                  onClick={() => toggleFormPermission(perm.key)}
                  className={`border px-3 py-1.5 font-mono text-[11px] font-extrabold uppercase transition-colors ${
                    active
                      ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                      : "border-zinc-300 bg-white text-zinc-600 hover:border-[#09090b] hover:bg-[#f7ffe6] hover:text-[#09090b]"
                  }`}
                >
                  {perm.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-5 flex justify-end border-t border-zinc-200 pt-4">
          <button
            type="submit"
            disabled={saving || permissions.length === 0}
            className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-5 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-45 disabled:shadow-none"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Create &amp; Email Credentials
          </button>
        </div>
      </form>

      {/* Admin List */}
      <div className="border border-[#09090b] bg-white">
        <div className="border-b-2 border-[#b3fc00] bg-[#09090b] px-5 py-4 text-white">
          <h2 className="font-mono text-xs font-extrabold uppercase tracking-[0.16em] text-[#b3fc00]">
            Existing Administrators ({admins.length})
          </h2>
        </div>

        {loading ? (
          <div className="flex items-center justify-center p-10 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
            Loading admins...
          </div>
        ) : (
          <div className="divide-y divide-zinc-200">
            {admins.map((admin) => {
              const isSuper = admin.role === "super_admin";
              const isBusy = busyId === admin.id;
              return (
                <div
                  key={admin.id}
                  className="flex flex-col gap-4 px-5 py-4 transition-colors hover:bg-[#f7ffe6]/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-zinc-950">
                        {admin.name}
                      </span>
                      <span
                        className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                          isSuper
                            ? "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
                            : "border-zinc-300 bg-[#f5f6f2] text-zinc-800"
                        }`}
                      >
                        {isSuper ? "Super Admin" : "Normal Admin"}
                      </span>
                      <span
                        className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                          admin.status === "active"
                            ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                            : "border-red-600 bg-red-50 text-red-700"
                        }`}
                      >
                        {admin.status}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-xs text-zinc-600">
                      {admin.email}
                    </p>

                    {!isSuper && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {ALL_PERMISSIONS.map((perm) => {
                          const enabled = admin.permissions.includes(perm.key);
                          return (
                            <button
                              key={perm.key}
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                const next = enabled
                                  ? admin.permissions.filter(
                                      (p) => p !== perm.key
                                    )
                                  : [...admin.permissions, perm.key];
                                if (next.length === 0) return;
                                handleUpdateAdmin(admin.id, {
                                  permissions: next,
                                });
                              }}
                              className={`border px-2.5 py-1 font-mono text-[10px] font-bold uppercase transition-colors ${
                                enabled
                                  ? "border-[#09090b] bg-[#f7ffe6] text-[#121900] hover:bg-[#b3fc00]"
                                  : "border-zinc-300 bg-white text-zinc-400 hover:border-[#09090b] hover:text-zinc-900"
                              }`}
                            >
                              {perm.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="shrink-0">
                    {isSuper ? (
                      <span className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#b3fc00]">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Unrestricted
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleUpdateAdmin(admin.id, {
                            status:
                              admin.status === "active"
                                ? "suspended"
                                : "active",
                          })
                        }
                        className={`inline-flex items-center gap-1.5 border px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase transition-colors disabled:opacity-55 ${
                          admin.status === "active"
                            ? "border-red-600 bg-white text-red-600 hover:bg-red-50"
                            : "border-[#09090b] bg-[#b3fc00] text-[#09090b] hover:bg-[#a1e300]"
                        }`}
                      >
                        {admin.status === "active" ? (
                          <>
                            <UserX className="h-3.5 w-3.5" />
                            Suspend
                          </>
                        ) : (
                          <>
                            <UserCheck className="h-3.5 w-3.5" />
                            Reactivate
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
