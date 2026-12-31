"use client";

import { useState } from "react";
import {
  Bike,
  CheckCircle2,
  Loader2,
  Navigation,
  Phone,
  Radar,
  Zap,
} from "lucide-react";

export interface OrderDeliveryInfo {
  id: string;
  orderNumber: string;
  fulfillmentStatus: string;
  deliveryStatus?: string;
  deliveryDistanceKm?: number;
  deliveryPayoutAmount?: number;
  deliveryPartner?: {
    profileId: string;
    name: string;
    phone: string;
    vehicleType?: string;
    vehicleNumber?: string;
  } | null;
}

interface OrderDeliveryStripProps {
  businessId: string;
  order: OrderDeliveryInfo;
  onOpenSmartDispatch: (orderId: string) => void;
  onDispatched: (message: string) => void;
  onError: (message: string) => void;
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case "delivered":
      return "border-[#09090b] bg-[#b3fc00] text-[#09090b]";
    case "out_for_delivery":
    case "picked_up":
      return "border-[#09090b] bg-[#09090b] text-[#b3fc00]";
    case "assigned":
    case "accepted":
      return "border-[#09090b] bg-[#f7ffe6] text-[#121900]";
    default:
      return "border-amber-600 bg-amber-50 text-amber-900";
  }
}

export function OrderDeliveryStrip({
  businessId,
  order,
  onOpenSmartDispatch,
  onDispatched,
  onError,
}: OrderDeliveryStripProps) {
  const [autoBusy, setAutoBusy] = useState(false);

  if (order.fulfillmentStatus === "cancelled") {
    return null;
  }

  const deliveryStatus = order.deliveryStatus || "unassigned";
  const isDelivered =
    order.fulfillmentStatus === "delivered" || deliveryStatus === "delivered";
  const isInTransit =
    deliveryStatus === "picked_up" || deliveryStatus === "out_for_delivery";
  const canAssignOrReassign = !isDelivered && !isInTransit;

  async function handleQuickAutoAssign() {
    setAutoBusy(true);
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/orders/${order.id}/dispatch`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "auto" }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(
          json.message ||
            "No online rider matched automatically. Click 'Pick Rider' to assign manually."
        );
        return;
      }
      onDispatched(json.data.message);
    } catch {
      onError("Network error while running smart auto-dispatch.");
    } finally {
      setAutoBusy(false);
    }
  }

  return (
    <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border border-[#09090b] bg-[#f5f6f2] px-4 py-3">
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-zinc-950">
            <Bike className="h-3.5 w-3.5 text-[#486500]" />
            Hyperlocal Delivery
          </span>
          <span
            className={`border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${statusBadgeClass(
              deliveryStatus
            )}`}
          >
            {deliveryStatus.replace(/_/g, " ")}
          </span>
          {order.deliveryDistanceKm && order.deliveryDistanceKm > 0 ? (
            <span className="inline-flex items-center gap-1 border border-zinc-300 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-700">
              <Navigation className="h-3 w-3 text-[#486500]" />~
              {order.deliveryDistanceKm} km
            </span>
          ) : null}
          {order.deliveryPayoutAmount && order.deliveryPayoutAmount > 0 ? (
            <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#121900]">
              Rider Payout: ₹{order.deliveryPayoutAmount}
            </span>
          ) : null}
        </div>

        {order.deliveryPartner ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-700">
            <span className="font-extrabold text-zinc-950">
              {order.deliveryPartner.name}
            </span>
            {order.deliveryPartner.phone && (
              <a
                href={`tel:${order.deliveryPartner.phone}`}
                className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[#364c00] hover:text-[#09090b]"
              >
                <Phone className="h-3 w-3" />
                {order.deliveryPartner.phone}
              </a>
            )}
            {order.deliveryPartner.vehicleNumber && (
              <span className="border border-zinc-300 bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-zinc-800">
                {order.deliveryPartner.vehicleNumber}
              </span>
            )}
          </div>
        ) : (
          <p className="text-[11px] text-zinc-600">
            No fleet partner assigned yet. Use smart location dispatch to assign
            the nearest rider.
          </p>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {canAssignOrReassign && !order.deliveryPartner && (
          <button
            type="button"
            disabled={autoBusy}
            onClick={handleQuickAutoAssign}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-55 disabled:shadow-none"
          >
            {autoBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Zap className="h-3.5 w-3.5" />
            )}
            Auto-Assign Nearest
          </button>
        )}

        {canAssignOrReassign && (
          <button
            type="button"
            disabled={autoBusy}
            onClick={() => onOpenSmartDispatch(order.id)}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2 font-mono text-[11px] font-bold uppercase text-zinc-950 transition-colors hover:bg-[#f7ffe6] disabled:opacity-55"
          >
            <Radar className="h-3.5 w-3.5 text-[#486500]" />
            {order.deliveryPartner ? "Reassign Rider" : "Pick Rider"}
          </button>
        )}

        {isInTransit && (
          <span className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#b3fc00]">
            In Transit · OTP Pending
          </span>
        )}

        {isDelivered && (
          <span className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b]">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Completed
          </span>
        )}
      </div>
    </div>
  );
}
