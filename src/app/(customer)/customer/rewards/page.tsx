"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Gift,
  Loader2,
  Tag,
  Users,
} from "lucide-react";

interface RewardsPayload {
  referralCode: string;
  creditBalance: number;
  totalEarned: number;
  referredFriends: number;
  rewardedFriends: number;
  canApplyReferralCode: boolean;
  rules: {
    referrerRewardInr: number;
    refereeWelcomeBonusInr: number;
    maxRedeemPercent: number;
  };
  ledger: Array<{
    id: string;
    type: string;
    amount: number;
    balanceAfter: number;
    referenceId: string;
    note: string;
    createdAt: string;
  }>;
  activeOffers: Array<{
    id: string;
    code: string;
    title: string;
    businessName: string;
    discountType: "percent" | "flat";
    discountValue: number;
    maxDiscountAmount: number;
    minOrderAmount: number;
    applicableTo: string;
    expiresAt: string | null;
  }>;
}

export default function CustomerRewardsPage() {
  const [data, setData] = useState<RewardsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [friendCode, setFriendCode] = useState("");
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadRewards = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/v1/customer/referrals", {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load rewards.");
        return;
      }
      setData(json.data);
    } catch {
      setError("Network error while loading rewards.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRewards();
  }, [loadRewards]);

  function copyText(key: string, text: string) {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    });
  }

  async function handleApplyFriendCode(e: FormEvent) {
    e.preventDefault();
    if (!friendCode.trim()) return;
    setApplying(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/v1/customer/referrals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ referralCode: friendCode.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not apply referral code.");
        return;
      }
      setNotice(json.data.message);
      setFriendCode("");
      await loadRewards();
    } finally {
      setApplying(false);
    }
  }

  if (loading || !data) {
    return (
      <div className="flex items-center justify-center py-24 font-mono text-xs font-bold uppercase text-zinc-600">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
        Loading rewards &amp; promos...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-zinc-300 pb-5">
        <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
          REFERRAL WALLET &amp; DEALS
        </span>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
          Rewards, Credits &amp; Promo Codes
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Share your referral code to earn ₹{data.rules.referrerRewardInr} per
          friend and redeem up to {data.rules.maxRedeemPercent}% off orders &amp;
          bookings.
        </p>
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

      {/* Hero Referral & Wallet Strip */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col justify-between border-2 border-[#09090b] bg-[#09090b] p-6 text-white shadow-[6px_6px_0px_#b3fc00] lg:col-span-7">
          <div>
            <p className="flex items-center gap-1.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#b3fc00]">
              <Gift className="h-3.5 w-3.5" />
              INVITE &amp; EARN ₹{data.rules.referrerRewardInr}
            </p>
            <h2 className="mt-2 text-lg font-extrabold">
              Give ₹{data.rules.refereeWelcomeBonusInr}, Get ₹
              {data.rules.referrerRewardInr}
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              Your friend gets ₹{data.rules.refereeWelcomeBonusInr} immediately
              when they enter your code, and you get ₹
              {data.rules.referrerRewardInr} once their first paid order or
              booking completes.
            </p>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <div className="border-2 border-dashed border-[#b3fc00] bg-zinc-950 px-4 py-2.5 font-mono text-lg font-black tracking-[0.18em] text-[#b3fc00]">
              {data.referralCode}
            </div>
            <button
              type="button"
              onClick={() => copyText("my-ref", data.referralCode)}
              className="inline-flex items-center gap-1.5 border border-[#b3fc00] bg-[#b3fc00] px-4 py-3 font-mono text-xs font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
            >
              {copiedKey === "my-ref" ? (
                <>
                  <Check className="h-4 w-4" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  Copy Code
                </>
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 lg:col-span-5">
          <div className="border border-[#09090b] bg-white p-5">
            <Coins className="h-5 w-5 text-[#486500]" />
            <p className="mt-3 font-mono text-[10px] font-bold uppercase text-zinc-500">
              Available Credits
            </p>
            <p className="mt-1 font-mono text-3xl font-extrabold text-zinc-950">
              ₹{data.creditBalance.toLocaleString("en-IN")}
            </p>
          </div>

          <div className="border border-[#09090b] bg-white p-5">
            <Users className="h-5 w-5 text-[#09090b]" />
            <p className="mt-3 font-mono text-[10px] font-bold uppercase text-zinc-500">
              Friends Invited
            </p>
            <p className="mt-1 font-mono text-3xl font-extrabold text-zinc-950">
              {data.referredFriends}
            </p>
            <p className="mt-0.5 font-mono text-[10px] text-[#364c00]">
              {data.rewardedFriends} rewarded
            </p>
          </div>

          {data.canApplyReferralCode && (
            <form
              onSubmit={handleApplyFriendCode}
              className="col-span-2 flex items-center gap-2 border border-[#09090b] bg-[#f7ffe6] p-3.5"
            >
              <input
                type="text"
                value={friendCode}
                onChange={(e) => setFriendCode(e.target.value.toUpperCase())}
                placeholder="Have a friend's referral code?"
                className="min-w-0 flex-1 border border-[#09090b] bg-white px-3 py-2 font-mono text-xs font-bold uppercase text-zinc-950 placeholder:font-sans placeholder:font-normal placeholder:normal-case"
              />
              <button
                type="submit"
                disabled={applying || friendCode.trim().length < 4}
                className="border border-[#09090b] bg-[#09090b] px-3.5 py-2 font-mono text-[10px] font-extrabold uppercase text-[#b3fc00] disabled:opacity-45"
              >
                {applying ? "..." : `Claim ₹${data.rules.refereeWelcomeBonusInr}`}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Active Public Promo Codes */}
      {data.activeOffers.length > 0 && (
        <div className="space-y-3">
          <h2 className="flex items-center gap-2 font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
            <Tag className="h-4 w-4 text-[#486500]" />
            Active Promo Codes You Can Use Now
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.activeOffers.map((offer) => (
              <div
                key={offer.id}
                className="flex flex-col justify-between border border-[#09090b] bg-white p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="border-2 border-dashed border-[#09090b] bg-[#b3fc00] px-2 py-0.5 font-mono text-xs font-black text-[#09090b]">
                      {offer.code}
                    </span>
                    <span className="font-mono text-xs font-extrabold text-zinc-950">
                      {offer.discountType === "percent"
                        ? `${offer.discountValue}% OFF`
                        : `₹${offer.discountValue} OFF`}
                    </span>
                  </div>
                  <p className="mt-2.5 text-xs font-extrabold text-zinc-950">
                    {offer.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-600">
                    {offer.businessName} · Min ₹{offer.minOrderAmount}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => copyText(offer.id, offer.code)}
                  className="mt-3 flex w-full items-center justify-center gap-1.5 border border-[#09090b] bg-[#f5f6f2] py-1.5 font-mono text-[10px] font-extrabold uppercase text-zinc-900 hover:bg-[#b3fc00]"
                >
                  {copiedKey === offer.id ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Code
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Credit Ledger History */}
      <div className="border border-[#09090b] bg-white">
        <div className="border-b border-[#09090b] bg-[#f5f6f2] px-5 py-3">
          <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
            Credit Wallet Ledger ({data.ledger.length})
          </h2>
        </div>

        {data.ledger.length === 0 ? (
          <p className="p-8 text-center text-xs text-zinc-500">
            No credit transactions yet. Share your code above to start earning!
          </p>
        ) : (
          <div className="divide-y divide-zinc-200">
            {data.ledger.map((row) => (
              <div
                key={row.id}
                className="flex items-center justify-between gap-4 px-5 py-3.5 text-xs"
              >
                <div>
                  <p className="font-bold text-zinc-950">{row.note}</p>
                  <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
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
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
