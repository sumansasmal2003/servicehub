"use client";

import { useState } from "react";
import { CreditCard } from "lucide-react";
import { CustomRazorpayModal } from "@/components/payments/CustomRazorpayModal";

interface RazorpayPayButtonProps {
  targetType:
  | "invoice"
  | "order"
  | "order_group"
  | "booking"
  | "amc_subscription";
  targetId?: string;
  orderGroupId?: string;
  payToken?: string;
  customAmount?: number;
  label?: string;
  disabled?: boolean;
  className?: string;
  onSuccess?: (info: {
    paymentId: string;
    amount: number;
    message: string;
  }) => void;
  onError?: (message: string) => void;
}

export function RazorpayPayButton({
  targetType,
  targetId,
  orderGroupId,
  payToken,
  customAmount,
  label = "Pay Now Online",
  disabled = false,
  className = "",
  onSuccess,
  onError,
}: RazorpayPayButtonProps) {
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setModalOpen(true)}
        className={`inline-flex items-center justify-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-50 disabled:shadow-none ${className}`}
      >
        <CreditCard className="h-3.5 w-3.5" />
        {label}
      </button>

      <CustomRazorpayModal
        open={modalOpen}
        targetType={targetType}
        targetId={targetId}
        orderGroupId={orderGroupId}
        payToken={payToken}
        customAmount={customAmount}
        onClose={() => setModalOpen(false)}
        onSuccess={onSuccess}
        onError={onError}
      />
    </>
  );
}
