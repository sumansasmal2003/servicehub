"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  MapPin,
  Navigation,
  Package,
  Power,
  Radar,
  Truck,
  Wallet,
} from "lucide-react";

interface OverviewData {
  summary: {
    isOnline: boolean;
    activeOrdersCount: number;
    todayCompletedCount: number;
    totalDeliveries: number;
    totalWalletBalance: number;
    lastGpsUpdate: string | null;
  };
  profiles: Array<{
    profileId: string;
    businessName: string;
    businessCity: string;
    availabilityStatus: string;
    activeOrderCount: number;
    maxConcurrentOrders: number;
    servicePincodes: string[];
    maxRadiusKm: number;
    payoutType: string;
    basePayoutAmount: number;
    perKmRate: number;
    walletBalance: number;
    totalDeliveriesCompleted: number;
  }>;
}

export default function DeliveryDashboardPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [syncingGps, setSyncingGps] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/delivery/status", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not load delivery dashboard.");
        return;
      }
      setData(json.data);
    } catch {
      setError("Network error while loading dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const syncGpsPosition = useCallback(
    async (silent = false) => {
      if (typeof window === "undefined" || !navigator.geolocation) return;
      if (!silent) setSyncingGps(true);

      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            await fetch("/api/v1/delivery/status", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
              }),
            });
            if (!silent) {
              setNotice("Live GPS location synced for smart dispatch.");
            }
            await loadOverview();
          } finally {
            if (!silent) setSyncingGps(false);
          }
        },
        () => {
          if (!silent) {
            setSyncingGps(false);
            setError("Unable to read browser GPS. Check location permissions.");
          }
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
      );
    },
    [loadOverview]
  );

  // Auto-sync GPS every 60 seconds while online
  useEffect(() => {
    if (!data?.summary.isOnline) return;
    const interval = setInterval(() => {
      syncGpsPosition(true);
    }, 60000);
    return () => clearInterval(interval);
  }, [data?.summary.isOnline, syncGpsPosition]);

  async function handleToggleDuty() {
    if (!data) return;
    setToggling(true);
    setError("");
    setNotice("");
    const nextStatus = data.summary.isOnline ? "offline" : "online";

    try {
      const res = await fetch("/api/v1/delivery/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ availabilityStatus: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update duty status.");
        return;
      }
      setNotice(
        nextStatus === "online"
          ? "You are now ONLINE and visible for nearby order dispatch."
          : "You are now OFFLINE."
      );
      await loadOverview();
      if (nextStatus === "online") {
        syncGpsPosition(true);
      }
    } catch {
      setError("Network error while updating status.");
    } finally {
      setToggling(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
        Loading delivery workspace...
      </div>
    );
  }

  const isOnline = Boolean(data?.summary.isOnline);

  return (
    <div className="space-y-6">
      {/* Architectural Duty Command Banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-4 border-2 border-[#09090b] p-6 ${
          isOnline
            ? "bg-[#09090b] text-white shadow-[6px_6px_0px_#b3fc00]"
            : "bg-white text-zinc-950 shadow-[6px_6px_0px_#09090b]"
        }`}
      >
        <div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 border px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] ${
                isOnline
                  ? "border-[#b3fc00] bg-[#b3fc00] text-[#09090b]"
                  : "border-[#09090b] bg-[#f5f6f2] text-zinc-800"
              }`}
            >
              <span
                className={`h-2 w-2 ${
                  isOnline
                    ? "animate-pulse bg-[#09090b]"
                    : "bg-zinc-400"
                }`}
              />
              {isOnline ? "ON DUTY · RECEIVING ORDERS" : "OFF DUTY"}
            </span>
          </div>
          <h1
            className={`mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl ${
              isOnline ? "text-white" : "text-zinc-950"
            }`}
          >
            {isOnline
              ? "Ready for hyperlocal deliveries"
              : "Go Online to start receiving nearby drops"}
          </h1>
          <p
            className={`mt-1.5 font-mono text-[11px] ${
              isOnline ? "text-zinc-400" : "text-zinc-600"
            }`}
          >
            {data?.summary.lastGpsUpdate
              ? `LAST GPS HEARTBEAT: ${new Date(
                  data.summary.lastGpsUpdate
                ).toLocaleTimeString("en-IN")}`
              : "SYNC YOUR GPS SO STORES CAN MATCH YOU TO THE CLOSEST ORDERS"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={syncingGps}
            onClick={() => syncGpsPosition(false)}
            className={`inline-flex items-center gap-1.5 border px-4 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider transition-colors disabled:opacity-55 ${
              isOnline
                ? "border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-[#b3fc00] hover:text-[#b3fc00]"
                : "border-[#09090b] bg-white text-zinc-950 hover:bg-[#f7ffe6]"
            }`}
          >
            {syncingGps ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Navigation className="h-3.5 w-3.5" />
            )}
            Sync GPS
          </button>

          <button
            type="button"
            disabled={toggling}
            onClick={handleToggleDuty}
            className={`inline-flex items-center gap-2 border-2 px-5 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider transition-all disabled:opacity-55 ${
              isOnline
                ? "border-red-500 bg-red-600 text-white hover:bg-red-700"
                : "border-[#09090b] bg-[#b3fc00] text-[#09090b] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
            }`}
          >
            {toggling ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Power className="h-4 w-4" />
            )}
            {isOnline ? "Go Offline" : "Go Online"}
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

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Active Deliveries
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
              <Truck className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {data?.summary.activeOrdersCount ?? 0}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Delivered Today
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f7ffe6] text-[#364c00]">
              <Package className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {data?.summary.todayCompletedCount ?? 0}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Lifetime Deliveries
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
              <Radar className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {data?.summary.totalDeliveries ?? 0}
          </p>
        </div>

        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Available Wallet
            </p>
            <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-[#b3fc00]">
            ₹{(data?.summary.totalWalletBalance ?? 0).toLocaleString("en-IN")}
          </p>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid gap-4 md:grid-cols-2">
        <Link
          href="/delivery/orders"
          className="group flex items-center justify-between border border-[#09090b] bg-white p-5 transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#f7ffe6] hover:shadow-[4px_4px_0px_#09090b]"
        >
          <div>
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#486500]">
              DISPATCH QUEUE
            </span>
            <p className="mt-1 text-base font-extrabold text-zinc-950">
              Open Active Deliveries
            </p>
            <p className="mt-1 text-xs text-zinc-600">
              View store pickup addresses, launch Maps navigation, and verify
              customer Delivery OTPs.
            </p>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b] transition-colors group-hover:bg-[#b3fc00]">
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>

        <Link
          href="/delivery/earnings"
          className="group flex items-center justify-between border border-[#09090b] bg-white p-5 transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#f7ffe6] hover:shadow-[4px_4px_0px_#09090b]"
        >
          <div>
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#486500]">
              WALLET SETTLEMENT
            </span>
            <p className="mt-1 text-base font-extrabold text-zinc-950">
              Withdraw Earnings
            </p>
            <p className="mt-1 text-xs text-zinc-600">
              Transfer your delivery wallet balance directly to your verified
              bank account or UPI.
            </p>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b] transition-colors group-hover:bg-[#b3fc00]">
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>
      </div>

      {/* Approved Store Affiliations */}
      <div className="border border-[#09090b] bg-white p-6">
        <div className="mb-4 flex items-center justify-between border-b border-zinc-200 pb-3">
          <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
            Approved Business Fleets ({(data?.profiles ?? []).length})
          </h2>
        </div>

        {(data?.profiles ?? []).length === 0 ? (
          <p className="text-xs text-zinc-500">
            No approved store fleet affiliations found yet.
          </p>
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2">
            {(data?.profiles ?? []).map((p) => (
              <div
                key={p.profileId}
                className="border border-zinc-300 bg-[#f5f6f2] p-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-extrabold text-zinc-950">
                    {p.businessName}
                  </p>
                  <span className="border border-[#09090b] bg-[#b3fc00] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#09090b]">
                    {p.payoutType === "base_plus_km"
                      ? `₹${p.basePayoutAmount} + ₹${p.perKmRate}/km`
                      : `₹${p.basePayoutAmount} / drop`}
                  </span>
                </div>
                <p className="mt-2 flex items-start gap-1.5 text-zinc-700">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#486500]" />
                  <span>
                    Zones:{" "}
                    <span className="font-mono font-semibold text-zinc-900">
                      {p.servicePincodes.join(", ")}
                    </span>{" "}
                    ({p.maxRadiusKm} km)
                  </span>
                </p>
                <div className="mt-3 flex items-center justify-between border-t border-zinc-300 pt-2.5 font-mono text-[11px] text-zinc-700">
                  <span>
                    LOAD:{" "}
                    <strong className="text-zinc-950">
                      {p.activeOrderCount}/{p.maxConcurrentOrders}
                    </strong>
                  </span>
                  <span className="font-extrabold text-[#364c00]">
                    WALLET: ₹{p.walletBalance.toLocaleString("en-IN")}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
