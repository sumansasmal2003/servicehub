"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  Eye,
  EyeOff,
  Gift,
  Loader2,
  Percent,
  Plus,
  Power,
  RefreshCw,
  Tag,
  Trash2,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface AdminCouponItem {
  id: string;
  code: string;
  scope: "platform" | "business";
  businessName: string;
  businessCity: string;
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
  createdAt: string;
}

interface CouponSummary {
  platformActiveCount: number;
  businessActiveCount: number;
  platformTotalRedemptions: number;
  businessTotalRedemptions: number;
  platformDiscountFunded: number;
  businessDiscountFunded: number;
}

interface ReferralSummary {
  outstandingWalletLiability: number;
  walletHoldersCount: number;
  totalCreditsIssued: number;
  totalReferralRewardsPaid: number;
  totalSignupBonusesPaid: number;
  totalCreditsRedeemed: number;
  totalRefundRestores: number;
  referredSignupsCount: number;
  convertedReferralsCount: number;
  conversionRatePct: number;
}

interface TopReferrerRow {
  userId: string;
  name: string;
  email: string;
  referralCode: string;
  invitedCount: number;
  convertedCount: number;
  estimatedRewardsEarned: number;
  currentCreditBalance: number;
}

interface LedgerRow {
  id: string;
  type: string;
  amount: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string;
  note: string;
  userName: string;
  userEmail: string;
  counterpartyName: string;
  createdAt: string;
}

const SCOPE_OPTIONS: DropdownOption[] = [
  { value: "platform", label: "Platform-Wide Only" },
  { value: "all", label: "All Coupons (Platform + Business)" },
  { value: "business", label: "Business Coupons Only" },
];

const DISCOUNT_TYPE_OPTIONS: DropdownOption[] = [
  { value: "percent", label: "Percentage (%)" },
  { value: "flat", label: "Flat Amount (₹)" },
];

const APPLIES_TO_OPTIONS: DropdownOption[] = [
  { value: "all", label: "All (Products & Services)" },
  { value: "products", label: "Product Orders Only" },
  { value: "services", label: "Service Bookings Only" },
];

const LEDGER_TYPE_OPTIONS: DropdownOption[] = [
  { value: "all", label: "All Credit Events" },
  { value: "referral_reward", label: "Referrer Rewards (+₹150)" },
  { value: "signup_bonus", label: "Welcome Bonuses (+₹50)" },
  { value: "checkout_redeem", label: "Checkout Redemptions" },
  { value: "refund_restore", label: "Refund Restores" },
];

const LEDGER_BADGE: Record<string, { label: string; cls: string }> = {
  referral_reward: {
    label: "REFERRER REWARD",
    cls: "border-[#09090b] bg-[#b3fc00] text-[#09090b]",
  },
  signup_bonus: {
    label: "WELCOME BONUS",
    cls: "border-[#09090b] bg-[#f7ffe6] text-[#121900]",
  },
  checkout_redeem: {
    label: "REDEEMED",
    cls: "border-red-600 bg-red-50 text-red-700",
  },
  refund_restore: {
    label: "RESTORED",
    cls: "border-zinc-400 bg-zinc-100 text-zinc-800",
  },
};

export default function AdminPromosAndReferralsPage() {
  const [tab, setTab] = useState<"coupons" | "referrals">("coupons");
  const [scopeFilter, setScopeFilter] = useState("platform");
  const [ledgerFilter, setLedgerFilter] = useState("all");

  const [couponSummary, setCouponSummary] = useState<CouponSummary>({
    platformActiveCount: 0,
    businessActiveCount: 0,
    platformTotalRedemptions: 0,
    businessTotalRedemptions: 0,
    platformDiscountFunded: 0,
    businessDiscountFunded: 0,
  });
  const [coupons, setCoupons] = useState<AdminCouponItem[]>([]);

  const [refSummary, setRefSummary] = useState<ReferralSummary>({
    outstandingWalletLiability: 0,
    walletHoldersCount: 0,
    totalCreditsIssued: 0,
    totalReferralRewardsPaid: 0,
    totalSignupBonusesPaid: 0,
    totalCreditsRedeemed: 0,
    totalRefundRestores: 0,
    referredSignupsCount: 0,
    convertedReferralsCount: 0,
    conversionRatePct: 0,
  });
  const [refRules, setRefRules] = useState({
    referrerRewardInr: 150,
    refereeWelcomeBonusInr: 50,
    maxRedeemPercent: 25,
  });
  const [topReferrers, setTopReferrers] = useState<TopReferrerRow[]>([]);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Create Platform Coupon Form
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [discountType, setDiscountType] = useState("percent");
  const [discountValue, setDiscountValue] = useState("15");
  const [maxDiscountAmount, setMaxDiscountAmount] = useState("500");
  const [minOrderAmount, setMinOrderAmount] = useState("499");
  const [applicableTo, setApplicableTo] = useState("all");
  const [usageLimitTotal, setUsageLimitTotal] = useState("500");
  const [usageLimitPerUser, setUsageLimitPerUser] = useState("1");
  const [expiresAt, setExpiresAt] = useState("");
  const [isPublic, setIsPublic] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [couponsRes, refRes] = await Promise.all([
        fetch(`/api/v1/admin/promos/coupons?scope=${scopeFilter}`, {
          cache: "no-store",
        }),
        fetch(`/api/v1/admin/promos/referrals?type=${ledgerFilter}`, {
          cache: "no-store",
        }),
      ]);
      const [couponsJson, refJson] = await Promise.all([
        couponsRes.json(),
        refRes.json(),
      ]);

      if (!couponsRes.ok || !couponsJson.success) {
        setError(couponsJson.message || "Failed to load coupons.");
        return;
      }

      setCouponSummary(couponsJson.data.summary);
      setCoupons(couponsJson.data.coupons || []);

      if (refRes.ok && refJson.success) {
        setRefSummary(refJson.data.summary);
        setRefRules(refJson.data.rules);
        setTopReferrers(refJson.data.topReferrers || []);
        setLedger(refJson.data.ledger || []);
      }
    } catch {
      setError("Network error while loading promos & referrals console.");
    } finally {
      setLoading(false);
    }
  }, [scopeFilter, ledgerFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleCreatePlatformCoupon(e: FormEvent) {
    e.preventDefault();
    setBusyKey("create");
    setError("");
    setNotice("");

    try {
      const res = await fetch("/api/v1/admin/promos/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: code.trim().toUpperCase(),
          title: title.trim(),
          description: description.trim(),
          discountType,
          discountValue: Number(discountValue),
          maxDiscountAmount:
            discountType === "percent" ? Number(maxDiscountAmount || 0) : 0,
          minOrderAmount: Number(minOrderAmount || 0),
          applicableTo,
          usageLimitTotal: Number(usageLimitTotal || 0),
          usageLimitPerUser: Number(usageLimitPerUser || 1),
          expiresAt: expiresAt || "",
          isPublic,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        const firstErr = json.errors
          ? Object.values(json.errors as Record<string, string[]>).flat()[0]
          : null;
        setError(
          firstErr || json.message || "Could not create platform promo code."
        );
        return;
      }

      setNotice(json.data.message);
      setCode("");
      setTitle("");
      setDescription("");
      await loadAll();
    } finally {
      setBusyKey(null);
    }
  }

  async function handlePatchCoupon(
    coupon: AdminCouponItem,
    updates: { isActive?: boolean; isPublic?: boolean }
  ) {
    setBusyKey(`patch-${coupon.id}`);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/admin/promos/coupons/${coupon.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update coupon.");
        return;
      }
      setNotice(json.data.message);
      await loadAll();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteCoupon(coupon: AdminCouponItem) {
    setBusyKey(`del-${coupon.id}`);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/admin/promos/coupons/${coupon.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not delete coupon.");
        return;
      }
      setNotice(json.data.message);
      await loadAll();
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            GROWTH &amp; INCENTIVES GOVERNANCE
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Platform Coupons &amp; Referral Payouts
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Launch site-wide promo campaigns, audit business discounts, and
            monitor customer referral credit liability in real time.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAll}
          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-zinc-950 hover:bg-[#f7ffe6]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {/* Top KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Platform Promo Funded
            </p>
            <Tag className="h-4 w-4 text-[#b3fc00]" />
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-[#b3fc00]">
            ₹{couponSummary.platformDiscountFunded.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 font-mono text-[10px] text-zinc-400">
            {couponSummary.platformTotalRedemptions} uses ·{" "}
            {couponSummary.platformActiveCount} active codes
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Wallet Liability
            </p>
            <Coins className="h-4 w-4 text-[#486500]" />
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            ₹{refSummary.outstandingWalletLiability.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Across {refSummary.walletHoldersCount} customer wallets
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Referral Credits Issued
            </p>
            <Gift className="h-4 w-4 text-zinc-800" />
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-[#364c00]">
            ₹{refSummary.totalCreditsIssued.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            ₹{refSummary.totalCreditsRedeemed.toLocaleString("en-IN")} redeemed
            at checkout
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Referral Conversions
            </p>
            <TrendingUp className="h-4 w-4 text-[#486500]" />
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {refSummary.convertedReferralsCount}{" "}
            <span className="text-sm font-semibold text-zinc-500">
              / {refSummary.referredSignupsCount}
            </span>
          </p>
          <p className="mt-1 font-mono text-[10px] font-bold text-[#364c00]">
            {refSummary.conversionRatePct}% first-order conversion
          </p>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="inline-flex border border-[#09090b] bg-white p-0.5">
        <button
          type="button"
          onClick={() => setTab("coupons")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 font-mono text-xs font-extrabold uppercase tracking-wider ${
            tab === "coupons"
              ? "bg-[#b3fc00] text-[#09090b]"
              : "text-zinc-600 hover:text-zinc-950"
          }`}
        >
          <Tag className="h-3.5 w-3.5" />
          Platform &amp; Store Coupons ({coupons.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("referrals")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 font-mono text-xs font-extrabold uppercase tracking-wider ${
            tab === "referrals"
              ? "bg-[#b3fc00] text-[#09090b]"
              : "text-zinc-600 hover:text-zinc-950"
          }`}
        >
          <Gift className="h-3.5 w-3.5" />
          Referral Payouts &amp; Ledger ({ledger.length})
        </button>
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

      {tab === "coupons" ? (
        <div className="space-y-6">
          {/* Create Platform-Wide Coupon Form */}
          <form
            onSubmit={handleCreatePlatformCoupon}
            className="border border-[#09090b] bg-white p-6"
          >
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
                  <Plus className="h-4 w-4 stroke-[2.5]" />
                </span>
                <div>
                  <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                    Create Platform-Wide Promo Code
                  </h2>
                  <p className="text-[11px] text-zinc-500">
                    Works across all verified businesses and splits
                    proportionally on multi-vendor carts.
                  </p>
                </div>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 border border-[#09090b] bg-[#f5f6f2] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-zinc-900">
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#09090b]"
                />
                Show publicly on Rewards &amp; Checkout
              </label>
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
                  placeholder="WELCOME20"
                  className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-extrabold uppercase text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                  Campaign Headline *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Flat 15% Off Site-Wide Festival Offer"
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
                  {discountType === "percent" ? "Discount (%)" : "Flat Off (₹)"}{" "}
                  *
                </label>
                <input
                  type="number"
                  min={1}
                  max={discountType === "percent" ? 90 : undefined}
                  required
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-bold text-zinc-950"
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
                  Min Order Subtotal (₹)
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
                  Global Cap (0 = unlimited)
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
                  Max Uses / Customer
                </label>
                <input
                  type="number"
                  min={0}
                  value={usageLimitPerUser}
                  onChange={(e) => setUsageLimitPerUser(e.target.value)}
                  className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-bold text-zinc-950"
                />
              </div>

              <div>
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

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                  Internal / Short Note
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional promo note"
                  className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950"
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
                Publish Platform Promo
              </button>
            </div>
          </form>

          {/* Coupon Filter Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border border-[#09090b] bg-white p-4">
            <div>
              <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                Coupon Directory
              </h2>
              <p className="mt-0.5 text-[11px] text-zinc-500">
                Business coupons funded ₹
                {couponSummary.businessDiscountFunded.toLocaleString("en-IN")}{" "}
                across {couponSummary.businessTotalRedemptions} redemptions (
                {couponSummary.businessActiveCount} active).
              </p>
            </div>
            <div className="w-64">
              <AnimatedDropdown
                options={SCOPE_OPTIONS}
                value={scopeFilter}
                onChange={setScopeFilter}
              />
            </div>
          </div>

          {/* Coupons Grid */}
          {loading ? (
            <div className="flex items-center justify-center py-16 font-mono text-xs font-bold uppercase text-zinc-600">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading coupons...
            </div>
          ) : coupons.length === 0 ? (
            <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
              <Tag className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
              <p className="text-sm font-extrabold text-zinc-950">
                No coupons match this scope filter
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {coupons.map((c) => {
                const isBusy =
                  busyKey === `patch-${c.id}` || busyKey === `del-${c.id}`;
                return (
                  <div
                    key={c.id}
                    className="flex flex-col justify-between border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b]"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="border-2 border-dashed border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-sm font-black text-[#09090b]">
                            {c.code}
                          </span>
                          <span
                            className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                              c.scope === "platform"
                                ? "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
                                : "border-zinc-300 bg-[#f5f6f2] text-zinc-800"
                            }`}
                          >
                            {c.scope === "platform"
                              ? "PLATFORM"
                              : c.businessName}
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
                        Scope: {c.applicableTo.toUpperCase()} · Min ₹
                        {c.minOrderAmount}
                        {c.maxDiscountAmount > 0
                          ? ` · Cap ₹${c.maxDiscountAmount}`
                          : ""}
                        {" · "}Used: {c.usedCount}
                        {c.usageLimitTotal > 0 ? `/${c.usageLimitTotal}` : ""}
                        {c.expiresAt
                          ? ` · Exp ${new Date(c.expiresAt).toLocaleDateString(
                              "en-IN"
                            )}`
                          : ""}
                      </p>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-3">
                      <span className="font-mono text-[11px] font-bold text-[#364c00]">
                        ₹{c.totalDiscountGiven.toLocaleString("en-IN")} total
                        saved
                      </span>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {c.scope === "platform" && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handlePatchCoupon(c, { isPublic: !c.isPublic })
                            }
                            title="Toggle public listing on customer Rewards & Checkout"
                            className="inline-flex items-center gap-1 border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase text-zinc-700 hover:border-[#09090b]"
                          >
                            {c.isPublic ? (
                              <>
                                <Eye className="h-3 w-3" />
                                Public
                              </>
                            ) : (
                              <>
                                <EyeOff className="h-3 w-3" />
                                Hidden
                              </>
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handlePatchCoupon(c, { isActive: !c.isActive })
                          }
                          className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-2.5 py-1.5 font-mono text-[10px] font-extrabold uppercase text-zinc-900 hover:bg-[#f7ffe6] disabled:opacity-50"
                        >
                          <Power className="h-3 w-3" />
                          {c.isActive ? "Pause" : "Activate"}
                        </button>

                        {c.scope === "platform" && c.usedCount === 0 && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteCoupon(c)}
                            className="inline-flex items-center gap-1 border border-red-600 bg-white px-2.5 py-1.5 font-mono text-[10px] font-extrabold uppercase text-red-600 hover:bg-red-50 disabled:opacity-50"
                          >
                            <Trash2 className="h-3 w-3" />
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Active Program Rules Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3 border border-[#09090b] bg-[#f7ffe6] px-5 py-3.5 text-xs">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono font-bold text-[#121900]">
              <span>REFERRER REWARD: ₹{refRules.referrerRewardInr}</span>
              <span>WELCOME BONUS: ₹{refRules.refereeWelcomeBonusInr}</span>
              <span>MAX REDEEM / CHECKOUT: {refRules.maxRedeemPercent}%</span>
            </div>
            <div className="font-mono text-[11px] font-semibold text-zinc-700">
              Rewards Paid: ₹
              {refSummary.totalReferralRewardsPaid.toLocaleString("en-IN")} ·
              Welcome Bonuses: ₹
              {refSummary.totalSignupBonusesPaid.toLocaleString("en-IN")}
            </div>
          </div>

          {/* Top Referrers Leaderboard */}
          <div className="border border-[#09090b] bg-white">
            <div className="flex items-center justify-between border-b border-[#09090b] bg-[#09090b] px-5 py-3.5 text-white">
              <h2 className="flex items-center gap-2 font-mono text-xs font-extrabold uppercase tracking-wider">
                <Users className="h-4 w-4 text-[#b3fc00]" />
                Top Referrers ({topReferrers.length})
              </h2>
            </div>

            {topReferrers.length === 0 ? (
              <p className="p-8 text-center text-xs text-zinc-500">
                No customer referrals recorded yet.
              </p>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-200 bg-[#f5f6f2] font-mono text-[10px] font-extrabold uppercase text-zinc-600">
                      <tr>
                        <th className="px-5 py-3">Customer</th>
                        <th className="px-5 py-3">Referral Code</th>
                        <th className="px-5 py-3 text-right">Invited</th>
                        <th className="px-5 py-3 text-right">Converted</th>
                        <th className="px-5 py-3 text-right">Rewards Earned</th>
                        <th className="px-5 py-3 text-right">Wallet Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {topReferrers.map((r) => (
                        <tr key={r.userId} className="hover:bg-[#f7ffe6]">
                          <td className="px-5 py-3">
                            <p className="font-extrabold text-zinc-950">
                              {r.name}
                            </p>
                            <p className="font-mono text-[10px] text-zinc-500">
                              {r.email}
                            </p>
                          </td>
                          <td className="px-5 py-3">
                            <span className="border border-dashed border-[#09090b] bg-[#f5f6f2] px-2 py-0.5 font-mono text-[11px] font-extrabold text-zinc-900">
                              {r.referralCode}
                            </span>
                          </td>
                          <td className="px-5 py-3 text-right font-mono font-bold">
                            {r.invitedCount}
                          </td>
                          <td className="px-5 py-3 text-right font-mono font-extrabold text-[#364c00]">
                            {r.convertedCount}
                          </td>
                          <td className="px-5 py-3 text-right font-mono font-extrabold text-zinc-950">
                            ₹{r.estimatedRewardsEarned.toLocaleString("en-IN")}
                          </td>
                          <td className="px-5 py-3 text-right font-mono font-bold text-zinc-700">
                            ₹{r.currentCreditBalance.toLocaleString("en-IN")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="divide-y divide-zinc-200 md:hidden">
                  {topReferrers.map((r) => (
                    <div key={r.userId} className="space-y-1.5 p-4 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-extrabold text-zinc-950">{r.name}</p>
                        <span className="border border-dashed border-[#09090b] bg-[#f5f6f2] px-2 py-0.5 font-mono text-[10px] font-extrabold">
                          {r.referralCode}
                        </span>
                      </div>
                      <p className="font-mono text-[11px] text-zinc-600">
                        Invited: {r.invitedCount} · Converted:{" "}
                        <strong className="text-[#364c00]">
                          {r.convertedCount}
                        </strong>{" "}
                        · Earned: ₹
                        {r.estimatedRewardsEarned.toLocaleString("en-IN")} ·
                        Bal: ₹{r.currentCreditBalance.toLocaleString("en-IN")}
                      </p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Credit Payout & Redemption Ledger */}
          <div className="border border-[#09090b] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#09090b] bg-[#f5f6f2] px-5 py-3.5">
              <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                Global Credit Ledger ({ledger.length})
              </h2>
              <div className="w-60">
                <AnimatedDropdown
                  options={LEDGER_TYPE_OPTIONS}
                  value={ledgerFilter}
                  onChange={setLedgerFilter}
                />
              </div>
            </div>

            {ledger.length === 0 ? (
              <p className="p-8 text-center text-xs text-zinc-500">
                No credit transactions found for this filter.
              </p>
            ) : (
              <div className="divide-y divide-zinc-200">
                {ledger.map((row) => {
                  const badge = LEDGER_BADGE[row.type] ?? {
                    label: row.type.toUpperCase(),
                    cls: "border-zinc-400 bg-zinc-100 text-zinc-800",
                  };

                  return (
                    <div
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                          <span className="font-extrabold text-zinc-950">
                            {row.userName}
                          </span>
                          <span className="font-mono text-[10px] text-zinc-500">
                            ({row.userEmail})
                          </span>
                        </div>
                        <p className="mt-1 text-zinc-700">{row.note}</p>
                        <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                          {row.referenceId ? `REF: ${row.referenceId} · ` : ""}
                          {new Date(row.createdAt).toLocaleString("en-IN", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </p>
                      </div>

                      <div className="text-right font-mono">
                        <p
                          className={`text-sm font-extrabold ${
                            row.amount >= 0 ? "text-[#364c00]" : "text-red-600"
                          }`}
                        >
                          {row.amount >= 0 ? "+" : "-"}₹
                          {Math.abs(row.amount).toLocaleString("en-IN")}
                        </p>
                        <p className="text-[10px] text-zinc-500">
                          Bal: ₹{row.balanceAfter.toLocaleString("en-IN")}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
