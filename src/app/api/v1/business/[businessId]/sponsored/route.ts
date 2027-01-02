import { randomBytes } from "crypto";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { round2 } from "@/lib/billing-math";
import {
  computeB2BGstSplit,
  ensureMonetizationDefaultsSeeded,
  getActiveBoostDiscountPercent,
  SAC_SPONSORED_ADS,
} from "@/lib/monetization-service";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Business } from "@/models/Business";
import { Product } from "@/models/Product";
import { Service } from "@/models/Service";
import { SponsoredCampaign } from "@/models/SponsoredCampaign";
import { SponsoredMetricDaily } from "@/models/SponsoredMetricDaily";
import { SponsoredPackage } from "@/models/SponsoredPackage";

const createCampaignSchema = z.object({
  targetType: z.enum(["service", "product"]),
  targetId: z.string().trim().min(1, "Select a service or product to boost"),
  packageCode: z.string().trim().min(1, "Select a boost duration package"),
  targetPincodes: z.array(z.string().trim().min(4).max(12)).optional(),
  allowExtend: z.boolean().optional().default(false),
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
    const bizObjectId = business._id;
    const discountPercent = getActiveBoostDiscountPercent(business);
    const thirtyDaysAgoStr = new Date(Date.now() - 30 * 86_400_000)
      .toISOString()
      .slice(0, 10);

    const [packages, services, products, campaigns, dailyMetrics] =
      await Promise.all([
        SponsoredPackage.find({ isActive: true })
          .sort({ targetType: 1, sortOrder: 1, durationDays: 1 })
          .lean(),
        Service.find({ businessId: bizObjectId, isActive: true })
          .select("_id title pricingType basePrice totalBookings")
          .sort({ totalBookings: -1, createdAt: -1 })
          .lean(),
        Product.find({
          businessId: bizObjectId,
          isActive: true,
          stockQty: { $gt: 0 },
        })
          .select("_id title price stockQty totalSold")
          .sort({ totalSold: -1, createdAt: -1 })
          .lean(),
        SponsoredCampaign.find({ businessId: bizObjectId })
          .sort({ createdAt: -1 })
          .limit(60)
          .lean(),
        SponsoredMetricDaily.find({
          businessId: bizObjectId,
          date: { $gte: thirtyDaysAgoStr },
        })
          .sort({ date: 1 })
          .lean(),
      ]);

    const nowMs = Date.now();
    let activeCount = 0;
    let totalImpressions = 0;
    let totalClicks = 0;
    let totalConversions = 0;
    let totalConversionRevenue = 0;
    let totalAdSpend = 0;

    const serializedCampaigns = campaigns.map((c) => {
      const isLive =
        c.status === "active" &&
        c.endsAt &&
        new Date(c.endsAt).getTime() > nowMs;
      if (isLive) activeCount += 1;

      const imp = Number(c.totals?.impressions || 0);
      const clk = Number(c.totals?.clicks || 0);
      const conv = Number(c.totals?.conversions || 0);
      const rev = round2(Number(c.totals?.conversionRevenue || 0));

      totalImpressions += imp;
      totalClicks += clk;
      totalConversions += conv;
      totalConversionRevenue = round2(totalConversionRevenue + rev);
      if (c.paymentStatus === "paid") {
        totalAdSpend = round2(totalAdSpend + Number(c.grandTotal || 0));
      }

      const ctr = imp > 0 ? round2((clk / imp) * 100) : 0;
      const cpc =
        clk > 0 && c.paymentStatus === "paid"
          ? round2(Number(c.taxableAmount || 0) / clk)
          : 0;
      const roas =
        c.paymentStatus === "paid" && Number(c.taxableAmount || 0) > 0
          ? round2(rev / Number(c.taxableAmount))
          : 0;

      return {
        id: c._id.toString(),
        campaignNumber: c.campaignNumber,
        targetType: c.targetType,
        targetId: c.targetId.toString(),
        targetTitleSnapshot: c.targetTitleSnapshot,
        targetPincodes: c.targetPincodes || [],
        packageCode: c.packageCode,
        durationDays: c.durationDays,
        status: c.status,
        paymentStatus: c.paymentStatus,
        startsAt: c.startsAt ?? null,
        endsAt: c.endsAt ?? null,
        baseAmount: c.baseAmount,
        discountAmount: c.discountAmount,
        taxableAmount: c.taxableAmount,
        taxAmount: c.taxAmount,
        grandTotal: c.grandTotal,
        platformInvoiceNumber: c.platformInvoiceNumber || "",
        revokedReason: c.revokedReason || "",
        totals: {
          impressions: imp,
          uniqueImpressions: Number(c.totals?.uniqueImpressions || 0),
          clicks: clk,
          uniqueClicks: Number(c.totals?.uniqueClicks || 0),
          conversions: conv,
          conversionRevenue: rev,
          ctr,
          cpc,
          roas,
        },
        createdAt: c.createdAt,
      };
    });

    // Aggregate daily rollups by date across all campaigns of this business
    const dailyByDate = new Map<
      string,
      {
        date: string;
        impressions: number;
        clicks: number;
        conversions: number;
        conversionRevenue: number;
      }
    >();
    for (const row of dailyMetrics) {
      const existing = dailyByDate.get(row.date) ?? {
        date: row.date,
        impressions: 0,
        clicks: 0,
        conversions: 0,
        conversionRevenue: 0,
      };
      existing.impressions += Number(row.impressions || 0);
      existing.clicks += Number(row.clicks || 0);
      existing.conversions += Number(row.conversions || 0);
      existing.conversionRevenue = round2(
        existing.conversionRevenue + Number(row.conversionRevenue || 0)
      );
      dailyByDate.set(row.date, existing);
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          kycApproved:
            business.isActive && business.kyc?.status === "approved",
          businessState: business.address?.state || "",
          servicePincodes: business.servicePincodes || [],
          planCode: business.subscription?.planCode || "starter",
          boostDiscountPercent: discountPercent,
          kpis: {
            activeCampaigns: activeCount,
            totalImpressions,
            totalClicks,
            avgCtr:
              totalImpressions > 0
                ? round2((totalClicks / totalImpressions) * 100)
                : 0,
            totalConversions,
            totalConversionRevenue,
            totalAdSpend,
            overallRoas:
              totalAdSpend > 0
                ? round2(totalConversionRevenue / totalAdSpend)
                : 0,
          },
          packages: packages.map((pkg) => {
            const discountAmt = round2(
              (pkg.basePrice * discountPercent) / 100
            );
            const taxable = round2(Math.max(1, pkg.basePrice - discountAmt));
            const gst = computeB2BGstSplit(
              taxable,
              business.address?.state,
              pkg.taxRate
            );
            return {
              id: pkg._id.toString(),
              code: pkg.code,
              label: pkg.label,
              targetType: pkg.targetType,
              durationDays: pkg.durationDays,
              basePrice: pkg.basePrice,
              discountPercent,
              discountAmount: discountAmt,
              taxableAmount: gst.taxableAmount,
              taxRate: gst.taxRate,
              taxAmount: gst.taxAmount,
              grandTotal: gst.grandTotal,
              isInterstate: gst.isInterstate,
              description: pkg.description,
            };
          }),
          eligibleServices: services.map((s) => ({
            id: s._id.toString(),
            title: s.title,
            pricingType: s.pricingType,
            basePrice: s.basePrice,
            totalBookings: s.totalBookings,
          })),
          eligibleProducts: products.map((p) => ({
            id: p._id.toString(),
            title: p.title,
            price: p.price,
            stockQty: p.stockQty,
            totalSold: p.totalSold,
          })),
          campaigns: serializedCampaigns,
          dailySeries: Array.from(dailyByDate.values()),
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
    if (!business.isActive || business.kyc?.status !== "approved") {
      return fail(
        "Your business must be active and KYC-approved before purchasing Sponsored Listings.",
        403
      );
    }

    await ensureMonetizationDefaultsSeeded();
    const parsed = createCampaignSchema.parse(await request.json());

    if (!mongoose.Types.ObjectId.isValid(parsed.targetId)) {
      return fail("Invalid listing selected.", 400);
    }

    const pkg = await SponsoredPackage.findOne({
      code: parsed.packageCode.toUpperCase(),
      targetType: parsed.targetType,
      isActive: true,
    }).lean();

    if (!pkg) {
      return fail("Selected boost package is unavailable.", 404);
    }

    let targetTitle = "";
    let targetSectorId = business.sectorId;

    if (parsed.targetType === "service") {
      const svc = await Service.findOne({
        _id: parsed.targetId,
        businessId: business._id,
        isActive: true,
      })
        .select("_id title sectorId")
        .lean();

      if (!svc) {
        return fail("Selected service is inactive or not found.", 404);
      }
      targetTitle = svc.title;
      targetSectorId = svc.sectorId || business.sectorId;
    } else {
      const prod = await Product.findOne({
        _id: parsed.targetId,
        businessId: business._id,
        isActive: true,
      })
        .select("_id title sectorId stockQty")
        .lean();

      if (!prod) {
        return fail("Selected product is inactive or not found.", 404);
      }
      if ((prod.stockQty || 0) <= 0) {
        return fail(
          "Out-of-stock products cannot be boosted. Restock this product first.",
          400
        );
      }
      targetTitle = prod.title;
      targetSectorId = prod.sectorId || business.sectorId;
    }

    // Check for overlapping campaigns on the same listing
    const now = new Date();
    const existingPending = await SponsoredCampaign.findOne({
      businessId: business._id,
      targetType: parsed.targetType,
      targetId: parsed.targetId,
      status: "pending_payment",
    })
      .select("_id campaignNumber grandTotal")
      .lean();

    if (existingPending) {
      return fail(
        `Unpaid boost draft ${existingPending.campaignNumber} already exists for this listing. Complete payment or cancel that draft first.`,
        409,
        { pendingCampaignId: existingPending._id.toString() }
      );
    }

    const existingActive = await SponsoredCampaign.findOne({
      businessId: business._id,
      targetType: parsed.targetType,
      targetId: parsed.targetId,
      status: { $in: ["active", "paused"] },
      endsAt: { $gt: now },
    })
      .select("_id campaignNumber endsAt")
      .lean();

    if (existingActive && !parsed.allowExtend) {
      return fail(
        `This listing already has an active boost (${existingActive.campaignNumber}). Use Extend Boost to queue additional days.`,
        409
      );
    }

    // Validate targeted pincodes (defaults to all business servicePincodes)
    const businessPins = business.servicePincodes || [];
    let resolvedPincodes = businessPins;
    if (parsed.targetPincodes && parsed.targetPincodes.length > 0) {
      const allowedSet = new Set(businessPins);
      const filtered = Array.from(
        new Set(
          parsed.targetPincodes.filter(
            (p) => allowedSet.size === 0 || allowedSet.has(p)
          )
        )
      );
      if (filtered.length > 0) resolvedPincodes = filtered;
    }

    const discountPercent = getActiveBoostDiscountPercent(business);
    const discountAmount = round2((pkg.basePrice * discountPercent) / 100);
    const taxableAmount = round2(Math.max(1, pkg.basePrice - discountAmount));
    const gst = computeB2BGstSplit(
      taxableAmount,
      business.address?.state,
      pkg.taxRate
    );

    const dateTag = now.toISOString().slice(2, 10).replace(/-/g, "");
    const campaignNumber = `BST-${dateTag}-${randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;

    const campaign = await SponsoredCampaign.create({
      campaignNumber,
      businessId: business._id,
      ownerUserId: business.ownerId,
      sectorId: targetSectorId,
      targetType: parsed.targetType,
      targetId: new mongoose.Types.ObjectId(parsed.targetId),
      targetTitleSnapshot: targetTitle,
      targetPincodes: resolvedPincodes,
      packageCode: pkg.code,
      durationDays: pkg.durationDays,
      status: "pending_payment",
      baseAmount: pkg.basePrice,
      discountAmount,
      taxableAmount: gst.taxableAmount,
      taxRate: gst.taxRate,
      taxAmount: gst.taxAmount,
      cgstAmount: gst.cgstAmount,
      sgstAmount: gst.sgstAmount,
      igstAmount: gst.igstAmount,
      grandTotal: gst.grandTotal,
      isInterstate: gst.isInterstate,
      paymentStatus: "unpaid",
      sacCode: SAC_SPONSORED_ADS,
    });

    return ok(
      {
        message: existingActive
          ? `Boost extension ${campaign.campaignNumber} created. Complete Razorpay checkout to queue +${pkg.durationDays} days.`
          : `Boost campaign ${campaign.campaignNumber} created. Complete Razorpay checkout to go live.`,
        campaignId: campaign._id.toString(),
        campaignNumber: campaign.campaignNumber,
        grandTotal: campaign.grandTotal,
        breakdown: {
          baseAmount: campaign.baseAmount,
          discountAmount: campaign.discountAmount,
          taxableAmount: campaign.taxableAmount,
          taxRate: campaign.taxRate,
          taxAmount: campaign.taxAmount,
          cgstAmount: campaign.cgstAmount,
          sgstAmount: campaign.sgstAmount,
          igstAmount: campaign.igstAmount,
          grandTotal: campaign.grandTotal,
          isInterstate: campaign.isInterstate,
        },
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
