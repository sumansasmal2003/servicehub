import mongoose from "mongoose";
import { round2 } from "@/lib/billing-math";
import {
  Business,
  type IBusiness,
  type IBusinessEntitlements,
  type SubscriptionPlanCode,
} from "@/models/Business";
import { BusinessSubscription } from "@/models/BusinessSubscription";
import {
  SponsoredPackage,
  type SponsoredTargetType,
} from "@/models/SponsoredPackage";
import {
  SubscriptionPlan,
  type ISubscriptionPlan,
} from "@/models/SubscriptionPlan";

export const SUBSCRIPTION_GRACE_DAYS = 3;
export const MONTHLY_CYCLE_DAYS = 30;
export const ANNUAL_CYCLE_DAYS = 365;
export const SAC_SPONSORED_ADS = "998365";
export const SAC_SAAS_SUBSCRIPTION = "998314";

export const STARTER_ENTITLEMENTS: IBusinessEntitlements = {
  priorityDispatchAnalytics: false,
  brandedPdf: false,
  boostDiscountPercent: 0,
  monthlyFreeBoosts: 0,
  partnerBadgeLabel: "",
};

export const DEFAULT_SUBSCRIPTION_PLANS: Array<{
  code: SubscriptionPlanCode;
  name: string;
  tagline: string;
  description: string;
  monthlyPrice: number;
  annualPrice: number;
  taxRate: number;
  commissionRateCap: number | null;
  entitlements: IBusinessEntitlements;
  featuresList: string[];
  sortOrder: number;
}> = [
  {
    code: "starter",
    name: "Starter",
    tagline: "Standard pay-as-you-grow marketplace access",
    description:
      "Full access to bookings, product storefront, CRM, GST invoicing, and payouts with standard sector commission rates.",
    monthlyPrice: 0,
    annualPrice: 0,
    taxRate: 18,
    commissionRateCap: null,
    entitlements: STARTER_ENTITLEMENTS,
    featuresList: [
      "Standard sector platform commission",
      "Unlimited service & product listings",
      "Standard ServiceHub PDF quotations & tax invoices",
      "Basic workspace overview KPIs",
    ],
    sortOrder: 0,
  },
  {
    code: "pro",
    name: "Pro Seller",
    tagline: "Lower commissions, dispatch analytics & branded invoices",
    description:
      "Built for high-volume service providers and local retailers ready to protect margins and elevate brand trust.",
    monthlyPrice: 999,
    annualPrice: 9990,
    taxRate: 18,
    commissionRateCap: 6,
    entitlements: {
      priorityDispatchAnalytics: true,
      brandedPdf: true,
      boostDiscountPercent: 15,
      monthlyFreeBoosts: 0,
      partnerBadgeLabel: "PRO PARTNER",
    },
    featuresList: [
      "Platform commission capped at 6% on new orders & bookings",
      "Full Priority Dispatch & Technician SLA Analytics",
      "Branded PDF quotations & tax invoices (logo, colors, signatory)",
      "15% discount on all Sponsored Search Boosts",
      "PRO PARTNER badge on Marketplace & Storefront",
    ],
    sortOrder: 1,
  },
  {
    code: "enterprise",
    name: "Enterprise Partner",
    tagline: "Lowest 3% commission cap & maximum growth perks",
    description:
      "Designed for multi-technician agencies and regional chains looking for maximum margin retention and priority growth.",
    monthlyPrice: 2499,
    annualPrice: 24990,
    taxRate: 18,
    commissionRateCap: 3,
    entitlements: {
      priorityDispatchAnalytics: true,
      brandedPdf: true,
      boostDiscountPercent: 25,
      monthlyFreeBoosts: 0,
      partnerBadgeLabel: "ELITE PARTNER",
    },
    featuresList: [
      "Platform commission capped at 3% on new orders & bookings",
      "Full Priority Dispatch Analytics + CSV exports",
      "White-label Branded PDF quotations & tax invoices",
      "25% discount on all Sponsored Search Boosts",
      "ELITE PARTNER badge across Customer Marketplace",
    ],
    sortOrder: 2,
  },
];

export const DEFAULT_SPONSORED_PACKAGES: Array<{
  code: string;
  label: string;
  targetType: SponsoredTargetType;
  durationDays: 7 | 15 | 30;
  basePrice: number;
  taxRate: number;
  description: string;
  sortOrder: number;
}> = [
  {
    code: "BOOST_SVC_7D",
    label: "7-Day Service Boost",
    targetType: "service",
    durationDays: 7,
    basePrice: 299,
    taxRate: 18,
    description:
      "Pin your service in the top 3 sponsored slots across your sector & service pincodes for 7 days.",
    sortOrder: 1,
  },
  {
    code: "BOOST_SVC_15D",
    label: "15-Day Service Boost",
    targetType: "service",
    durationDays: 15,
    basePrice: 549,
    taxRate: 18,
    description:
      "Two weeks of top search visibility with live impression, click, CTR & booking attribution.",
    sortOrder: 2,
  },
  {
    code: "BOOST_SVC_30D",
    label: "30-Day Service Boost",
    targetType: "service",
    durationDays: 30,
    basePrice: 999,
    taxRate: 18,
    description:
      "Best-value full-month sponsored placement across your entire local service footprint.",
    sortOrder: 3,
  },
  {
    code: "BOOST_PRD_7D",
    label: "7-Day Product Boost",
    targetType: "product",
    durationDays: 7,
    basePrice: 249,
    taxRate: 18,
    description:
      "Feature your in-stock product at the top of Marketplace product search for 7 days.",
    sortOrder: 4,
  },
  {
    code: "BOOST_PRD_15D",
    label: "15-Day Product Boost",
    targetType: "product",
    durationDays: 15,
    basePrice: 449,
    taxRate: 18,
    description:
      "15 days of featured product placement with real-time click and order tracking.",
    sortOrder: 5,
  },
  {
    code: "BOOST_PRD_30D",
    label: "30-Day Product Boost",
    targetType: "product",
    durationDays: 30,
    basePrice: 799,
    taxRate: 18,
    description:
      "Full-month sponsored visibility for hero catalog items (auto-pauses if out of stock).",
    sortOrder: 6,
  },
];

let defaultsSeededInProcess = false;

/**
 * Idempotently seeds default SubscriptionPlans and SponsoredPackages if missing.
 * Safe to call on API startup/read without overwriting Admin customizations.
 */
export async function ensureMonetizationDefaultsSeeded(): Promise<void> {
  if (defaultsSeededInProcess) return;

  await Promise.all([
    ...DEFAULT_SUBSCRIPTION_PLANS.map((plan) =>
      SubscriptionPlan.updateOne(
        { code: plan.code },
        { $setOnInsert: plan },
        { upsert: true }
      )
    ),
    ...DEFAULT_SPONSORED_PACKAGES.map((pkg) =>
      SponsoredPackage.updateOne(
        { code: pkg.code },
        { $setOnInsert: pkg },
        { upsert: true }
      )
    ),
  ]);

  defaultsSeededInProcess = true;
}

export interface GstSplitResult {
  taxableAmount: number;
  taxRate: number;
  taxAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  grandTotal: number;
  isInterstate: boolean;
}

export function computeB2BGstSplit(
  taxableAmountRaw: number,
  businessState?: string | null,
  taxRate = 18
): GstSplitResult {
  const taxableAmount = round2(Math.max(0, taxableAmountRaw));
  const cleanRate = Math.min(28, Math.max(0, Number(taxRate) || 0));
  const taxAmount = round2((taxableAmount * cleanRate) / 100);
  const grandTotal = round2(taxableAmount + taxAmount);

  const platformState = (process.env.PLATFORM_STATE || "West Bengal")
    .trim()
    .toLowerCase();
  const bizState = (businessState || "").trim().toLowerCase();
  const isInterstate = Boolean(bizState && bizState !== platformState);

  if (isInterstate) {
    return {
      taxableAmount,
      taxRate: cleanRate,
      taxAmount,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: taxAmount,
      grandTotal,
      isInterstate: true,
    };
  }

  const half = round2(taxAmount / 2);
  const remainder = round2(taxAmount - half);
  return {
    taxableAmount,
    taxRate: cleanRate,
    taxAmount,
    cgstAmount: half,
    sgstAmount: remainder,
    igstAmount: 0,
    grandTotal,
    isInterstate: false,
  };
}

/**
 * Resolves the effective platform commission rate for a business without letting
 * subscription upgrades overwrite custom Admin rates.
 */
export function resolveEffectiveCommissionRate(
  business: Pick<
    IBusiness,
    | "commissionOverride"
    | "manualCommissionOverride"
    | "manualOverrideLocked"
    | "subscription"
  >,
  sectorDefaultRate = 10
): number {
  const sectorRate = Math.max(0, Number(sectorDefaultRate ?? 10));

  const sub = business.subscription;
  const subIsActive =
    sub &&
    sub.planCode !== "starter" &&
    (sub.status === "active" || sub.status === "grace_period") &&
    typeof sub.commissionRateCap === "number";

  const planCap = subIsActive ? Number(sub.commissionRateCap) : null;

  // Determine the admin-configured manual override (backward-compatible with legacy commissionOverride)
  const manualRate =
    typeof business.manualCommissionOverride === "number"
      ? business.manualCommissionOverride
      : !subIsActive && typeof business.commissionOverride === "number"
      ? business.commissionOverride
      : null;

  // If Admin explicitly locked a manual override (e.g., penalty or custom contract), honor it strictly
  if (business.manualOverrideLocked && manualRate !== null) {
    return round2(manualRate);
  }

  const candidates = [sectorRate];
  if (manualRate !== null) candidates.push(manualRate);
  if (planCap !== null) candidates.push(planCap);

  return round2(Math.min(...candidates));
}

export function isBusinessEntitled(
  business: Pick<IBusiness, "subscription"> | null | undefined,
  feature: "priorityDispatchAnalytics" | "brandedPdf"
): boolean {
  const sub = business?.subscription;
  if (!sub) return false;
  if (sub.planCode === "starter") return false;
  if (sub.status !== "active" && sub.status !== "grace_period") return false;
  return Boolean(sub.entitlements?.[feature]);
}

export function getActiveBoostDiscountPercent(
  business: Pick<IBusiness, "subscription"> | null | undefined
): number {
  const sub = business?.subscription;
  if (!sub || sub.planCode === "starter") return 0;
  if (sub.status !== "active" && sub.status !== "grace_period") return 0;
  return Math.min(
    50,
    Math.max(0, Number(sub.entitlements?.boostDiscountPercent || 0))
  );
}

/**
 * Computes mid-cycle proration credit when upgrading from an active paid plan to a higher tier.
 */
export function computeUpgradeProrationCredit(params: {
  currentSub: {
    planCode: SubscriptionPlanCode;
    taxableAmount: number;
    currentPeriodStart?: Date | null;
    currentPeriodEnd?: Date | null;
  } | null;
  targetPlan: Pick<ISubscriptionPlan, "code" | "monthlyPrice" | "annualPrice">;
  billingCycle: "monthly" | "annual";
  now?: Date;
}): {
  baseAmount: number;
  prorationCredit: number;
  taxableAmount: number;
  isUpgrade: boolean;
} {
  const now = params.now ?? new Date();
  const baseAmount = round2(
    params.billingCycle === "annual"
      ? params.targetPlan.annualPrice
      : params.targetPlan.monthlyPrice
  );

  const tierRank: Record<SubscriptionPlanCode, number> = {
    starter: 0,
    pro: 1,
    enterprise: 2,
  };

  const curr = params.currentSub;
  const isUpgrade = Boolean(
    curr &&
      tierRank[params.targetPlan.code] > tierRank[curr.planCode] &&
      curr.currentPeriodStart &&
      curr.currentPeriodEnd &&
      curr.currentPeriodEnd.getTime() > now.getTime()
  );

  if (!isUpgrade || !curr?.currentPeriodStart || !curr.currentPeriodEnd) {
    return {
      baseAmount,
      prorationCredit: 0,
      taxableAmount: baseAmount,
      isUpgrade: false,
    };
  }

  const totalMs = Math.max(
    1,
    curr.currentPeriodEnd.getTime() - curr.currentPeriodStart.getTime()
  );
  const remainingMs = Math.max(0, curr.currentPeriodEnd.getTime() - now.getTime());
  const unusedRatio = Math.min(1, remainingMs / totalMs);
  const rawCredit = round2(Number(curr.taxableAmount || 0) * unusedRatio);

  // Leave at least ₹1 taxable so Razorpay checkout succeeds cleanly on upgrades
  const prorationCredit = round2(
    Math.min(rawCredit, Math.max(0, baseAmount - 1))
  );
  const taxableAmount = round2(Math.max(1, baseAmount - prorationCredit));

  return {
    baseAmount,
    prorationCredit,
    taxableAmount,
    isUpgrade: true,
  };
}

/**
 * Synchronizes Business.subscription and backward-compatible Business.commissionOverride
 * based on the business's latest active/grace BusinessSubscription record.
 * Preserves any legacy Admin commissionOverride inside manualCommissionOverride before applying a plan cap.
 */
export async function syncBusinessSubscriptionSnapshot(
  businessId: mongoose.Types.ObjectId | string
): Promise<IBusiness | null> {
  const business = await Business.findById(businessId);
  if (!business) return null;

  // Preserve pre-existing Admin manual commission override before a subscription mutates commissionOverride
  const previouslyStarter =
    !business.subscription || business.subscription.planCode === "starter";
  if (
    previouslyStarter &&
    business.manualCommissionOverride === null &&
    typeof business.commissionOverride === "number"
  ) {
    business.manualCommissionOverride = business.commissionOverride;
  }

  const activeSub = await BusinessSubscription.findOne({
    businessId: business._id,
    status: { $in: ["active", "grace_period"] },
  })
    .sort({ currentPeriodEnd: -1, createdAt: -1 })
    .lean();

  if (activeSub) {
    business.subscription = {
      planCode: activeSub.planCode,
      planName: activeSub.planName,
      status: activeSub.status === "grace_period" ? "grace_period" : "active",
      activeSubscriptionId: activeSub._id,
      commissionRateCap: activeSub.commissionRateCap,
      currentPeriodEnd: activeSub.currentPeriodEnd ?? null,
      graceEndsAt: activeSub.graceEndsAt ?? null,
      entitlements: {
        priorityDispatchAnalytics: Boolean(
          activeSub.entitlementsSnapshot?.priorityDispatchAnalytics
        ),
        brandedPdf: Boolean(activeSub.entitlementsSnapshot?.brandedPdf),
        boostDiscountPercent: Number(
          activeSub.entitlementsSnapshot?.boostDiscountPercent || 0
        ),
        monthlyFreeBoosts: Number(
          activeSub.entitlementsSnapshot?.monthlyFreeBoosts || 0
        ),
        partnerBadgeLabel:
          activeSub.entitlementsSnapshot?.partnerBadgeLabel || "",
      },
    };

    // Sync legacy commissionOverride so existing checkout routes automatically honor the reduced rate
    if (
      business.manualOverrideLocked &&
      typeof business.manualCommissionOverride === "number"
    ) {
      business.commissionOverride = business.manualCommissionOverride;
    } else if (typeof activeSub.commissionRateCap === "number") {
      business.commissionOverride =
        typeof business.manualCommissionOverride === "number"
          ? Math.min(
              business.manualCommissionOverride,
              activeSub.commissionRateCap
            )
          : activeSub.commissionRateCap;
    }
  } else {
    // Revert cleanly to Starter and restore any Admin manualCommissionOverride
    business.subscription = {
      planCode: "starter",
      planName: "Starter",
      status: "active",
      activeSubscriptionId: null,
      commissionRateCap: null,
      currentPeriodEnd: null,
      graceEndsAt: null,
      entitlements: { ...STARTER_ENTITLEMENTS },
    };
    business.commissionOverride =
      typeof business.manualCommissionOverride === "number"
        ? business.manualCommissionOverride
        : null;
  }

  await business.save();
  return business;
}
