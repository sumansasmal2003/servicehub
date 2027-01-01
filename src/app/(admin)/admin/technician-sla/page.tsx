"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";

interface SlaTechnicianRow {
  profileId: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  userStatus: string;
  businessName: string;
  businessCity: string;
  designation: string;
  availabilityStatus: string;
  isActive: boolean;
  consecutiveMissedOffers: number;
  totalMissedOffers: number;
  maxStrikes: number;
  lastMissedOfferAt: string | null;
  isSlaSuspended: boolean;
  slaSuspendedAt: string | null;
  slaSuspendedUntil: string | null;
  remainingDays: number;
  slaSuspensionReason: string;
}

export default function AdminTechnicianSlaPage() {
  const [summary, setSummary] = useState({
    suspendedCount: 0,
    atRiskCount: 0,
    highRiskCount: 0,
  });
  const [technicians, setTechnicians] = useState<SlaTechnicianRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [sweeping, setSweeping] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/v1/admin/technicians/suspensions", {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load technician SLA records.");
        return;
      }
      setSummary(json.data.summary);
      setTechnicians(json.data.technicians || []);
    } catch {
      setError("Network error while loading SLA governance console.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleRunSweep() {
    setSweeping(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/v1/admin/technicians/suspensions", {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "SLA sweep failed.");
        return;
      }
      setNotice(json.data.message);
      await loadData();
    } finally {
      setSweeping(false);
    }
  }

  async function handleRevoke(profileId: string) {
    if (revokeReason.trim().length < 4) return;
    setBusyId(profileId);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/v1/admin/technicians/suspensions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId,
          reason: revokeReason.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not revoke suspension.");
        return;
      }
      setNotice(json.data.message);
      setRevokingId(null);
      setRevokeReason("");
      await loadData();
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
            ADMIN-ONLY SLA GOVERNANCE
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Technician Offer SLA &amp; 30-Day Suspensions
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Online technicians who miss 5 consecutive booking offers (30-min
            timeout) are auto-suspended for 30 days. Only Platform Admin can
            revoke early.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={sweeping}
            onClick={handleRunSweep}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
          >
            {sweeping ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            Run SLA Sweep Now
          </button>

          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-zinc-950 hover:bg-[#f7ffe6]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Active 30-Day Suspensions
            </p>
            <ShieldAlert className="h-5 w-5 text-[#b3fc00]" />
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-[#b3fc00]">
            {summary.suspendedCount}
          </p>
          <p className="mt-1 font-mono text-[10px] text-zinc-400">
            Revocable by Admin only
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              High Risk (3–4 Strikes)
            </p>
            <AlertTriangle className="h-5 w-5 text-amber-600" />
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-amber-700">
            {summary.highRiskCount}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Close to auto-suspension
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Watchlist (1–4 Strikes)
            </p>
            <Clock className="h-5 w-5 text-zinc-700" />
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {summary.atRiskCount}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Resets to 0 on next accepted job
          </p>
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
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading technician SLA records...
        </div>
      ) : technicians.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
          <ShieldCheck className="mx-auto mb-3 h-8 w-8 text-[#486500]" />
          <p className="text-sm font-extrabold text-zinc-950">
            No technicians with missed-offer strikes or active SLA suspensions
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {technicians.map((t) => {
            const isRevoking = revokingId === t.profileId;
            const isBusy = busyId === t.profileId;

            return (
              <div
                key={t.profileId}
                className={`border bg-white p-5 ${
                  t.isSlaSuspended
                    ? "border-2 border-red-600 shadow-[4px_4px_0px_#dc2626]"
                    : "border-[#09090b]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-extrabold text-zinc-950">
                        {t.name}
                      </h3>
                      {t.isSlaSuspended ? (
                        <span className="border border-red-600 bg-red-600 px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-white">
                          SUSPENDED · {t.remainingDays}D LEFT
                        </span>
                      ) : (
                        <span className="border border-amber-600 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-amber-900">
                          {t.consecutiveMissedOffers} / {t.maxStrikes} STRIKES
                        </span>
                      )}
                      <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-zinc-700">
                        {t.businessName}
                      </span>
                    </div>

                    <p className="mt-1 font-mono text-xs text-zinc-600">
                      {t.email} · {t.phone}
                      {t.businessCity ? ` · ${t.businessCity}` : ""}
                    </p>

                    <p className="mt-1.5 font-mono text-[11px] text-zinc-700">
                      CONSECUTIVE MISSES:{" "}
                      <strong>
                        {t.consecutiveMissedOffers}/{t.maxStrikes}
                      </strong>{" "}
                      · LIFETIME MISSES: <strong>{t.totalMissedOffers}</strong>
                      {t.slaSuspendedUntil && (
                        <>
                          {" "}
                          · SUSPENDED UNTIL:{" "}
                          <strong className="text-red-700">
                            {new Date(t.slaSuspendedUntil).toLocaleDateString(
                              "en-IN"
                            )}
                          </strong>
                        </>
                      )}
                    </p>

                    {t.slaSuspensionReason && (
                      <p className="mt-2 border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                        {t.slaSuspensionReason}
                      </p>
                    )}
                  </div>

                  {t.isSlaSuspended && !isRevoking && (
                    <button
                      type="button"
                      onClick={() => {
                        setRevokingId(t.profileId);
                        setRevokeReason("");
                      }}
                      className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                    >
                      <ShieldCheck className="h-4 w-4" />
                      Revoke Suspension (Admin)
                    </button>
                  )}
                </div>

                {isRevoking && (
                  <div className="mt-4 border-2 border-[#09090b] bg-[#f7ffe6] p-4">
                    <label className="mb-1.5 block font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#121900]">
                      Audit Reason for Revoking 30-Day Suspension *
                    </label>
                    <input
                      type="text"
                      value={revokeReason}
                      onChange={(e) => setRevokeReason(e.target.value)}
                      placeholder="e.g., Verified network outage appeal with business manager..."
                      className="w-full border border-[#09090b] bg-white px-3 py-2 text-xs text-zinc-950 focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                    <div className="mt-3 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRevokingId(null);
                          setRevokeReason("");
                        }}
                        className="border border-[#09090b] bg-white px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase text-zinc-900"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || revokeReason.trim().length < 4}
                        onClick={() => handleRevoke(t.profileId)}
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-4 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#b3fc00] disabled:opacity-50"
                      >
                        {isBusy && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        Confirm Revoke &amp; Reset Strikes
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
