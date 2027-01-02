"use client";

import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Percent,
  Plus,
  Power,
  RefreshCw,
  Tag,
  Trash2,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface BusinessCoupon {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: "percent" | "flat";
  discountValue: number;
  maxDiscountAmount: number;
  minOrderAmount: number;
  applicableTo: "all" | "products" | "services";
  usageLimitTotal: number;
  usageLimitPerUser: number;
  usedCount: number;
  totalDiscountGiven: number;
  expiresAt: string | null;
  isPublic: boolean;
  isActive: boolean;
}

const DISCOUNT_TYPE_OPTIONS: DropdownOption[] = [
  { value: "percent", label: "Percentage (%)" },
  { value: "flat", label: "Flat Amount (₹)" },
];

const APPLIES_TO_OPTIONS: DropdownOption[] = [
  { value: "all", label: "All (Products & Services)" },
  { value: "products", label: "Product Orders Only" },
  { value: "services", label: "Service Bookings Only" },
];

function BusinessCouponsContent() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;

  const [coupons, setCoupons] = useState<BusinessCoupon[]>([]);
  const [summary, setSummary] = useState({
    totalCoupons: 0,
    activeCoupons: 0,
    totalRedemptions: 0,
    totalDiscountGiven: 0,
  });
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Form
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [discountType, setDiscountType] = useState("percent");
  const [discountValue, setDiscountValue] = useState("15");
  const [maxDiscountAmount, setMaxDiscountAmount] = useState("500");
  const [minOrderAmount, setMinOrderAmount] = useState("499");
  const [applicableTo, setApplicableTo] = useState("all");
  const [usageLimitTotal, setUsageLimitTotal] = useState("100");
  const [usageLimitPerUser, setUsageLimitPerUser] = useState("1");
  const [expiresAt, setExpiresAt] = useState("");

  const loadCoupons = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/v1/business/${businessId}/coupons`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load coupons.");
        return;
      }
      setSummary(json.data.summary);
      setCoupons(json.data.coupons || []);
    } catch {
      setError("Network error while loading coupons.");
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    if (businessId) loadCoupons();
  }, [businessId, loadCoupons]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setBusyKey("create");
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/business/${businessId}/coupons`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: code.trim().toUpperCase(),
          title: title.trim(),
          discountType,
          discountValue: Number(discountValue),
          maxDiscountAmount:
            discountType === "percent" ? Number(maxDiscountAmount || 0) : 0,
          minOrderAmount: Number(minOrderAmount || 0),
          applicableTo,
          usageLimitTotal: Number(usageLimitTotal || 0),
          usageLimitPerUser: Number(usageLimitPerUser || 1),
          expiresAt: expiresAt || "",
          isPublic: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not create promo code.");
        return;
      }
      setNotice(json.data.message);
      setCode("");
      setTitle("");
      await loadCoupons();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleToggle(c: BusinessCoupon) {
    setBusyKey(`toggle-${c.id}`);
    setError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/coupons/${c.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: !c.isActive }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Update failed.");
        return;
      }
      setNotice(json.data.message);
      await loadCoupons();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDelete(c: BusinessCoupon) {
    setBusyKey(`del-${c.id}`);
    setError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/coupons/${c.id}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Delete failed.");
        return;
      }
      setNotice(json.data.message);
      await loadCoupons();
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            PROMOTIONS ENGINE
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Coupons &amp; Promo Codes
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Create percentage or flat discounts with minimum order thresholds,
            redemption limits, and expiry dates for your products and services.
          </p>
        </div>

        <button
          type="button"
          onClick={loadCoupons}
          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-zinc-950 hover:bg-[#f7ffe6]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Active Codes
          </p>
          <p className="mt-3 font-mono text-3xl font-extrabold text-[#b3fc00]">
            {summary.activeCoupons}
          </p>
          <p className="mt-1 font-mono text-[10px] text-zinc-400">
            of {summary.totalCoupons} total codes
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Total Redemptions
          </p>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {summary.totalRedemptions}
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5 sm:col-span-2">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Total Customer Savings Issued
          </p>
          <p className="mt-3 font-mono text-3xl font-extrabold text-[#364c00]">
            ₹{summary.totalDiscountGiven.toLocaleString("en-IN")}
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

      {/* Create Coupon Form */}
      <form
        onSubmit={handleCreate}
        className="border border-[#09090b] bg-white p-6"
      >
        <div className="mb-5 flex items-center gap-2.5 border-b border-zinc-200 pb-3.5">
          <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
            <Plus className="h-4 w-4 stroke-[2.5]" />
          </span>
          <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
            Publish New Promo Code
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
              Promo Code *
            </label>
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="SUMMER15"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-extrabold uppercase text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
              Offer Headline *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="15% Off AC Servicing & Parts"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
              Applies To *
            </label>
            <AnimatedDropdown
              options={APPLIES_TO_OPTIONS}
              value={applicableTo}
              onChange={setApplicableTo}
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
              Discount Type *
            </label>
            <AnimatedDropdown
              options={DISCOUNT_TYPE_OPTIONS}
              value={discountType}
              onChange={setDiscountType}
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
              {discountType === "percent" ? "Discount (%)" : "Flat Off (₹)"} *
            </label>
            <input
              type="number"
              min={1}
              max={discountType === "percent" ? 90 : undefined}
              required
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-bold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
              Max Cap (₹, 0 = none)
            </label>
            <input
              type="number"
              min={0}
              disabled={discountType === "flat"}
              value={discountType === "flat" ? "0" : maxDiscountAmount}
              onChange={(e) => setMaxDiscountAmount(e.target.value)}
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-bold text-zinc-950 disabled:bg-zinc-100"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
              Min Order Amount (₹)
            </label>
            <input
              type="number"
              min={0}
              value={minOrderAmount}
              onChange={(e) => setMinOrderAmount(e.target.value)}
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-bold text-zinc-950"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
              Total Uses (0 = unlimited)
            </label>
            <input
              type="number"
              min={0}
              value={usageLimitTotal}
              onChange={(e) => setUsageLimitTotal(e.target.value)}
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-bold text-zinc-950"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
              Max Uses Per Customer
            </label>
            <input
              type="number"
              min={0}
              value={usageLimitPerUser}
              onChange={(e) => setUsageLimitPerUser(e.target.value)}
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-bold text-zinc-950"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
              Expiry Date (Optional)
            </label>
            <input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm text-zinc-950"
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end border-t border-zinc-200 pt-4">
          <button
            type="submit"
            disabled={busyKey === "create"}
            className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-5 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
          >
            {busyKey === "create" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Percent className="h-4 w-4" />
            )}
            Publish Promo Code
          </button>
        </div>
      </form>

      {/* Coupons List */}
      {loading ? (
        <div className="flex items-center justify-center py-16 font-mono text-xs font-bold uppercase text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading coupons...
        </div>
      ) : coupons.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
          <Tag className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
          <p className="text-sm font-extrabold text-zinc-950">
            No promo codes published yet
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {coupons.map((c) => (
            <div
              key={c.id}
              className="flex flex-col justify-between border border-[#09090b] bg-white p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="border-2 border-dashed border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-sm font-black text-[#09090b]">
                      {c.code}
                    </span>
                    <span
                      className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                        c.isActive
                          ? "border-[#09090b] bg-[#f7ffe6] text-[#121900]"
                          : "border-zinc-400 bg-zinc-200 text-zinc-700"
                      }`}
                    >
                      {c.isActive ? "Active" : "Paused"}
                    </span>
                    <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-zinc-700">
                      {c.applicableTo}
                    </span>
                  </div>

                  <p className="font-mono text-base font-extrabold text-zinc-950">
                    {c.discountType === "percent"
                      ? `${c.discountValue}% OFF`
                      : `₹${c.discountValue} OFF`}
                  </p>
                </div>

                <h3 className="mt-2.5 text-sm font-extrabold text-zinc-950">
                  {c.title}
                </h3>

                <p className="mt-1.5 font-mono text-[11px] text-zinc-600">
                  Min Order: ₹{c.minOrderAmount}
                  {c.maxDiscountAmount > 0
                    ? ` · Max ₹${c.maxDiscountAmount}`
                    : ""}
                  {" · "}Used: {c.usedCount}
                  {c.usageLimitTotal > 0 ? `/${c.usageLimitTotal}` : ""}
                  {c.expiresAt
                    ? ` · Exp ${new Date(c.expiresAt).toLocaleDateString("en-IN")}`
                    : ""}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-zinc-200 pt-3">
                <span className="font-mono text-[11px] font-bold text-[#364c00]">
                  ₹{c.totalDiscountGiven.toLocaleString("en-IN")} saved
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyKey === `toggle-${c.id}`}
                    onClick={() => handleToggle(c)}
                    className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-zinc-900 hover:bg-[#f7ffe6]"
                  >
                    <Power className="h-3 w-3" />
                    {c.isActive ? "Pause" : "Activate"}
                  </button>
                  {c.usedCount === 0 && (
                    <button
                      type="button"
                      disabled={busyKey === `del-${c.id}`}
                      onClick={() => handleDelete(c)}
                      className="inline-flex items-center gap-1 border border-red-600 bg-white px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function BusinessCouponsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading coupons...
        </div>
      }
    >
      <BusinessCouponsContent />
    </Suspense>
  );
}
