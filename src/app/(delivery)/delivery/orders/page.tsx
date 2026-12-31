"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  MapPin,
  Navigation,
  PackageCheck,
  Phone,
  RefreshCw,
  Store,
  Truck,
} from "lucide-react";

interface DeliveryOrderItem {
  id: string;
  orderNumber: string;
  fulfillmentStatus: string;
  deliveryStatus:
    | "assigned"
    | "accepted"
    | "picked_up"
    | "out_for_delivery"
    | "delivered";
  deliveryDistanceKm: number;
  deliveryPayoutAmount: number;
  paymentMethod: string;
  paymentStatus: string;
  grandTotal: number;
  items: Array<{ title: string; quantity: number; unit: string }>;
  customerNotes: string;
  pickup: {
    businessName: string;
    phone: string;
    address: string;
    coords: { lat: number; lng: number } | null;
  };
  dropoff: {
    customerName: string;
    phone: string;
    address: string;
    pincode: string;
    coords: { lat: number; lng: number } | null;
  };
  deliveredAt: string | null;
  createdAt: string;
}

function buildMapsUrl(
  address: string,
  coords: { lat: number; lng: number } | null
): string {
  const dest = coords ? `${coords.lat},${coords.lng}` : address;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    dest
  )}`;
}

function deliveryStatusBadge(status: DeliveryOrderItem["deliveryStatus"]): string {
  switch (status) {
    case "delivered":
      return "border-[#09090b] bg-[#b3fc00] text-[#09090b]";
    case "out_for_delivery":
    case "picked_up":
      return "border-[#09090b] bg-[#09090b] text-[#b3fc00]";
    default:
      return "border-[#09090b] bg-[#f7ffe6] text-[#121900]";
  }
}

export default function DeliveryOrdersPage() {
  const [scope, setScope] = useState<"active" | "completed">("active");
  const [orders, setOrders] = useState<DeliveryOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/v1/delivery/orders?scope=${scope}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not load deliveries.");
        return;
      }
      setOrders(json.data.orders || []);
    } catch {
      setError("Network error while loading deliveries.");
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  async function handleProgress(
    orderId: string,
    action:
      | "accept"
      | "mark_picked_up"
      | "mark_out_for_delivery"
      | "complete_delivery"
  ) {
    setBusyOrderId(orderId);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/delivery/orders/${orderId}/progress`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          otp: action === "complete_delivery" ? otpInputs[orderId] || "" : "",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update delivery status.");
        return;
      }
      setNotice(json.data.message);
      await loadOrders();
    } catch {
      setError("Network error while updating delivery.");
    } finally {
      setBusyOrderId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            ROUTE EXECUTION
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            My Deliveries
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Navigate to store pickup, deliver to the customer, and verify the
            4-digit Delivery OTP for instant wallet credit.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex border border-[#09090b] bg-white p-0.5">
            {(["active", "completed"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setScope(tab)}
                className={`px-4 py-2 font-mono text-xs font-extrabold uppercase tracking-wider transition-colors ${
                  scope === tab
                    ? "bg-[#b3fc00] text-[#09090b]"
                    : "text-zinc-600 hover:text-zinc-950"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={loadOrders}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-zinc-950 hover:bg-[#f7ffe6]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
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
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading delivery queue...
        </div>
      ) : orders.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-14 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
            <Truck className="h-6 w-6" />
          </div>
          <p className="mt-4 text-sm font-extrabold text-zinc-950">
            No {scope} deliveries right now
          </p>
          <p className="mt-1 text-xs text-zinc-600">
            {scope === "active"
              ? "Stay Online on your Dashboard to receive nearby product orders."
              : "Completed deliveries and payouts will appear here."}
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {orders.map((order) => {
            const busy = busyOrderId === order.id;

            return (
              <div
                key={order.id}
                className="border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b] sm:p-6"
              >
                {/* Top Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="border border-zinc-300 bg-[#f5f6f2] px-2.5 py-0.5 font-mono text-sm font-extrabold text-zinc-950">
                      {order.orderNumber}
                    </span>
                    <span
                      className={`border px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase ${deliveryStatusBadge(
                        order.deliveryStatus
                      )}`}
                    >
                      {order.deliveryStatus.replace(/_/g, " ")}
                    </span>
                    {order.deliveryDistanceKm > 0 && (
                      <span className="border border-zinc-300 bg-white px-2.5 py-0.5 font-mono text-[10px] font-bold text-zinc-800">
                        ~{order.deliveryDistanceKm} KM
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs">
                    <span className="border border-[#09090b] bg-[#b3fc00] px-3 py-1 font-extrabold text-[#09090b]">
                      PAYOUT: ₹{order.deliveryPayoutAmount}
                    </span>
                    <span
                      className={`border px-3 py-1 font-extrabold uppercase ${
                        order.paymentMethod === "cod"
                          ? "border-amber-600 bg-amber-50 text-amber-950"
                          : "border-[#09090b] bg-[#09090b] text-white"
                      }`}
                    >
                      {order.paymentMethod === "cod"
                        ? `COLLECT COD: ₹${order.grandTotal.toLocaleString("en-IN")}`
                        : "PREPAID ONLINE"}
                    </span>
                  </div>
                </div>

                {/* Pickup & Dropoff Cards */}
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <div className="border border-[#09090b] bg-[#f5f6f2] p-4 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-800">
                        <Store className="h-3.5 w-3.5 text-[#486500]" />
                        01. Store Pickup
                      </span>
                      <a
                        href={buildMapsUrl(
                          order.pickup.address,
                          order.pickup.coords
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#b3fc00]"
                      >
                        <Navigation className="h-3 w-3" />
                        Navigate
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <p className="mt-2.5 text-sm font-extrabold text-zinc-950">
                      {order.pickup.businessName}
                    </p>
                    <p className="mt-1 text-zinc-700">{order.pickup.address}</p>
                    {order.pickup.phone && (
                      <a
                        href={`tel:${order.pickup.phone}`}
                        className="mt-2.5 inline-flex items-center gap-1.5 font-mono text-[11px] font-extrabold text-[#364c00] hover:text-[#09090b]"
                      >
                        <Phone className="h-3 w-3" />
                        {order.pickup.phone}
                      </a>
                    )}
                  </div>

                  <div className="border border-[#09090b] bg-[#f7ffe6] p-4 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#121900]">
                        <MapPin className="h-3.5 w-3.5 text-[#486500]" />
                        02. Customer Drop-off
                      </span>
                      <a
                        href={buildMapsUrl(
                          order.dropoff.address,
                          order.dropoff.coords
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 border border-[#09090b] bg-[#b3fc00] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                      >
                        <Navigation className="h-3 w-3" />
                        Navigate
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <p className="mt-2.5 text-sm font-extrabold text-zinc-950">
                      {order.dropoff.customerName}
                    </p>
                    <p className="mt-1 text-zinc-800">
                      {order.dropoff.address}
                    </p>
                    {order.dropoff.phone && (
                      <a
                        href={`tel:${order.dropoff.phone}`}
                        className="mt-2.5 inline-flex items-center gap-1.5 font-mono text-[11px] font-extrabold text-[#364c00] hover:text-[#09090b]"
                      >
                        <Phone className="h-3 w-3" />
                        {order.dropoff.phone}
                      </a>
                    )}
                  </div>
                </div>

                {/* Items Summary */}
                <div className="mt-3.5 flex flex-wrap gap-2 text-xs text-zinc-800">
                  {order.items.map((item, idx) => (
                    <span
                      key={idx}
                      className="border border-zinc-300 bg-white px-2.5 py-1 font-mono text-[11px] font-bold"
                    >
                      {item.quantity}× {item.title}
                    </span>
                  ))}
                </div>

                {order.customerNotes && (
                  <p className="mt-3 border border-zinc-300 bg-[#f5f6f2] px-3 py-2 text-xs text-zinc-700">
                    <strong className="font-mono text-[10px] uppercase text-zinc-950">
                      Drop Notes:
                    </strong>{" "}
                    {order.customerNotes}
                  </p>
                )}

                {/* Action Bar */}
                {scope === "active" && (
                  <div className="mt-4 flex flex-wrap items-center justify-end gap-3 border-t border-zinc-200 pt-4">
                    {order.deliveryStatus === "assigned" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleProgress(order.id, "accept")}
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:opacity-55"
                      >
                        {busy && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        Accept Delivery
                      </button>
                    )}

                    {(order.deliveryStatus === "assigned" ||
                      order.deliveryStatus === "accepted") && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          handleProgress(order.id, "mark_picked_up")
                        }
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-4 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#b3fc00] hover:bg-zinc-900 disabled:opacity-55"
                      >
                        {busy && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        Mark Picked Up
                      </button>
                    )}

                    {order.deliveryStatus === "picked_up" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          handleProgress(order.id, "mark_out_for_delivery")
                        }
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#f7ffe6] px-4 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#b3fc00] disabled:opacity-55"
                      >
                        {busy && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        Start Out for Delivery
                      </button>
                    )}

                    {(order.deliveryStatus === "picked_up" ||
                      order.deliveryStatus === "out_for_delivery") && (
                      <div className="flex flex-wrap items-center gap-2 border-2 border-[#09090b] bg-[#09090b] p-2">
                        <span className="inline-flex items-center gap-1 pl-1.5 font-mono text-[10px] font-bold uppercase text-[#b3fc00]">
                          <KeyRound className="h-3.5 w-3.5" />
                          OTP
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={otpInputs[order.id] || ""}
                          onChange={(e) =>
                            setOtpInputs((prev) => ({
                              ...prev,
                              [order.id]: e.target.value
                                .replace(/\D/g, "")
                                .slice(0, 4),
                            }))
                          }
                          placeholder="0000"
                          className="w-24 border border-[#b3fc00] bg-zinc-950 px-2.5 py-2 text-center font-mono text-sm font-black tracking-[0.3em] text-[#b3fc00] placeholder:tracking-widest placeholder:text-zinc-600 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={
                            busy || (otpInputs[order.id] || "").length < 4
                          }
                          onClick={() =>
                            handleProgress(order.id, "complete_delivery")
                          }
                          className="inline-flex items-center gap-1.5 border border-[#b3fc00] bg-[#b3fc00] px-4 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-45"
                        >
                          {busy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <PackageCheck className="h-3.5 w-3.5" />
                          )}
                          Verify OTP &amp; Deliver
                        </button>
                      </div>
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
