"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  Loader2,
  Tag,
  X,
} from "lucide-react";

export interface PromoAppliedState {
  couponCode: string;
  couponDiscount: number;
  applyReferralCredits: boolean;
  referralCreditUsed: number;
  totalDiscount: number;
  finalPayable: number;
}

interface AvailableCouponChip {
  code: string;
  title: string;
  discountType: "percent" | "flat";
  discountValue: number;
  minOrderAmount: number;
}

interface PromoCodeBoxProps {
  targetType: "products" | "services";
  businessIds: string[];
  subtotal: number;
  grossTotal: number;
  onChange: (state: PromoAppliedState) => void;
}

export function PromoCodeBox({
  targetType,
  businessIds,
  subtotal,
  grossTotal,
  onChange,
}: PromoCodeBoxProps) {
  const [inputCode, setInputCode] = useState("");
  const [appliedCode, setAppliedCode] = useState("");
  const [useCredits, setUseCredits] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [availableCoupons, setAvailableCoupons] = useState<
    AvailableCouponChip[]
  >([]);
  const [creditBalance, setCreditBalance] = useState(0);
  const [maxRedeemable, setMaxRedeemable] = useState(0);
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [creditUsed, setCreditUsed] = useState(0);

  const bizKey = businessIds.join(",");

  const runValidation = useCallback(
    async (codeToCheck: string, creditsFlag: boolean) => {
      if (grossTotal <= 0) return;
      setLoading(true);
      setError("");

      try {
        const res = await fetch("/api/v1/customer/promos/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetType,
            businessIds: bizKey ? bizKey.split(",") : [],
            subtotal,
            grossTotal,
            couponCode: codeToCheck,
            applyReferralCredits: creditsFlag,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) return;

        const p = json.data.preview;
        setAvailableCoupons(json.data.availableCoupons || []);
        setCreditBalance(p.availableCreditBalance || 0);
        setMaxRedeemable(p.maxRedeemableCredit || 0);
        setCouponDiscount(p.couponDiscount || 0);
        setCreditUsed(p.referralCreditUsed || 0);

        if (codeToCheck && p.couponError) {
          setError(p.couponError);
          setAppliedCode("");
        } else if (p.validCoupon) {
          setAppliedCode(p.couponCode);
        }

        onChange({
          couponCode: p.validCoupon ? p.couponCode : "",
          couponDiscount: p.couponDiscount || 0,
          applyReferralCredits: creditsFlag && (p.referralCreditUsed || 0) > 0,
          referralCreditUsed: p.referralCreditUsed || 0,
          totalDiscount: p.totalDiscount || 0,
          finalPayable: p.finalPayable ?? grossTotal,
        });
      } catch {
        setError("Could not validate promo code right now.");
      } finally {
        setLoading(false);
      }
    },
    [targetType, bizKey, subtotal, grossTotal, onChange]
  );

  // Re-evaluate automatically when cart total or credit toggle changes
  useEffect(() => {
    runValidation(appliedCode, useCredits);
  }, [runValidation, appliedCode, useCredits]);

  function handleApplyCode(code?: string) {
    const clean = (code ?? inputCode).trim().toUpperCase();
    if (!clean) return;
    setInputCode(clean);
    runValidation(clean, useCredits);
  }

  function handleRemoveCoupon() {
    setInputCode("");
    setAppliedCode("");
    setError("");
    runValidation("", useCredits);
  }

  if (grossTotal <= 0) return null;

  return (
    <div className="space-y-3 border border-[#09090b] bg-[#f5f6f2] p-3.5">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-950">
          <Tag className="h-3.5 w-3.5 text-[#486500]" />
          Promo Code &amp; Credits
        </span>
        {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-600" />}
      </div>

      {/* Coupon Input or Applied Pill */}
      {appliedCode ? (
        <div className="flex items-center justify-between border border-[#09090b] bg-[#f7ffe6] px-3 py-2 text-xs">
          <span className="flex items-center gap-1.5 font-bold text-[#121900]">
            <CheckCircle2 className="h-4 w-4 text-[#486500]" />
            <span className="font-mono font-extrabold">{appliedCode}</span>
            <span>applied (-₹{couponDiscount.toLocaleString("en-IN")})</span>
          </span>
          <button
            type="button"
            onClick={handleRemoveCoupon}
            aria-label="Remove coupon"
            className="border border-[#09090b] bg-white p-1 text-zinc-700 hover:bg-red-50 hover:text-red-600"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      ) : (
        <div className="flex gap-2">
          <input
            type="text"
            value={inputCode}
            onChange={(e) => setInputCode(e.target.value.toUpperCase())}
            placeholder="Enter promo code (e.g., SAVE15)"
            className="min-w-0 flex-1 border border-zinc-300 bg-white px-3 py-2 font-mono text-xs font-bold uppercase text-zinc-950 placeholder:font-sans placeholder:font-normal placeholder:normal-case focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />
          <button
            type="button"
            disabled={loading || !inputCode.trim()}
            onClick={() => handleApplyCode()}
            className="border border-[#09090b] bg-[#09090b] px-3.5 py-2 font-mono text-[10px] font-extrabold uppercase text-[#b3fc00] hover:bg-zinc-900 disabled:opacity-45"
          >
            Apply
          </button>
        </div>
      )}

      {error && (
        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-red-600">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      {/* Quick Public Coupon Chips */}
      {!appliedCode && availableCoupons.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {availableCoupons.slice(0, 4).map((c) => (
            <button
              key={c.code}
              type="button"
              onClick={() => handleApplyCode(c.code)}
              className="border border-dashed border-[#09090b] bg-white px-2 py-1 font-mono text-[10px] font-bold text-zinc-900 hover:bg-[#b3fc00]"
            >
              {c.code} ·{" "}
              {c.discountType === "percent"
                ? `${c.discountValue}% OFF`
                : `₹${c.discountValue} OFF`}
            </button>
          ))}
        </div>
      )}

      {/* Referral Credits Toggle */}
      {creditBalance > 0 && maxRedeemable > 0 && (
        <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-zinc-300 pt-2.5 text-xs">
          <span className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={useCredits}
              onChange={(e) => setUseCredits(e.target.checked)}
              className="h-4 w-4 accent-[#09090b]"
            />
            <Coins className="h-4 w-4 text-[#486500]" />
            <span>
              <strong className="text-zinc-950">Use Referral Credits</strong>{" "}
              <span className="font-mono text-[11px] text-zinc-600">
                (Save ₹{maxRedeemable.toLocaleString("en-IN")} of ₹
                {creditBalance.toLocaleString("en-IN")})
              </span>
            </span>
          </span>
          {useCredits && creditUsed > 0 && (
            <span className="font-mono text-[11px] font-extrabold text-[#364c00]">
              -₹{creditUsed.toLocaleString("en-IN")}
            </span>
          )}
        </label>
      )}
    </div>
  );
}
