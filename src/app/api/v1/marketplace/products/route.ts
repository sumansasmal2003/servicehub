import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { ok, handleApiError } from "@/lib/api-response";
import {
  pinSponsoredListings,
  resolveBusinessPartnerBadge,
} from "@/lib/sponsored-tracking";
import { Business } from "@/models/Business";
import { Product } from "@/models/Product";
import { SponsoredCampaign } from "@/models/SponsoredCampaign";
import "@/models/Sector";

export async function GET(request: Request) {
  try {
    await connectDB();

    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim();
    const sectorId = (searchParams.get("sectorId") || "").trim();
    const pincode = (searchParams.get("pincode") || "").trim();
    const inStockOnly = searchParams.get("inStockOnly") !== "false";

    const bizFilter: Record<string, unknown> = {
      isActive: true,
      "kyc.status": "approved",
    };

    if (
      sectorId &&
      sectorId !== "all" &&
      mongoose.Types.ObjectId.isValid(sectorId)
    ) {
      bizFilter.sectorId = new mongoose.Types.ObjectId(sectorId);
    }

    if (pincode) {
      bizFilter.servicePincodes = pincode;
    }

    const approvedBusinesses = await Business.find(bizFilter)
      .select("_id name slug address servicePincodes ratingAvg subscription")
      .lean();

    if (approvedBusinesses.length === 0) {
      return ok({ products: [] });
    }

    const bizIds = approvedBusinesses.map((b) => b._id);
    const bizMap = new Map(approvedBusinesses.map((b) => [b._id.toString(), b]));

    const prodFilter: Record<string, unknown> = {
      businessId: { $in: bizIds },
      isActive: true,
    };

    if (inStockOnly) {
      prodFilter.stockQty = { $gt: 0 };
    }

    if (q) {
      const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      prodFilter.$or = [
        { title: regex },
        { category: regex },
        { brand: regex },
        { description: regex },
      ];
    }

    const now = new Date();
    const campaignFilter: Record<string, unknown> = {
      businessId: { $in: bizIds },
      targetType: "product",
      status: "active",
      paymentStatus: "paid",
      startsAt: { $lte: now },
      endsAt: { $gt: now },
    };

    const [products, activeCampaigns] = await Promise.all([
      Product.find(prodFilter)
        .populate("sectorId", "name slug")
        .sort({ totalSold: -1, createdAt: -1 })
        .limit(60)
        .lean(),
      SponsoredCampaign.find(campaignFilter)
        .select("_id targetId targetPincodes businessId")
        .limit(30)
        .lean(),
    ]);

    const organicIdSet = new Set(products.map((p) => p._id.toString()));
    const missingBoostedIds = activeCampaigns
      .map((c) => c.targetId)
      .filter((id) => !organicIdSet.has(id.toString()));

    // Always enforce stockQty > 0 for boosted products (auto-suppress out-of-stock ads)
    const extraSponsoredProducts =
      missingBoostedIds.length > 0
        ? await Product.find({
            ...prodFilter,
            stockQty: { $gt: 0 },
            _id: { $in: missingBoostedIds },
          })
            .populate("sectorId", "name slug")
            .lean()
        : [];

    const serializeProduct = (p: (typeof products)[number]) => {
      const biz = bizMap.get(p.businessId.toString());
      const sector = p.sectorId as unknown as {
        _id?: { toString(): string };
        name?: string;
      } | null;

      return {
        id: p._id.toString(),
        title: p.title,
        slug: p.slug,
        sku: p.sku,
        category: p.category,
        brand: p.brand,
        description: p.description,
        price: p.price,
        compareAtPrice: p.compareAtPrice,
        taxRate: p.taxRate,
        stockQty: p.stockQty,
        unit: p.unit,
        imageUrl: p.imageUrl,
        warrantyMonths: p.warrantyMonths,
        shippingFee: p.shippingFee,
        totalSold: p.totalSold,
        ratingAvg: biz?.ratingAvg ?? 0,
        sector: sector
          ? {
              id: sector._id?.toString() ?? "",
              name: sector.name ?? "Sector",
            }
          : null,
        business: biz
          ? {
              id: biz._id.toString(),
              slug: biz.slug,
              name: biz.name,
              city: biz.address.city,
              state: biz.address.state,
              servicePincodes: biz.servicePincodes,
              partnerBadgeLabel: resolveBusinessPartnerBadge(biz),
            }
          : null,
      };
    };

    // Only allow in-stock products to hold sponsored slots
    const eligibleCampaigns = activeCampaigns.filter((c) => {
      const tid = c.targetId.toString();
      const prod =
        products.find((p) => p._id.toString() === tid) ||
        extraSponsoredProducts.find((p) => p._id.toString() === tid);
      return Boolean(prod && prod.stockQty > 0);
    });

    const ranked = pinSponsoredListings({
      organicItems: products.map(serializeProduct),
      extraSponsoredItems: extraSponsoredProducts.map(serializeProduct),
      campaigns: eligibleCampaigns,
      pincode,
    });

    return ok({ products: ranked });
  } catch (error) {
    return handleApiError(error);
  }
}
