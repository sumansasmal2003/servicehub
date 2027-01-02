import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { resolveBusinessPartnerBadge } from "@/lib/sponsored-tracking";
import { fail, handleApiError } from "@/lib/api-response";
import { Business } from "@/models/Business";
import { Product } from "@/models/Product";
import { Review } from "@/models/Review";
import { Service } from "@/models/Service";
import { User } from "@/models/User";
import "@/models/Sector";

type RawRecord = Record<string, unknown>;

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    await connectDB();

    const { slug } = await context.params;
    const cleanSlug = (slug || "").trim().toLowerCase();

    if (!cleanSlug) {
      return fail("Invalid storefront URL.", 400);
    }

    const business = await Business.findOne({
      slug: cleanSlug,
      isActive: true,
      "kyc.status": "approved",
    })
      .populate("sectorId", "name slug")
      .lean();

    if (!business) {
      return fail(
        "This business website is unavailable or pending verification.",
        404
      );
    }

    const [servicesRaw, productsRaw, reviewsRaw, session] = await Promise.all([
      Service.find({ businessId: business._id, isActive: true })
        .sort({ totalBookings: -1, createdAt: -1 })
        .lean(),
      Product.find({ businessId: business._id, isActive: true })
        .sort({ totalSold: -1, createdAt: -1 })
        .lean(),
      Review.find({ businessId: business._id, status: "published" })
        .populate("customerId", "name")
        .sort({ createdAt: -1 })
        .limit(12)
        .lean(),
      getSession(),
    ]);

    let viewer: {
      authenticated: boolean;
      role: string | null;
      name: string;
      email: string;
      phone: string;
    } = {
      authenticated: false,
      role: null,
      name: "",
      email: "",
      phone: "",
    };

    if (session) {
      const viewerUser = await User.findById(session.userId)
        .select("name email phone role status")
        .lean();
      if (viewerUser && viewerUser.status === "active") {
        viewer = {
          authenticated: true,
          role: viewerUser.role,
          name: viewerUser.name || "",
          email: viewerUser.email || "",
          phone: viewerUser.phone || "",
        };
      }
    }

    const sector = business.sectorId as unknown as {
      _id?: { toString(): string };
      name?: string;
      slug?: string;
    } | null;

    const services = servicesRaw.map((raw) => {
      const s = raw as unknown as RawRecord;
      return {
        id: String(s._id ?? ""),
        title: String(s.title ?? s.name ?? "Service"),
        description: String(s.description ?? ""),
        category: String(
          s.subCategory ?? s.category ?? sector?.name ?? "Service"
        ),
        pricingType: String(s.pricingType ?? "fixed"),
        price: Number(s.basePrice ?? s.price ?? 0),
        taxRate: business.taxConfig?.isGstRegistered
          ? Number(s.taxRate ?? business.taxConfig?.defaultTaxRate ?? 18)
          : 0,
        durationMinutes: Number(
          s.durationMins ?? s.durationMinutes ?? s.estimatedDurationMinutes ?? 60
        ),
        warrantyDays: Number(s.warrantyDays ?? 0),
      };
    });

    const products = productsRaw.map((raw) => {
      const p = raw as unknown as RawRecord;
      const images = Array.isArray(p.images) ? p.images : [];
      return {
        id: String(p._id ?? ""),
        title: String(p.title ?? "Product"),
        sku: String(p.sku ?? ""),
        category: String(p.category ?? "General"),
        description: String(p.description ?? ""),
        price: Number(p.price ?? 0),
        compareAtPrice: Number(p.compareAtPrice ?? 0),
        taxRate: Number(p.taxRate ?? 0),
        shippingFee: Number(p.shippingFee ?? 0),
        stockQty: Number(p.stockQty ?? 0),
        unit: String(p.unit ?? "piece"),
        warrantyMonths: Number(p.warrantyMonths ?? 0),
        imageUrl: String(p.imageUrl ?? images[0] ?? ""),
      };
    });

    const reviews = reviewsRaw.map((raw) => {
      const r = raw as unknown as RawRecord;
      const cust = r.customerId as { name?: string } | null;
      return {
        id: String(r._id ?? ""),
        customerName: cust?.name || "Verified Customer",
        rating: Number(r.businessRating ?? r.rating ?? 5),
        tags: Array.isArray(r.tags) ? r.tags.map(String) : [],
        comment: String(r.comment ?? ""),
        businessReply: String(r.businessReply ?? ""),
        createdAt: r.createdAt
          ? new Date(r.createdAt as string | Date).toISOString()
          : new Date().toISOString(),
      };
    });

    return NextResponse.json(
      {
        success: true,
        data: {
          business: {
            id: business._id.toString(),
            slug: business.slug,
            name: business.name,
            description: business.description,
            logoUrl: business.logoUrl,
            contactEmail: business.contactEmail,
            contactPhone: business.contactPhone,
            website: business.website,
            address: business.address,
            servicePincodes: business.servicePincodes || [],
            ratingAvg: business.ratingAvg || 0,
            ratingCount: business.ratingCount || 0,
            isGstRegistered: Boolean(business.taxConfig?.isGstRegistered),
            partnerBadgeLabel: resolveBusinessPartnerBadge(business),
            sector: sector
              ? {
                  id: sector._id?.toString() ?? "",
                  name: sector.name ?? "Services",
                  slug: sector.slug ?? "",
                }
              : null,
          },
          services,
          products,
          reviews,
          viewer,
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
