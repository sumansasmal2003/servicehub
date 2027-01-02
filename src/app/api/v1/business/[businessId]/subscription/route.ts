import { randomBytes } from "crypto";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import {
  ANNUAL_CYCLE_DAYS,
  computeB2BGstSplit,
  computeUpgradeProrationCredit,
  ensureMonetizationDefaultsSeeded,
  MONTHLY_CYCLE_DAYS,
  resolveEffectiveCommissionRate,
  SAC_SAAS_SUBSCRIPTION,
} from "@/lib/monetization-service";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Business } from "@/models/Business";
import { BusinessSubscription } from "@/models/BusinessSubscription";
import { Sector } from "@/models/Sector";
import { SubscriptionPlan } from "@/models/SubscriptionPlan";

const subscribeSchema = z.object({
  planCode: z.enum(["pro", "enterprise"]),
  billingCycle: z.enum(["monthly", "annual"]).default("monthly"),
});

async function authorizeBusiness(businessId: string) {
  const session = await getSession();
  if (!session) {
    return { ok: false as const, response: fail("Authentication required.", 401) };
  }
  if (!mongoose.Types.ObjectId.isValid(businessId)) {
    return { ok: false as const, response: fail("Invalid business ID.", 400) };
  }

  await connectDB();
  const business = await Business.findById(businessId).lean();
  if (!business) {
    return { ok: false as const, response: fail("Business not found.", 404) };
  }

  const isAdmin = session.role === "admin" || session.role === "super_admin";
  if (!isAdmin && business.ownerId.toString() !== session.userId) {
    return { ok: false as const, response: fail("Access denied.", 403) };
  }

  return { ok: true as const, session, business };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const { businessId } = await context.params;
    const auth = await authorizeBusiness(businessId);
    if (!auth.ok) return auth.response;

    await ensureMonetizationDefaultsSeeded();
    const { business } = auth;

    const [plans, activeSub, history, sector] = await Promise.all([
      SubscriptionPlan.find({ isActive: true }).sort({ sortOrder: 1 }).lean(),
      BusinessSubscription.findOne({
        businessId: business._id,
        status: { $in: ["active", "grace_period"] },
      })
        .sort({ currentPeriodEnd: -1, createdAt: -1 })
        .lean(),
      BusinessSubscription.find({
        businessId: business._id,
        status: { $ne: "cancelled" },
      })
        .sort({ createdAt: -1 })
        .limit(25)
        .lean(),
      Sector.findById(business.sectorId)
        .select("name defaultCommissionRate")
        .lean(),
    ]);

    const sectorDefaultRate = sector?.defaultCommissionRate ?? 10;
    const effectiveCommissionRate = resolveEffectiveCommissionRate(
      business,
      sectorDefaultRate
    );
    const now = new Date();

    const daysRemaining =
      activeSub?.currentPeriodEnd &&
      new Date(activeSub.currentPeriodEnd).getTime() > now.getTime()
        ? Math.ceil(
            (new Date(activeSub.currentPeriodEnd).getTime() - now.getTime()) /
              86_400_000
          )
        : 0;

    return NextResponse.json(
      {
        success: true,
        data: {
          businessName: business.name,
          businessState: business.address?.state || "",
          sectorName: sector?.name || "General",
          sectorDefaultRate,
          effectiveCommissionRate,
          manualOverrideLocked: Boolean(business.manualOverrideLocked),
          currentTier: {
            planCode: business.subscription?.planCode || "starter",
            planName: business.subscription?.planName || "Starter",
            status: business.subscription?.status || "active",
            commissionRateCap: business.subscription?.commissionRateCap ?? null,
            currentPeriodEnd:
              activeSub?.currentPeriodEnd ??
              business.subscription?.currentPeriodEnd ??
              null,
            graceEndsAt:
              activeSub?.graceEndsAt ??
              business.subscription?.graceEndsAt ??
              null,
            daysRemaining,
            entitlements: business.subscription?.entitlements ?? {
              priorityDispatchAnalytics: false,
              brandedPdf: false,
              boostDiscountPercent: 0,
              monthlyFreeBoosts: 0,
              partnerBadgeLabel: "",
            },
          },
          plans: plans.map((plan) => {
            const monthlyProration = computeUpgradeProrationCredit({
              currentSub: activeSub,
              targetPlan: plan,
              billingCycle: "monthly",
              now,
            });
            const annualProration = computeUpgradeProrationCredit({
              currentSub: activeSub,
              targetPlan: plan,
              billingCycle: "annual",
              now,
            });
            const monthlyGst = computeB2BGstSplit(
              monthlyProration.taxableAmount,
              business.address?.state,
              plan.taxRate
            );
            const annualGst = computeB2BGstSplit(
              annualProration.taxableAmount,
              business.address?.state,
              plan.taxRate
            );

            return {
              id: plan._id.toString(),
              code: plan.code,
              name: plan.name,
              tagline: plan.tagline,
              description: plan.description,
              monthlyPrice: plan.monthlyPrice,
              annualPrice: plan.annualPrice,
              taxRate: plan.taxRate,
              commissionRateCap: plan.commissionRateCap,
              entitlements: plan.entitlements,
              featuresList: plan.featuresList || [],
              quotes: {
                monthly: {
                  ...monthlyProration,
                  ...monthlyGst,
                },
                annual: {
                  ...annualProration,
                  ...annualGst,
                },
              },
            };
          }),
          history: history.map((h) => ({
            id: h._id.toString(),
            subscriptionNumber: h.subscriptionNumber,
            planCode: h.planCode,
            planName: h.planName,
            billingCycle: h.billingCycle,
            status: h.status,
            paymentStatus: h.paymentStatus,
            baseAmount: h.baseAmount,
            prorationCredit: h.prorationCredit,
            taxAmount: h.taxAmount,
            grandTotal: h.grandTotal,
            platformInvoiceNumber: h.platformInvoiceNumber || "",
            currentPeriodStart: h.currentPeriodStart ?? null,
            currentPeriodEnd: h.currentPeriodEnd ?? null,
            paidAt: h.paidAt ?? null,
            adminNote: h.adminNote || "",
            createdAt: h.createdAt,
          })),
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const { businessId } = await context.params;
    const auth = await authorizeBusiness(businessId);
    if (!auth.ok) return auth.response;

    const { business } = auth;
    if (!business.isActive) {
      return fail(
        "Suspended businesses cannot purchase or upgrade subscriptions.",
        403
      );
    }

    await ensureMonetizationDefaultsSeeded();
    const parsed = subscribeSchema.parse(await request.json());

    const plan = await SubscriptionPlan.findOne({
      code: parsed.planCode,
      isActive: true,
    }).lean();

    if (!plan) {
      return fail("Selected subscription plan is not available.", 404);
    }

    const activeSub = await BusinessSubscription.findOne({
      businessId: business._id,
      status: { $in: ["active", "grace_period"] },
    })
      .sort({ currentPeriodEnd: -1, createdAt: -1 })
      .lean();

    // Prevent accidental downgrade via paid checkout while on Enterprise
    if (
      activeSub &&
      activeSub.planCode === "enterprise" &&
      parsed.planCode === "pro" &&
      activeSub.status === "active" &&
      activeSub.currentPeriodEnd &&
      new Date(activeSub.currentPeriodEnd).getTime() > Date.now()
    ) {
      return fail(
        "You already have an active Enterprise Partner plan. Wait until renewal or contact Admin to adjust your tier.",
        400
      );
    }

    // Cancel any older unpaid drafts for this business so Razorpay checkout stays clean
    await BusinessSubscription.updateMany(
      { businessId: business._id, status: "pending_payment" },
      { $set: { status: "cancelled" } }
    );

    const now = new Date();
    const proration = computeUpgradeProrationCredit({
      currentSub: activeSub,
      targetPlan: plan,
      billingCycle: parsed.billingCycle,
      now,
    });
    const gst = computeB2BGstSplit(
      proration.taxableAmount,
      business.address?.state,
      plan.taxRate
    );

    const durationDays =
      parsed.billingCycle === "annual" ? ANNUAL_CYCLE_DAYS : MONTHLY_CYCLE_DAYS;
    const dateTag = now.toISOString().slice(2, 10).replace(/-/g, "");
    const subscriptionNumber = `SUB-${dateTag}-${randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;

    const created = await BusinessSubscription.create({
      subscriptionNumber,
      businessId: business._id,
      ownerUserId: business.ownerId,
      planId: plan._id,
      planCode: plan.code,
      planName: plan.name,
      billingCycle: parsed.billingCycle,
      durationDays,
      commissionRateCap: plan.commissionRateCap,
      entitlementsSnapshot: {
        priorityDispatchAnalytics: Boolean(
          plan.entitlements?.priorityDispatchAnalytics
        ),
        brandedPdf: Boolean(plan.entitlements?.brandedPdf),
        boostDiscountPercent: Number(
          plan.entitlements?.boostDiscountPercent || 0
        ),
        monthlyFreeBoosts: Number(plan.entitlements?.monthlyFreeBoosts || 0),
        partnerBadgeLabel: plan.entitlements?.partnerBadgeLabel || "",
      },
      status: "pending_payment",
      baseAmount: proration.baseAmount,
      prorationCredit: proration.prorationCredit,
      taxableAmount: gst.taxableAmount,
      taxRate: gst.taxRate,
      taxAmount: gst.taxAmount,
      cgstAmount: gst.cgstAmount,
      sgstAmount: gst.sgstAmount,
      igstAmount: gst.igstAmount,
      grandTotal: gst.grandTotal,
      isInterstate: gst.isInterstate,
      paymentStatus: "unpaid",
      sacCode: SAC_SAAS_SUBSCRIPTION,
    });

    return ok(
      {
        message: `Subscription order ${created.subscriptionNumber} ready. Complete Razorpay payment to activate ${plan.name}.`,
        subscriptionId: created._id.toString(),
        subscriptionNumber: created.subscriptionNumber,
        grandTotal: created.grandTotal,
        isUpgrade: proration.isUpgrade,
        prorationCredit: proration.prorationCredit,
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
