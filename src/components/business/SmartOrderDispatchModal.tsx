"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Bike,
  CheckCircle2,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  Radar,
  Route,
  Sparkles,
  Star,
  UserMinus,
  X,
  Zap,
} from "lucide-react";

interface RankedCandidate {
  profileId: string;
  userId: string;
  name: string;
  phone: string;
  email: string;
  vehicleType: string;
  vehicleNumber: string;
  availabilityStatus: "online" | "busy" | "offline";
  activeOrderCount: number;
  maxConcurrentOrders: number;
  ratingAvg: number;
  distanceToPickupKm: number | null;
  distanceToDropoffKm: number | null;
  totalTripKm: number | null;
  estimatedRouteKm: number;
  estimatedPayout: number;
  pincodeMatch: "exact" | "prefix" | "none";
  withinRadius: boolean;
  dropoffWithinRadius: boolean;
  gpsFresh: boolean;
  score: number;
  matchReasons: string[];
}

interface DispatchOrderSummary {
  id: string;
  orderNumber: string;
  fulfillmentStatus: string;
  deliveryStatus: string;
  shippingAddress: {
    line1: string;
    city: string;
    state: string;
    pincode: string;
  };
  grandTotal: number;
  paymentMethod: string;
  hasPickupCoords: boolean;
  hasDropoffCoords: boolean;
  estimatedRouteKm: number;
  currentPartner: {
    profileId: string;
    userId: string;
    name: string;
    phone: string;
    deliveryPayoutAmount: number;
    deliveryDistanceKm: number;
  } | null;
}

interface SmartOrderDispatchModalProps {
  open: boolean;
  businessId: string;
  orderId: string | null;
  onClose: () => void;
  onDispatched: (message: string) => void;
}

function statusBadgeClass(status: string): string {
  if (status === "online") {
    return "border-[#09090b] bg-[#b3fc00] text-[#09090b]";
  }
  if (status === "busy") {
    return "border-amber-600 bg-amber-50 text-amber-900";
  }
  return "border-zinc-400 bg-zinc-200 text-zinc-700";
}

export function SmartOrderDispatchModal({
  open,
  businessId,
  orderId,
  onClose,
  onDispatched,
}: SmartOrderDispatchModalProps) {
  const [loading, setLoading] = useState(false);
  const [includeOffline, setIncludeOffline] = useState(false);
  const [orderInfo, setOrderInfo] = useState<DispatchOrderSummary | null>(null);
  const [recommended, setRecommended] = useState<RankedCandidate | null>(null);
  const [candidates, setCandidates] = useState<RankedCandidate[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState("");

  const fetchCandidates = useCallback(async () => {
    if (!open || !orderId) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/orders/${orderId}/dispatch?includeOffline=${
          includeOffline ? "1" : "0"
        }`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not load delivery partners.");
        return;
      }
      setOrderInfo(json.data.order);
      setRecommended(json.data.recommended);
      setCandidates(json.data.candidates || []);
    } catch {
      setError("Network error while ranking delivery partners.");
    } finally {
      setLoading(false);
    }
  }, [open, orderId, businessId, includeOffline]);

  useEffect(() => {
    fetchCandidates();
  }, [fetchCandidates]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  async function handleAutoAssign() {
    if (!orderId) return;
    setBusyKey("auto");
    setError("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/orders/${orderId}/dispatch`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "auto" }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Auto-assignment failed.");
        return;
      }
      onDispatched(json.data.message);
      onClose();
    } catch {
      setError("Network error during auto-dispatch.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleManualAssign(partnerProfileId: string) {
    if (!orderId) return;
    setBusyKey(partnerProfileId);
    setError("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/orders/${orderId}/dispatch`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "manual", partnerProfileId }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not assign delivery partner.");
        return;
      }
      onDispatched(json.data.message);
      onClose();
    } catch {
      setError("Network error while assigning delivery partner.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleUnassign() {
    if (!orderId) return;
    setBusyKey("unassign");
    setError("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/orders/${orderId}/dispatch`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not unassign partner.");
        return;
      }
      onDispatched(json.data.message);
      onClose();
    } catch {
      setError("Network error while unassigning partner.");
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <AnimatePresence>
      {open && orderId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-zinc-950/75"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 10 }}
            transition={{ duration: 0.16 }}
            className="relative z-10 flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#b3fc00]"
          >
            {/* Obsidian Modal Header */}
            <div className="flex items-start justify-between gap-4 border-b-2 border-[#b3fc00] bg-[#09090b] px-6 py-4 text-white">
              <div>
                <span className="inline-flex items-center gap-1.5 bg-[#b3fc00] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#09090b]">
                  <Radar className="h-3.5 w-3.5" />
                  Location-Ranked Smart Dispatch
                </span>
                <h2 className="mt-2 text-lg font-extrabold tracking-tight text-white">
                  {orderInfo
                    ? `Assign Delivery · ${orderInfo.orderNumber}`
                    : "Assign Delivery Partner"}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close dispatch modal"
                className="border border-zinc-700 bg-zinc-900 p-2 text-zinc-300 transition-colors hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {error && (
                <div className="flex items-start gap-2.5 border border-red-600 bg-red-50 p-3 text-xs font-semibold text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {loading ? (
                <div className="flex items-center justify-center py-16 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
                  Calculating store &amp; customer GPS distances...
                </div>
              ) : (
                <>
                  {/* Route Overview */}
                  {orderInfo && (
                    <div className="border border-[#09090b] bg-[#f5f6f2] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-zinc-900">
                          <MapPin className="h-4 w-4 shrink-0 text-[#486500]" />
                          <span>
                            {orderInfo.shippingAddress.line1},{" "}
                            {orderInfo.shippingAddress.city} —{" "}
                            <strong className="font-mono text-zinc-950">
                              {orderInfo.shippingAddress.pincode}
                            </strong>
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-zinc-950">
                          <Navigation className="h-3 w-3 text-[#486500]" />
                          Store → Door ~{orderInfo.estimatedRouteKm} km
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-3 font-mono text-[11px] text-zinc-600">
                        <span>
                          Total:{" "}
                          <strong className="text-zinc-950">
                            ₹{orderInfo.grandTotal.toLocaleString("en-IN")}
                          </strong>{" "}
                          ({orderInfo.paymentMethod.toUpperCase()})
                        </span>
                        <span>/</span>
                        <span>
                          Store GPS:{" "}
                          <strong
                            className={
                              orderInfo.hasPickupCoords
                                ? "text-[#364c00]"
                                : "text-amber-700"
                            }
                          >
                            {orderInfo.hasPickupCoords
                              ? "LOCKED"
                              : "PINCODE ONLY"}
                          </strong>
                        </span>
                        <span>/</span>
                        <span>
                          Drop GPS:{" "}
                          <strong
                            className={
                              orderInfo.hasDropoffCoords
                                ? "text-[#364c00]"
                                : "text-amber-700"
                            }
                          >
                            {orderInfo.hasDropoffCoords
                              ? "EXACT PIN"
                              : "PINCODE ONLY"}
                          </strong>
                        </span>
                      </div>

                      {orderInfo.currentPartner && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border border-[#09090b] bg-[#f7ffe6] px-3.5 py-2.5">
                          <div className="text-xs text-[#121900]">
                            Currently assigned to{" "}
                            <strong>{orderInfo.currentPartner.name}</strong> (
                            <span className="font-mono">
                              {orderInfo.currentPartner.phone}
                            </span>
                            ) · Status:{" "}
                            <span className="font-mono font-extrabold uppercase">
                              {orderInfo.deliveryStatus.replace(/_/g, " ")}
                            </span>
                          </div>
                          {(orderInfo.deliveryStatus === "assigned" ||
                            orderInfo.deliveryStatus === "accepted") && (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={handleUnassign}
                              className="inline-flex items-center gap-1 border border-red-600 bg-white px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-red-600 hover:bg-red-50 disabled:opacity-55"
                            >
                              {busyKey === "unassign" ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <UserMinus className="h-3 w-3" />
                              )}
                              Unassign
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 1-Click Auto-Assign Obsidian Banner */}
                  {recommended && (
                    <div className="border-2 border-[#09090b] bg-[#09090b] p-4 text-white">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#b3fc00]">
                            <Sparkles className="h-3.5 w-3.5" />
                            Top Recommended Rider · Score {recommended.score}
                          </span>
                          <p className="mt-1 text-sm font-extrabold text-white">
                            {recommended.name}{" "}
                            <span className="font-mono text-xs font-normal text-zinc-400">
                              ({recommended.vehicleType.replace(/_/g, " ")}
                              {recommended.vehicleNumber
                                ? ` · ${recommended.vehicleNumber}`
                                : ""}
                              )
                            </span>
                          </p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {recommended.matchReasons.map((reason) => (
                              <span
                                key={reason}
                                className="border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-200"
                              >
                                {reason}
                              </span>
                            ))}
                            {recommended.totalTripKm !== null && (
                              <span className="inline-flex items-center gap-1 border border-zinc-700 bg-zinc-950 px-2 py-0.5 font-mono text-[10px] font-bold text-[#b3fc00]">
                                <Route className="h-2.5 w-2.5" />
                                Trip ~{recommended.totalTripKm} km
                              </span>
                            )}
                            <span className="bg-[#b3fc00] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#09090b]">
                              Payout ₹{recommended.estimatedPayout}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={handleAutoAssign}
                          className="inline-flex shrink-0 items-center gap-1.5 border border-[#b3fc00] bg-[#b3fc00] px-4 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-colors hover:bg-[#a1e300] disabled:opacity-55"
                        >
                          {busyKey === "auto" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Zap className="h-3.5 w-3.5" />
                          )}
                          Auto-Assign Best
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Controls */}
                  <div className="flex items-center justify-between gap-3 border-b border-zinc-200 pb-2.5">
                    <p className="font-mono text-[11px] font-extrabold uppercase tracking-wider text-zinc-700">
                      Ranked Fleet ({candidates.length})
                    </p>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-zinc-700">
                      <input
                        type="checkbox"
                        checked={includeOffline}
                        onChange={(e) => setIncludeOffline(e.target.checked)}
                        className="h-3.5 w-3.5 border-[#09090b] accent-[#09090b]"
                      />
                      Show offline &amp; busy riders
                    </label>
                  </div>

                  {/* Candidates List */}
                  {candidates.length === 0 ? (
                    <div className="border-2 border-dashed border-[#09090b] bg-[#f5f6f2] p-10 text-center">
                      <Bike className="mx-auto h-7 w-7 text-zinc-500" />
                      <p className="mt-2.5 text-sm font-extrabold text-zinc-900">
                        {includeOffline
                          ? "No approved delivery partners yet"
                          : "No online riders available right now"}
                      </p>
                      <p className="mt-1 text-xs text-zinc-600">
                        {includeOffline
                          ? "Approve a delivery partner application in your Delivery Fleet console first."
                          : "Toggle 'Show offline & busy riders' above to view and assign manually."}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {candidates.map((c, idx) => {
                        const isAssignedHere =
                          orderInfo?.currentPartner?.profileId === c.profileId;
                        const atCapacity =
                          c.activeOrderCount >= c.maxConcurrentOrders &&
                          !isAssignedHere;

                        return (
                          <div
                            key={c.profileId}
                            className={`border p-4 transition-colors ${
                              isAssignedHere
                                ? "border-2 border-[#09090b] bg-[#f7ffe6]"
                                : "border-[#09090b] bg-white hover:bg-[#f5f6f2]"
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="flex h-5 w-6 items-center justify-center bg-[#09090b] font-mono text-[10px] font-extrabold text-[#b3fc00]">
                                    #{idx + 1}
                                  </span>
                                  <span className="text-sm font-extrabold text-zinc-950">
                                    {c.name}
                                  </span>
                                  <span
                                    className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${statusBadgeClass(
                                      c.availabilityStatus
                                    )}`}
                                  >
                                    {c.availabilityStatus}
                                  </span>
                                  {c.pincodeMatch === "exact" && (
                                    <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-[#121900]">
                                      Exact Pin
                                    </span>
                                  )}
                                  {c.gpsFresh && (
                                    <span className="inline-flex items-center gap-1 border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#b3fc00]">
                                      <span className="h-1.5 w-1.5 bg-[#b3fc00]" />
                                      Live GPS
                                    </span>
                                  )}
                                  {c.dropoffWithinRadius === false && (
                                    <span className="border border-amber-600 bg-amber-50 px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-amber-900">
                                      Far Drop-off
                                    </span>
                                  )}
                                </div>

                                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-zinc-600">
                                  <span className="inline-flex items-center gap-1">
                                    <Phone className="h-3 w-3 text-[#486500]" />
                                    {c.phone}
                                  </span>
                                  <span>
                                    Load:{" "}
                                    <strong className="text-zinc-950">
                                      {c.activeOrderCount}/
                                      {c.maxConcurrentOrders}
                                    </strong>
                                  </span>
                                  {c.distanceToPickupKm !== null && (
                                    <span>
                                      Store:{" "}
                                      <strong className="text-zinc-950">
                                        {c.distanceToPickupKm} km
                                      </strong>
                                    </span>
                                  )}
                                  {c.distanceToDropoffKm !== null && (
                                    <span>
                                      Drop:{" "}
                                      <strong className="text-zinc-950">
                                        {c.distanceToDropoffKm} km
                                      </strong>
                                    </span>
                                  )}
                                  {c.totalTripKm !== null && (
                                    <span>
                                      Trip:{" "}
                                      <strong className="text-[#364c00]">
                                        ~{c.totalTripKm} km
                                      </strong>
                                    </span>
                                  )}
                                  {c.ratingAvg > 0 && (
                                    <span className="inline-flex items-center gap-0.5 font-extrabold text-amber-700">
                                      <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                                      {c.ratingAvg.toFixed(1)}
                                    </span>
                                  )}
                                  <span>
                                    Payout:{" "}
                                    <strong className="text-[#364c00]">
                                      ₹{c.estimatedPayout}
                                    </strong>
                                  </span>
                                  <span className="text-[10px] font-bold text-zinc-500">
                                    SCORE {c.score}
                                  </span>
                                </div>
                              </div>

                              <button
                                type="button"
                                disabled={
                                  busyKey !== null ||
                                  isAssignedHere ||
                                  atCapacity
                                }
                                onClick={() => handleManualAssign(c.profileId)}
                                className={`inline-flex shrink-0 items-center gap-1.5 border border-[#09090b] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase transition-colors disabled:opacity-50 ${
                                  isAssignedHere
                                    ? "bg-[#b3fc00] text-[#09090b]"
                                    : "bg-white text-zinc-950 hover:bg-[#b3fc00]"
                                }`}
                              >
                                {busyKey === c.profileId ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : isAssignedHere ? (
                                  <>
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Assigned
                                  </>
                                ) : atCapacity ? (
                                  "At Capacity"
                                ) : (
                                  "Assign Rider"
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
