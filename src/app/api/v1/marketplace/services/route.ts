import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { ok, handleApiError } from "@/lib/api-response";
import { Business } from "@/models/Business";
import { Service } from "@/models/Service";
import "@/models/Sector";

export async function GET(request: Request) {
  try {
    await connectDB();

    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim();
    const sectorId = (searchParams.get("sectorId") || "").trim();
    const pincode = (searchParams.get("pincode") || "").trim();
    const pricingType = (searchParams.get("pricingType") || "").trim();
    const warrantyOnly = searchParams.get("warrantyOnly") === "true";

    // Step 1: Find KYC-approved, active businesses matching optional sector/pincode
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
      .select(
        "_id name slug address servicePincodes ratingAvg ratingCount taxConfig"
      )
      .lean();

    if (approvedBusinesses.length === 0) {
      return ok({ services: [] });
    }

    const bizMap = new Map(
      approvedBusinesses.map((b) => [b._id.toString(), b])
    );

    // Step 2: Query active services belonging to those approved businesses
    const svcFilter: Record<string, unknown> = {
      businessId: { $in: approvedBusinesses.map((b) => b._id) },
      isActive: true,
    };

    if (
      pricingType === "fixed" ||
      pricingType === "hourly" ||
      pricingType === "quote"
    ) {
      svcFilter.pricingType = pricingType;
    }

    if (warrantyOnly) {
      svcFilter.warrantyDays = { $gt: 0 };
    }

    if (q) {
      const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      svcFilter.$or = [
        { title: regex },
        { subCategory: regex },
        { description: regex },
      ];
    }

    const services = await Service.find(svcFilter)
      .populate("sectorId", "name slug")
      .sort({ totalBookings: -1, createdAt: -1 })
      .limit(50)
      .lean();

    return ok({
      services: services.map((s) => {
        const biz = bizMap.get(s.businessId.toString());
        const sector = s.sectorId as unknown as {
          _id?: { toString(): string };
          name?: string;
          slug?: string;
        } | null;

        return {
          id: s._id.toString(),
          title: s.title,
          slug: s.slug,
          subCategory: s.subCategory,
          description: s.description,
          pricingType: s.pricingType,
          basePrice: s.basePrice,
          durationMins: s.durationMins,
          warrantyDays: s.warrantyDays,
          inclusions: s.inclusions,
          exclusions: s.exclusions,
          totalBookings: s.totalBookings,
          sector: sector
            ? {
                id: sector._id?.toString() ?? "",
                name: sector.name ?? "Service",
                slug: sector.slug ?? "",
              }
            : null,
          business: biz
            ? {
                id: biz._id.toString(),
                name: biz.name,
                slug: biz.slug,
                city: biz.address.city,
                state: biz.address.state,
                servicePincodes: biz.servicePincodes,
                ratingAvg: biz.ratingAvg,
                ratingCount: biz.ratingCount,
                isGstRegistered: biz.taxConfig?.isGstRegistered ?? false,
                defaultTaxRate: biz.taxConfig?.defaultTaxRate ?? 0,
              }
            : null,
        };
      }),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
