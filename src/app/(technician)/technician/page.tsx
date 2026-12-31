"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  KeyRound,
  Loader2,
  MapPin,
  Power,
  Wallet,
  XCircle,
} from "lucide-react";

interface OverviewResponse {
  technician: {
    name: string;
    email: string;
    phone: string;
    mustChangePassword: boolean;
    availabilityStatus: "available" | "on_job" | "offline";
  };
  stats: {
    pendingOffersCount: number;
    activeJobsCount: number;
    completedJobsCount: number;
    totalWalletBalance: number;
  };
  affiliations: Array<{
    profileId: string;
    businessName: string;
    businessCity: string;
    designation: string;
    payoutType: string;
    payoutValue: number;
    walletBalance: number;
  }>;
}

interface OfferItem {
  id: string;
  bookingNumber: string;
  serviceSnapshot: { title: string; durationMins: number };
  scheduledDate: string;
  scheduledSlot: string;
  estimatedPayout: number;
  business: { name: string };
  address: { city: string; state: string; pincode: string };
}

export default function TechnicianDashboardPage() {
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [offers, setOffers] = useState<OfferItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [busyOfferId, setBusyOfferId] = useState<string | null>(null);
  const [decliningId, setDecliningId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [ovRes, ofRes] = await Promise.all([
        fetch("/api/v1/technician/overview", { cache: "no-store" }),
        fetch("/api/v1/technician/jobs?tab=offers", { cache: "no-store" }),
      ]);
      const [ovJson, ofJson] = await Promise.all([ovRes.json(), ofRes.json()]);

      if (!ovRes.ok || !ovJson.success) {
        setError(ovJson.message || "Failed to load dashboard.");
        return;
      }
      setOverview(ovJson.data);
      if (ofRes.ok && ofJson.success) {
        setOffers(ofJson.data.jobs);
      }
    } catch {
      setError("Network error while loading dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function toggleAvailability() {
    if (!overview || overview.technician.availabilityStatus === "on_job") return;
    setToggling(true);
    setError("");
    setNotice("");
    const nextStatus =
      overview.technician.availabilityStatus === "available"
        ? "offline"
        : "available";

    try {
      const res = await fetch("/api/v1/technician/availability", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update status.");
        return;
      }
      setNotice(`You are now marked ${nextStatus}.`);
      await loadAll();
    } finally {
      setToggling(false);
    }
  }

  async function respondToOffer(
    bookingId: string,
    decision: "accept" | "decline",
    reason = ""
  ) {
    setBusyOfferId(bookingId);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/technician/jobs/${bookingId}/respond`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, reason }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not process offer.");
        return;
      }
      setNotice(json.data.message);
      setDecliningId(null);
      setDeclineReason("");
      await loadAll();
    } finally {
      setBusyOfferId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
        Loading your workspace...
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="border border-red-600 bg-red-50 p-5 text-xs font-semibold text-red-700">
        {error || "Unable to load technician overview."}
      </div>
    );
  }

  const avail = overview.technician.availabilityStatus;

  return (
    <div className="space-y-6">
      {/* Header + Availability Toggle */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            FIELD COMMAND
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Welcome, {overview.technician.name}
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Review incoming service offers, execute assigned jobs, and monitor
            your wallet payouts.
          </p>
        </div>

        <button
          type="button"
          disabled={toggling || avail === "on_job"}
          onClick={toggleAvailability}
          className={`inline-flex items-center gap-2 border-2 px-4 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider transition-all disabled:cursor-not-allowed disabled:opacity-60 ${
            avail === "available"
              ? "border-[#09090b] bg-[#b3fc00] text-[#09090b] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
              : avail === "on_job"
              ? "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
              : "border-[#09090b] bg-white text-zinc-800 hover:bg-[#f7ffe6]"
          }`}
        >
          <Power className="h-4 w-4" />
          {toggling
            ? "Updating..."
            : avail === "on_job"
            ? "Currently On Job"
            : avail === "available"
            ? "Online · Available"
            : "Offline (Go Online)"}
        </button>
      </div>

      {/* First-Login Password Reminder */}
      {overview.technician.mustChangePassword && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-[#09090b] bg-[#09090b] p-4 text-xs text-white shadow-[4px_4px_0px_#b3fc00]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center bg-[#b3fc00] text-[#09090b]">
              <KeyRound className="h-4 w-4" />
            </span>
            <span>
              You are using a temporary emailed password. Update it now to
              secure your Technician Portal account.
            </span>
          </div>
          <Link
            href="/technician/settings"
            className="border border-[#b3fc00] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300]"
          >
            Update Password
          </Link>
        </div>
      )}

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

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-[#09090b] bg-white p-5">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Pending Offers
          </p>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {overview.stats.pendingOffersCount}
          </p>
          <p className="mt-1.5 text-xs text-zinc-500">Awaiting your response</p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Active Jobs
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
              <Briefcase className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {overview.stats.activeJobsCount}
          </p>
          <Link
            href="/technician/jobs"
            className="mt-1.5 inline-flex items-center gap-1 font-mono text-[11px] font-extrabold uppercase text-[#364c00] hover:text-[#09090b]"
          >
            Open execution board <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Completed Jobs
          </p>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {overview.stats.completedJobsCount}
          </p>
          <p className="mt-1.5 text-xs text-zinc-500">
            Verified via Completion OTP
          </p>
        </div>

        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Wallet Balance
            </p>
            <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-[#b3fc00]">
            ₹{overview.stats.totalWalletBalance.toLocaleString("en-IN")}
          </p>
          <Link
            href="/technician/earnings"
            className="mt-1.5 inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase text-zinc-300 hover:text-[#b3fc00]"
          >
            Withdraw / Ledger <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {/* Pending Offers Inbox */}
      <div className="border border-[#09090b] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#b3fc00] bg-[#09090b] px-5 py-4 text-white">
          <div>
            <h2 className="font-mono text-xs font-extrabold uppercase tracking-[0.16em] text-[#b3fc00]">
              Incoming Job Offers ({offers.length})
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Accept an offer to unlock full customer address, contact number,
              and direct chat.
            </p>
          </div>
        </div>

        {offers.length === 0 ? (
          <div className="p-10 text-center text-xs font-semibold text-zinc-600">
            No pending job offers right now. Stay online to receive new
            dispatches.
          </div>
        ) : (
          <div className="divide-y divide-zinc-200">
            {offers.map((offer) => {
              const isBusy = busyOfferId === offer.id;
              const isDeclining = decliningId === offer.id;

              return (
                <div
                  key={offer.id}
                  className="p-5 transition-colors hover:bg-[#f7ffe6]/40"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[11px] font-extrabold text-zinc-900">
                          {offer.bookingNumber}
                        </span>
                        <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#121900]">
                          {offer.business.name}
                        </span>
                      </div>
                      <h3 className="mt-2 text-base font-extrabold text-zinc-950">
                        {offer.serviceSnapshot.title}
                      </h3>
                      <div className="mt-2 flex flex-wrap gap-4 text-xs text-zinc-700">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <Calendar className="h-3.5 w-3.5 text-[#486500]" />
                          {offer.scheduledDate} · {offer.scheduledSlot}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-[#486500]" />
                          {offer.address.city}, {offer.address.state} (
                          <span className="font-mono font-bold text-zinc-950">
                            {offer.address.pincode}
                          </span>
                          )
                        </span>
                      </div>
                    </div>

                    <div className="border border-[#09090b] bg-[#09090b] px-4 py-2 text-right text-white">
                      <span className="block font-mono text-[9px] font-bold uppercase tracking-wider text-zinc-400">
                        Est. Payout
                      </span>
                      <span className="font-mono text-lg font-extrabold text-[#b3fc00]">
                        ₹{offer.estimatedPayout.toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>

                  {isDeclining && (
                    <div className="mt-4 border-2 border-red-600 bg-red-50 p-3.5">
                      <label className="mb-1.5 block font-mono text-[10px] font-extrabold uppercase tracking-wider text-red-900">
                        Reason for declining (shared with {offer.business.name})
                      </label>
                      <input
                        type="text"
                        value={declineReason}
                        onChange={(e) => setDeclineReason(e.target.value)}
                        placeholder="e.g., Already booked in another zone during this slot"
                        className="w-full border border-red-400 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                      <div className="mt-2.5 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setDecliningId(null);
                            setDeclineReason("");
                          }}
                          className="border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || declineReason.trim().length < 3}
                          onClick={() =>
                            respondToOffer(offer.id, "decline", declineReason)
                          }
                          className="border border-red-700 bg-red-600 px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase text-white hover:bg-red-700 disabled:opacity-55"
                        >
                          Confirm Decline
                        </button>
                      </div>
                    </div>
                  )}

                  {!isDeclining && (
                    <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5 border-t border-zinc-200 pt-3.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setDecliningId(offer.id);
                          setDeclineReason("");
                        }}
                        className="inline-flex items-center gap-1.5 border border-red-600 bg-white px-3.5 py-2 font-mono text-[11px] font-bold uppercase text-red-600 hover:bg-red-50 disabled:opacity-55"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Decline
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => respondToOffer(offer.id, "accept")}
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-55 disabled:shadow-none"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Accept Job Offer
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Affiliated Businesses */}
      <div className="border border-[#09090b] bg-white p-5">
        <div className="mb-4 flex items-center gap-2.5 border-b border-zinc-200 pb-3">
          <span className="flex h-7 w-7 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
            <Building2 className="h-3.5 w-3.5" />
          </span>
          <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
            Affiliated Businesses ({overview.affiliations.length})
          </h2>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          {overview.affiliations.map((aff) => (
            <div
              key={aff.profileId}
              className="border border-zinc-300 bg-[#f5f6f2] p-4 text-xs"
            >
              <p className="text-sm font-extrabold text-zinc-950">
                {aff.businessName}
              </p>
              <p className="mt-0.5 text-zinc-600">
                {aff.designation} · {aff.businessCity}
              </p>
              <p className="mt-2.5 border-t border-zinc-200 pt-2 font-mono text-[11px] font-bold text-[#364c00]">
                Payout:{" "}
                {aff.payoutType === "commission_percent"
                  ? `${aff.payoutValue}% per job`
                  : `₹${aff.payoutValue} (${aff.payoutType.replace(/_/g, " ")})`}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
