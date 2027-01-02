"use client";

import { Clock, ShieldAlert, ShieldCheck, ShieldOff } from "lucide-react";
import {
  formatWarrantyExpiryDate,
  type WarrantyStatus,
} from "@/lib/warranty-utils";

interface WarrantyBadgeProps {
  warranty: WarrantyStatus;
  compact?: boolean;
  existingClaim?: {
    claimNumber: string;
    status: string;
    revisitBookingNumber?: string;
  } | null;
  onClaimClick?: () => void;
  claimLabel?: string;
}

export function WarrantyBadge({
  warranty,
  compact = false,
  existingClaim,
  onClaimClick,
  claimLabel = "Claim Warranty",
}: WarrantyBadgeProps) {
  if (!warranty.hasWarranty) return null;

  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {warranty.isActive ? (
          <span
            title={`Valid until ${formatWarrantyExpiryDate(warranty.expiresAt)}`}
            className={`inline-flex items-center gap-1 border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
              warranty.isExpiringSoon
                ? "border-amber-600 bg-amber-50 text-amber-900"
                : "border-[#09090b] bg-[#f7ffe6] text-[#121900]"
            }`}
          >
            {warranty.isExpiringSoon ? (
              <ShieldAlert className="h-3 w-3 text-amber-700" />
            ) : (
              <ShieldCheck className="h-3 w-3 text-[#486500]" />
            )}
            {warranty.remainingDays}d Warranty Left
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 border border-zinc-300 bg-zinc-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-zinc-500">
            <ShieldOff className="h-3 w-3" />
            Warranty Expired
          </span>
        )}

        {existingClaim ? (
          <span className="inline-flex items-center gap-1 border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-[#b3fc00]">
            {existingClaim.claimNumber} ·{" "}
            {existingClaim.status.replace(/_/g, " ")}
          </span>
        ) : (
          warranty.isActive &&
          onClaimClick && (
            <button
              type="button"
              onClick={onClaimClick}
              className="inline-flex items-center gap-1 border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
            >
              {claimLabel}
            </button>
          )
        )}
      </div>
    );
  }

  return (
    <div
      className={`mt-4 flex flex-wrap items-center justify-between gap-3 border-2 px-4 py-3 text-xs ${
        !warranty.isActive
          ? "border-zinc-300 bg-zinc-50 text-zinc-600"
          : warranty.isExpiringSoon
          ? "border-amber-600 bg-amber-50 text-amber-950"
          : "border-[#09090b] bg-[#f7ffe6] text-[#121900]"
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        {!warranty.isActive ? (
          <ShieldOff className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
        ) : warranty.isExpiringSoon ? (
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        ) : (
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#486500]" />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-extrabold">
              {warranty.isActive
                ? `${warranty.periodLabel} Active — ${warranty.remainingDays} ${
                    warranty.remainingDays === 1 ? "Day" : "Days"
                  } Remaining`
                : `${warranty.periodLabel} Expired`}
            </p>
            <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold opacity-80">
              <Clock className="h-3 w-3" />
              {warranty.isActive ? "Valid until" : "Ended"}{" "}
              {formatWarrantyExpiryDate(warranty.expiresAt)}
            </span>
          </div>

          {warranty.isActive && (
            <div className="mt-2 h-1.5 w-full max-w-xs border border-[#09090b]/40 bg-white">
              <div
                className={`h-full ${
                  warranty.isExpiringSoon ? "bg-amber-500" : "bg-[#09090b]"
                }`}
                style={{ width: `${warranty.progressPercent}%` }}
              />
            </div>
          )}

          {existingClaim && (
            <p className="mt-1.5 font-mono text-[11px] font-bold text-[#364c00]">
              Claim {existingClaim.claimNumber}:{" "}
              {existingClaim.status.replace(/_/g, " ").toUpperCase()}
              {existingClaim.revisitBookingNumber
                ? ` · Linked ₹0 Re-Visit: ${existingClaim.revisitBookingNumber}`
                : ""}
            </p>
          )}
        </div>
      </div>

      {warranty.isActive && !existingClaim && onClaimClick && (
        <button
          type="button"
          onClick={onClaimClick}
          className="inline-flex shrink-0 items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          {claimLabel}
        </button>
      )}
    </div>
  );
}
