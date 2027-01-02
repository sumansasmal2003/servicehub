import { randomBytes } from "crypto";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-guard";
import { round2 } from "@/lib/billing-math";
import {
  ensureMonetizationDefaultsSeeded,
  SAC_SAAS_SUBSCRIPTION,
  SUBSCRIPTION_GRACE_DAYS,
  syncBusinessSubscriptionSnapshot,
} from "@/lib/monetization-service";
import { notifyUsers } from "@/lib/notifications";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { AuditLog } from "@/models/AuditLog";
import { Business } from "@/models/Business";
import { BusinessSubscription } from "@/models/BusinessSubscription";
import { SponsoredPackage } from "@/models/SponsoredPackage";
import { SubscriptionPlan } from "@/models/SubscriptionPlan";

const updatePlanSchema = z.object({
  entity: z.literal("plan"),
  planId: z.string().trim().min(1),
  name: z.string().trim().min(2).max(80).optional(),
  tagline: z.string().trim().max(140).optional(),
  monthlyPrice: z.coerce.number().min(0).optional(),
  annualPrice: z.coerce.number().min(0).optional(),
  taxRate: z.coerce.number().min(0).max(28).optional(),
  commissionRateCap: z.coerce.number().min(0).max(50).nullable().optional(),
  boostDiscountPercent: z.coerce.number().min(0).max(50).optional(),
  priorityDispatchAnalytics: z.boolean().optional(),
  brandedPdf: z.boolean().optional(),
  partnerBadgeLabel: z.string().trim().max(40).optional(),
  isActive: z.boolean().optional(),
});

const updatePackageSchema = z.object({
  entity: z.literal("package"),
  packageId: z.string().trim().min(1),
  label: z.string().trim().min(2).max(80).optional(),
  basePrice: z.coerce.number().min(1).optional(),
  taxRate: z.coerce.number().min(0).max(28).optional(),
  isActive: z.boolean().optional(),
});

const manualGrantSchema = z.object({
  businessId: z.string().trim().min(1),
  planCode: z.enum(["starter", "pro", "enterprise"]),
  durationDays: z.coerce.number().int().min(1).max(730).default(30),
  adminNote: z.string().trim().max(400).optional().default(""),
});

export async function GET(request: Request) {
  try {
    const guard = await requireAdmin(request, { permission: "manage_payouts" });
    if (!guard.ok) return guard.response;

    await ensureMonetizationDefaultsSeeded();

    const [plans, packages, subscriptions, businesses] = await Promise.all([
      SubscriptionPlan.find({}).sort({ sortOrder: 1 }).lean(),
      SponsoredPackage.find({})
        .sort({ targetType: 1, sortOrder: 1, durationDays: 1 })
        .lean(),
      BusinessSubscription.find({ status: { $ne: "cancelled" } })
        .populate("businessId", "name slug contactEmail address.city isActive")
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      Business.find({ isActive: true })
        .select("_id name slug address.city subscription.planCode subscription.status")
        .sort({ name: 1 })
        .limit(200)
        .lean(),
    ]);

    const planPriceMap = new Map(
      plans.map((p) => [p.code, Number(p.monthlyPrice || 0)])
    );

    let activePaidBusinesses = 0;
    let graceBusinesses = 0;
    let estimatedMrr = 0;
    let totalSubscriptionRevenue = 0;

    for (const s of subscriptions) {
      if (s.paymentStatus === "paid") {
        totalSubscriptionRevenue = round2(
          totalSubscriptionRevenue + Number(s.grandTotal || 0)
        );
      }
      if (s.status === "active" && s.planCode !== "starter") {
        activePaidBusinesses += 1;
        const monthlyEq =
          s.paymentStatus === "waived"
            ? 0
            : s.billingCycle === "annual"
            ? round2(Number(s.taxableAmount || 0) / 12)
            : Number(s.taxableAmount || planPriceMap.get(s.planCode) || 0);
        estimatedMrr = round2(estimatedMrr + monthlyEq);
      } else if (s.status === "grace_period") {
        graceBusinesses += 1;
      }
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          kpis: {
            activePaidBusinesses,
            graceBusinesses,
            estimatedMrr,
            totalSubscriptionRevenue,
          },
          plans: plans.map((p) => ({
            id: p._id.toString(),
            code: p.code,
            name: p.name,
            tagline: p.tagline,
            monthlyPrice: p.monthlyPrice,
            annualPrice: p.annualPrice,
            taxRate: p.taxRate,
            commissionRateCap: p.commissionRateCap,
            entitlements: p.entitlements,
            isActive: p.isActive,
          })),
          packages: packages.map((pkg) => ({
            id: pkg._id.toString(),
            code: pkg.code,
            label: pkg.label,
            targetType: pkg.targetType,
            durationDays: pkg.durationDays,
            basePrice: pkg.basePrice,
            taxRate: pkg.taxRate,
            isActive: pkg.isActive,
          })),
          subscriptions: subscriptions.map((s) => {
            const biz = s.businessId as unknown as {
              _id?: { toString(): string };
              name?: string;
              slug?: string;
              contactEmail?: string;
              address?: { city?: string };
            } | null;
            return {
              id: s._id.toString(),
              subscriptionNumber: s.subscriptionNumber,
              businessId: biz?._id?.toString() ?? "",
              businessName: biz?.name || "Business",
              businessCity: biz?.address?.city || "",
              planCode: s.planCode,
              planName: s.planName,
              billingCycle: s.billingCycle,
              status: s.status,
              paymentStatus: s.paymentStatus,
              grandTotal: s.grandTotal,
              commissionRateCap: s.commissionRateCap,
              platformInvoiceNumber: s.platformInvoiceNumber || "",
              currentPeriodStart: s.currentPeriodStart ?? null,
              currentPeriodEnd: s.currentPeriodEnd ?? null,
              adminNote: s.adminNote || "",
              createdAt: s.createdAt,
            };
          }),
          businesses: businesses.map((b) => ({
            id: b._id.toString(),
            name: b.name,
            city: b.address?.city || "",
            planCode: b.subscription?.planCode || "starter",
            status: b.subscription?.status || "active",
          })),
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const guard = await requireAdmin(request, { permission: "manage_payouts" });
    if (!guard.ok) return guard.response;

    const raw = (await request.json()) as Record<string, unknown>;

    if (raw.entity === "package") {
      const parsed = updatePackageSchema.parse(raw);
      if (!mongoose.Types.ObjectId.isValid(parsed.packageId)) {
        return fail("Invalid package ID.", 400);
      }

      const pkg = await SponsoredPackage.findById(parsed.packageId);
      if (!pkg) return fail("Sponsored package not found.", 404);

      const before = {
        label: pkg.label,
        basePrice: pkg.basePrice,
        taxRate: pkg.taxRate,
        isActive: pkg.isActive,
      };

      if (parsed.label !== undefined) pkg.label = parsed.label;
      if (parsed.basePrice !== undefined) pkg.basePrice = parsed.basePrice;
      if (parsed.taxRate !== undefined) pkg.taxRate = parsed.taxRate;
      if (parsed.isActive !== undefined) pkg.isActive = parsed.isActive;
      await pkg.save();

      await AuditLog.create({
        actorId: new mongoose.Types.ObjectId(guard.actor.userId),
        actorEmail: guard.actor.email,
        actorRole: guard.actor.role,
        actorName: guard.actor.name,
        action: "update_sponsored_package",
        targetCollection: "SponsoredPackage",
        targetId: pkg._id.toString(),
        summary: `Updated boost package ${pkg.code} (₹${pkg.basePrice})`,
        changes: { before, after: { label: pkg.label, basePrice: pkg.basePrice, taxRate: pkg.taxRate, isActive: pkg.isActive } },
        ipAddress: guard.ipAddress,
      });

      return ok({ message: `Updated package ${pkg.code}.` });
    }

    const parsed = updatePlanSchema.parse(raw);
    if (!mongoose.Types.ObjectId.isValid(parsed.planId)) {
      return fail("Invalid plan ID.", 400);
    }

    const plan = await SubscriptionPlan.findById(parsed.planId);
    if (!plan) return fail("Subscription plan not found.", 404);

    const before = {
      monthlyPrice: plan.monthlyPrice,
      annualPrice: plan.annualPrice,
      commissionRateCap: plan.commissionRateCap,
      entitlements: plan.entitlements,
    };

    if (parsed.name !== undefined) plan.name = parsed.name;
    if (parsed.tagline !== undefined) plan.tagline = parsed.tagline;
    if (parsed.monthlyPrice !== undefined) plan.monthlyPrice = parsed.monthlyPrice;
    if (parsed.annualPrice !== undefined) plan.annualPrice = parsed.annualPrice;
    if (parsed.taxRate !== undefined) plan.taxRate = parsed.taxRate;
    if (parsed.commissionRateCap !== undefined) {
      plan.commissionRateCap = parsed.commissionRateCap;
    }
    if (parsed.boostDiscountPercent !== undefined) {
      plan.entitlements.boostDiscountPercent = parsed.boostDiscountPercent;
    }
    if (parsed.priorityDispatchAnalytics !== undefined) {
      plan.entitlements.priorityDispatchAnalytics =
        parsed.priorityDispatchAnalytics;
    }
    if (parsed.brandedPdf !== undefined) {
      plan.entitlements.brandedPdf = parsed.brandedPdf;
    }
    if (parsed.partnerBadgeLabel !== undefined) {
      plan.entitlements.partnerBadgeLabel = parsed.partnerBadgeLabel;
    }
    if (parsed.isActive !== undefined) plan.isActive = parsed.isActive;

    await plan.save();

    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(guard.actor.userId),
      actorEmail: guard.actor.email,
      actorRole: guard.actor.role,
      actorName: guard.actor.name,
      action: "update_subscription_plan",
      targetCollection: "SubscriptionPlan",
      targetId: plan._id.toString(),
      summary: `Updated ${plan.name} plan (₹${plan.monthlyPrice}/mo, cap ${plan.commissionRateCap ?? "default"}%)`,
      changes: {
        before,
        after: {
          monthlyPrice: plan.monthlyPrice,
          annualPrice: plan.annualPrice,
          commissionRateCap: plan.commissionRateCap,
          entitlements: plan.entitlements,
        },
      },
      ipAddress: guard.ipAddress,
    });

    return ok({ message: `Updated ${plan.name} plan configuration.` });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const guard = await requireAdmin(request, { permission: "manage_payouts" });
    if (!guard.ok) return guard.response;

    await ensureMonetizationDefaultsSeeded();
    const parsed = manualGrantSchema.parse(await request.json());

    if (!mongoose.Types.ObjectId.isValid(parsed.businessId)) {
      return fail("Invalid business ID.", 400);
    }

    const business = await Business.findById(parsed.businessId);
    if (!business) return fail("Business not found.", 404);

    const now = new Date();

    // Downgrade / Revoke back to Starter
    if (parsed.planCode === "starter") {
      await BusinessSubscription.updateMany(
        {
          businessId: business._id,
          status: { $in: ["active", "grace_period"] },
        },
        {
          $set: {
            status: "cancelled",
            adminNote:
              parsed.adminNote || `Revoked to Starter by ${guard.actor.email}`,
          },
        }
      );

      await syncBusinessSubscriptionSnapshot(business._id);

      await Promise.allSettled([
        AuditLog.create({
          actorId: new mongoose.Types.ObjectId(guard.actor.userId),
          actorEmail: guard.actor.email,
          actorRole: guard.actor.role,
          actorName: guard.actor.name,
          action: "revoke_business_subscription",
          targetCollection: "Business",
          targetId: business._id.toString(),
          summary: `Reverted ${business.name} to Starter tier`,
          changes: { planCode: "starter", note: parsed.adminNote },
          ipAddress: guard.ipAddress,
        }),
        notifyUsers([
          {
            recipientUserId: business.ownerId,
            portal: "business",
            businessId: business._id,
            category: "moderation",
            title: "Subscription Updated to Starter",
            message:
              parsed.adminNote ||
              "Platform Administration updated your workspace plan back to Starter.",
            href: `/business/${business._id.toString()}/subscription`,
          },
        ]),
      ]);

      return ok({
        message: `${business.name} has been reverted to Starter tier.`,
      });
    }

    // Grant / Extend Pro or Enterprise complimentary period
    const plan = await SubscriptionPlan.findOne({
      code: parsed.planCode,
    }).lean();
    if (!plan) return fail("Target plan not found.", 404);

    await BusinessSubscription.updateMany(
      {
        businessId: business._id,
        status: { $in: ["active", "grace_period"] },
      },
      { $set: { status: "superseded" } }
    );

    const periodEnd = new Date(
      now.getTime() + parsed.durationDays * 86_400_000
    );
    const graceEnd = new Date(
      periodEnd.getTime() + SUBSCRIPTION_GRACE_DAYS * 86_400_000
    );
    const dateTag = now.toISOString().slice(2, 10).replace(/-/g, "");
    const subscriptionNumber = `SUB-ADM-${dateTag}-${randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;

    const granted = await BusinessSubscription.create({
      subscriptionNumber,
      businessId: business._id,
      ownerUserId: business.ownerId,
      planId: plan._id,
      planCode: plan.code,
      planName: plan.name,
      billingCycle: parsed.durationDays >= 365 ? "annual" : "monthly",
      durationDays: parsed.durationDays,
      commissionRateCap: plan.commissionRateCap,
      entitlementsSnapshot: plan.entitlements,
      status: "active",
      baseAmount: 0,
      prorationCredit: 0,
      taxableAmount: 0,
      taxRate: 0,
      taxAmount: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      grandTotal: 0,
      isInterstate: false,
      paymentStatus: "waived",
      paymentMethod: "admin_grant",
      paidAt: now,
      sacCode: SAC_SAAS_SUBSCRIPTION,
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd,
      graceEndsAt: graceEnd,
      grantedByAdminId: new mongoose.Types.ObjectId(guard.actor.userId),
      adminNote:
        parsed.adminNote || `Complimentary ${parsed.durationDays}-day grant`,
    });

    await syncBusinessSubscriptionSnapshot(business._id);

    await Promise.allSettled([
      AuditLog.create({
        actorId: new mongoose.Types.ObjectId(guard.actor.userId),
        actorEmail: guard.actor.email,
        actorRole: guard.actor.role,
        actorName: guard.actor.name,
        action: "grant_business_subscription",
        targetCollection: "BusinessSubscription",
        targetId: granted._id.toString(),
        summary: `Granted ${plan.name} (${parsed.durationDays}d) to ${business.name}`,
        changes: {
          businessId: business._id.toString(),
          planCode: plan.code,
          durationDays: parsed.durationDays,
          note: parsed.adminNote,
        },
        ipAddress: guard.ipAddress,
      }),
      notifyUsers([
        {
          recipientUserId: business.ownerId,
          portal: "business",
          businessId: business._id,
          category: "invoice",
          title: `${plan.name} Granted by Platform Admin`,
          message: `You have been granted ${parsed.durationDays} days of ${plan.name} access (until ${periodEnd.toLocaleDateString("en-IN")}).`,
          href: `/business/${business._id.toString()}/subscription`,
        },
      ]),
    ]);

    return ok(
      {
        message: `Granted ${plan.name} (${parsed.durationDays} days) to ${business.name}.`,
        subscriptionId: granted._id.toString(),
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
