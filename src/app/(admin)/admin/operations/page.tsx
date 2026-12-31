"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  Loader2,
  Package,
  Search,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface AdminBookingRow {
  id: string;
  bookingNumber: string;
  serviceTitle: string;
  pricingType: string;
  businessName: string;
  customerName: string;
  customerEmail: string;
  technicianName: string | null;
  scheduledDate: string;
  scheduledSlot: string;
  totalAmount: number;
  platformCommissionAmount: number;
  paymentStatus: string;
  status: string;
  cancelledBy: string | null;
  cancellationReason: string;
  createdAt: string;
}

interface AdminOrderRow {
  id: string;
  orderNumber: string;
  businessName: string;
  customerName: string;
  customerEmail: string;
  itemCount: number;
  grandTotal: number;
  platformCommissionAmount: number;
  paymentMethod: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  cancelledBy: string | null;
  cancellationReason: string;
  createdAt: string;
}

const BOOKING_STATUS_OPTIONS: DropdownOption[] = [
  { value: "all", label: "All Booking Statuses" },
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "offer_sent", label: "Offer Sent" },
  { value: "assigned", label: "Assigned" },
  { value: "en_route", label: "En Route" },
  { value: "in_progress", label: "In Progress" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

const ORDER_STATUS_OPTIONS: DropdownOption[] = [
  { value: "all", label: "All Order Statuses" },
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "packed", label: "Packed" },
  { value: "shipped", label: "Shipped" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
];

export default function AdminOperationsPage() {
  const [type, setType] = useState<"bookings" | "orders">("bookings");
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  const [bookings, setBookings] = useState<AdminBookingRow[]>([]);
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [interveneId, setInterveneId] = useState<string | null>(null);
  const [interveneReason, setInterveneReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ type });
      if (status !== "all") params.set("status", status);
      if (q.trim()) params.set("q", q.trim());

      const res = await fetch(
        `/api/v1/admin/operations?${params.toString()}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load operations.");
        return;
      }

      if (type === "bookings") {
        setBookings(json.data.bookings || []);
      } else {
        setOrders(json.data.orders || []);
      }
    } catch {
      setError("Network error while loading operations.");
    } finally {
      setLoading(false);
    }
  }, [type, status, q]);

  useEffect(() => {
    const timer = setTimeout(loadData, 250);
    return () => clearTimeout(timer);
  }, [loadData]);

  async function handleForceCancel(
    entityType: "booking" | "order",
    entityId: string
  ) {
    setBusyId(entityId);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/v1/admin/operations/intervene", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entityType,
          entityId,
          reason: interveneReason.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Intervention failed.");
        return;
      }
      setNotice(json.data.message);
      setInterveneId(null);
      setInterveneReason("");
      await loadData();
    } catch {
      setError("Network error during admin intervention.");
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
            LIVE OPERATIONS
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Operations &amp; Dispute Intervention
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Monitor live marketplace bookings and product orders, and intervene
            on stuck or disputed transactions.
          </p>
        </div>

        <div className="inline-flex border border-[#09090b] bg-white p-0.5">
          <button
            type="button"
            onClick={() => {
              setType("bookings");
              setStatus("all");
              setInterveneId(null);
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 font-mono text-xs font-extrabold uppercase tracking-wider transition-colors ${
              type === "bookings"
                ? "bg-[#b3fc00] text-[#09090b]"
                : "text-zinc-600 hover:text-zinc-950"
            }`}
          >
            <Briefcase className="h-3.5 w-3.5" />
            Service Bookings
          </button>
          <button
            type="button"
            onClick={() => {
              setType("orders");
              setStatus("all");
              setInterveneId(null);
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 font-mono text-xs font-extrabold uppercase tracking-wider transition-colors ${
              type === "orders"
                ? "bg-[#b3fc00] text-[#09090b]"
                : "text-zinc-600 hover:text-zinc-950"
            }`}
          >
            <Package className="h-3.5 w-3.5" />
            Product Orders
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid gap-3 border border-[#09090b] bg-white p-4 sm:grid-cols-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={
              type === "bookings"
                ? "Search BK-... number or service title..."
                : "Search ORD-... or GRP-... number..."
            }
            className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />
        </div>

        <AnimatedDropdown
          options={
            type === "bookings" ? BOOKING_STATUS_OPTIONS : ORDER_STATUS_OPTIONS
          }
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
          Loading marketplace operations...
        </div>
      ) : type === "bookings" ? (
        bookings.length === 0 ? (
          <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center text-xs font-bold text-zinc-600">
            No service bookings found for this filter.
          </div>
        ) : (
          <div className="space-y-4">
            {bookings.map((b) => {
              const canIntervene =
                b.status !== "completed" && b.status !== "cancelled";
              const isOpen = interveneId === b.id;
              const isBusy = busyId === b.id;

              return (
                <div
                  key={b.id}
                  className="border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[11px] font-extrabold text-zinc-950">
                          {b.bookingNumber}
                        </span>
                        <span
                          className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                            b.status === "completed"
                              ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                              : b.status === "cancelled"
                              ? "border-red-600 bg-red-50 text-red-700"
                              : "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
                          }`}
                        >
                          {b.status.replace(/_/g, " ")}
                        </span>
                        <span className="border border-zinc-300 bg-white px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-zinc-700">
                          {b.pricingType}
                        </span>
                      </div>
                      <h3 className="mt-2 text-base font-extrabold text-zinc-950">
                        {b.serviceTitle}
                      </h3>
                      <p className="mt-1 text-xs text-zinc-600">
                        Business:{" "}
                        <strong className="text-zinc-950">
                          {b.businessName}
                        </strong>{" "}
                        · Customer:{" "}
                        <strong className="text-zinc-950">
                          {b.customerName}
                        </strong>{" "}
                        ({b.customerEmail})
                      </p>
                      <p className="mt-1.5 flex flex-wrap items-center gap-3 font-mono text-[11px] text-zinc-600">
                        <span>
                          Slot: {b.scheduledDate} · {b.scheduledSlot}
                        </span>
                        {b.technicianName && (
                          <span className="inline-flex items-center gap-1 border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-bold text-[#121900]">
                            <Wrench className="h-3 w-3 text-[#486500]" />
                            Tech: {b.technicianName}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="border border-[#09090b] bg-[#09090b] px-4 py-2 text-right text-white">
                      <p className="font-mono text-base font-extrabold text-[#b3fc00]">
                        ₹{b.totalAmount.toLocaleString("en-IN")}
                      </p>
                      <p className="font-mono text-[10px] font-bold text-zinc-300">
                        Fee: ₹
                        {b.platformCommissionAmount.toLocaleString("en-IN")}
                      </p>
                    </div>
                  </div>

                  {b.cancellationReason && (
                    <p className="mt-3 border border-red-600 bg-red-50 px-3 py-2 text-xs text-red-700">
                      <strong>Cancellation ({b.cancelledBy}):</strong>{" "}
                      {b.cancellationReason}
                    </p>
                  )}

                  {isOpen ? (
                    <div className="mt-4 border-2 border-red-600 bg-red-50 p-4">
                      <label className="mb-1.5 block font-mono text-[10px] font-extrabold uppercase tracking-wider text-red-900">
                        Dispute / force-cancellation reason (notifies both
                        customer and business; frees technician if in progress)
                      </label>
                      <input
                        type="text"
                        value={interveneReason}
                        onChange={(e) => setInterveneReason(e.target.value)}
                        placeholder="e.g., Customer reported technician no-show after 24h"
                        className="w-full border border-red-400 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                      <div className="mt-3 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setInterveneId(null);
                            setInterveneReason("");
                          }}
                          className="border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || interveneReason.trim().length < 5}
                          onClick={() => handleForceCancel("booking", b.id)}
                          className="border border-red-700 bg-red-600 px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase text-white hover:bg-red-700 disabled:opacity-55"
                        >
                          Confirm Force-Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    canIntervene && (
                      <div className="mt-4 flex justify-end border-t border-zinc-200 pt-3.5">
                        <button
                          type="button"
                          onClick={() => {
                            setInterveneId(b.id);
                            setInterveneReason("");
                          }}
                          className="inline-flex items-center gap-1.5 border border-red-600 bg-white px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase text-red-600 hover:bg-red-50"
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Force-Cancel Booking
                        </button>
                      </div>
                    )
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : orders.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center text-xs font-bold text-zinc-600">
          No product orders found for this filter.
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((o) => {
            const canIntervene =
              o.fulfillmentStatus !== "delivered" &&
              o.fulfillmentStatus !== "cancelled";
            const isOpen = interveneId === o.id;
            const isBusy = busyId === o.id;

            return (
              <div
                key={o.id}
                className="border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[11px] font-extrabold text-zinc-950">
                        {o.orderNumber}
                      </span>
                      <span
                        className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                          o.fulfillmentStatus === "delivered"
                            ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                            : o.fulfillmentStatus === "cancelled"
                            ? "border-red-600 bg-red-50 text-red-700"
                            : "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
                        }`}
                      >
                        {o.fulfillmentStatus}
                      </span>
                      <span className="border border-zinc-300 bg-white px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-zinc-700">
                        {o.paymentMethod} · {o.paymentStatus}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-zinc-600">
                      Seller:{" "}
                      <strong className="text-zinc-950">
                        {o.businessName}
                      </strong>{" "}
                      · Buyer:{" "}
                      <strong className="text-zinc-950">
                        {o.customerName}
                      </strong>{" "}
                      ({o.customerEmail}) ·{" "}
                      <span className="font-mono font-bold text-zinc-900">
                        {o.itemCount} item{o.itemCount === 1 ? "" : "s"}
                      </span>
                    </p>
                    <p className="mt-1 font-mono text-[10px] text-zinc-500">
                      Ordered {new Date(o.createdAt).toLocaleString("en-IN")}
                    </p>
                  </div>

                  <div className="border border-[#09090b] bg-[#09090b] px-4 py-2 text-right text-white">
                    <p className="font-mono text-base font-extrabold text-[#b3fc00]">
                      ₹{o.grandTotal.toLocaleString("en-IN")}
                    </p>
                    <p className="font-mono text-[10px] font-bold text-zinc-300">
                      Fee: ₹{o.platformCommissionAmount.toLocaleString("en-IN")}
                    </p>
                  </div>
                </div>

                {o.cancellationReason && (
                  <p className="mt-3 border border-red-600 bg-red-50 px-3 py-2 text-xs text-red-700">
                    <strong>Cancellation ({o.cancelledBy}):</strong>{" "}
                    {o.cancellationReason}
                  </p>
                )}

                {isOpen ? (
                  <div className="mt-4 border-2 border-red-600 bg-red-50 p-4">
                    <label className="mb-1.5 block font-mono text-[10px] font-extrabold uppercase tracking-wider text-red-900">
                      Dispute cancellation reason (restocks seller inventory and
                      voids unpaid invoice)
                    </label>
                    <input
                      type="text"
                      value={interveneReason}
                      onChange={(e) => setInterveneReason(e.target.value)}
                      placeholder="e.g., Seller failed to dispatch within SLA window"
                      className="w-full border border-red-400 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                    <div className="mt-3 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setInterveneId(null);
                          setInterveneReason("");
                        }}
                        className="border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || interveneReason.trim().length < 5}
                        onClick={() => handleForceCancel("order", o.id)}
                        className="border border-red-700 bg-red-600 px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase text-white hover:bg-red-700 disabled:opacity-55"
                      >
                        Confirm Force-Cancel &amp; Restock
                      </button>
                    </div>
                  </div>
                ) : (
                  canIntervene && (
                    <div className="mt-4 flex justify-end border-t border-zinc-200 pt-3.5">
                      <button
                        type="button"
                        onClick={() => {
                          setInterveneId(o.id);
                          setInterveneReason("");
                        }}
                        className="inline-flex items-center gap-1.5 border border-red-600 bg-white px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase text-red-600 hover:bg-red-50"
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Force-Cancel Order
                      </button>
                    </div>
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
