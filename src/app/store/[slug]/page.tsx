import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { connectDB } from "@/lib/db";
import { getSiteUrl } from "@/lib/site-url";
import { Business } from "@/models/Business";
import { Product } from "@/models/Product";
import { Service } from "@/models/Service";
import "@/models/Sector";
import { PublicStorefrontClient } from "@/components/store/PublicStorefrontClient";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  await connection();
  const { slug } = await params;
  const cleanSlug = (slug || "").trim().toLowerCase();
  const siteUrl = getSiteUrl();
  const canonicalUrl = `${siteUrl}/store/${encodeURIComponent(cleanSlug)}`;

  try {
    await connectDB();
    const business = await Business.findOne({
      slug: cleanSlug,
      isActive: true,
      "kyc.status": "approved",
    })
      .populate("sectorId", "name")
      .select("name description address servicePincodes ratingAvg ratingCount sectorId")
      .lean();

    if (!business) {
      return {
        title: "Storefront Unavailable",
        robots: { index: false, follow: false },
      };
    }

    const sector = business.sectorId as unknown as { name?: string } | null;
    const city = business.address?.city || "";
    const state = business.address?.state || "";
    const locationText = [city, state].filter(Boolean).join(", ");
    const title = city
      ? `${business.name} in ${city} — Services & Online Store`
      : `${business.name} — Services & Online Store`;
    const description =
      business.description ||
      `Book KYC-verified ${
        sector?.name || "local"
      } services and order genuine products directly from ${business.name}${
        locationText ? ` in ${locationText}` : ""
      } with OTP protection and GST invoices.`;

    return {
      title,
      description,
      keywords: [
        business.name,
        sector?.name || "Home Services",
        city,
        ...(business.servicePincodes || []).slice(0, 6),
      ].filter(Boolean),
      alternates: {
        canonical: canonicalUrl,
      },
      openGraph: {
        type: "website",
        locale: "en_IN",
        url: canonicalUrl,
        title,
        description,
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
      },
    };
  } catch {
    return { title: "Business Storefront" };
  }
}

async function buildStorefrontJsonLd(slug: string) {
  try {
    await connectDB();
    const business = await Business.findOne({
      slug: slug.trim().toLowerCase(),
      isActive: true,
      "kyc.status": "approved",
    })
      .populate("sectorId", "name")
      .lean();

    if (!business) return null;

    const [services, products] = await Promise.all([
      Service.find({ businessId: business._id, isActive: true })
        .select("title description basePrice pricingType")
        .limit(12)
        .lean(),
      Product.find({
        businessId: business._id,
        isActive: true,
        stockQty: { $gt: 0 },
      })
        .select("title description price imageUrl")
        .limit(12)
        .lean(),
    ]);

    const siteUrl = getSiteUrl();
    const storeUrl = `${siteUrl}/store/${encodeURIComponent(business.slug)}`;
    const sector = business.sectorId as unknown as { name?: string } | null;

    const offerItems = [
      ...services.map((s) => ({
        "@type": "Offer",
        itemOffered: {
          "@type": "Service",
          name: s.title,
          description: s.description || undefined,
        },
        ...(s.pricingType !== "quote" && s.basePrice > 0
          ? { price: s.basePrice, priceCurrency: "INR" }
          : {}),
      })),
      ...products.map((p) => ({
        "@type": "Offer",
        availability: "https://schema.org/InStock",
        price: p.price,
        priceCurrency: "INR",
        itemOffered: {
          "@type": "Product",
          name: p.title,
          description: p.description || undefined,
          image: p.imageUrl || undefined,
        },
      })),
    ];

    const jsonLd: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      name: business.name,
      description:
        business.description ||
        `KYC-verified ${sector?.name || "service"} provider in ${business.address.city}`,
      url: storeUrl,
      telephone: business.contactPhone || undefined,
      email: business.contactEmail || undefined,
      image: business.logoUrl || `${storeUrl}/opengraph-image`,
      address: {
        "@type": "PostalAddress",
        streetAddress: [business.address.line1, business.address.line2]
          .filter(Boolean)
          .join(", "),
        addressLocality: business.address.city,
        addressRegion: business.address.state,
        postalCode: business.address.pincode,
        addressCountry: "IN",
      },
      ...(business.servicePincodes?.length
        ? { areaServed: business.servicePincodes.slice(0, 30) }
        : {}),
      ...(business.ratingCount > 0 && business.ratingAvg > 0
        ? {
            aggregateRating: {
              "@type": "AggregateRating",
              ratingValue: Number(business.ratingAvg.toFixed(1)),
              reviewCount: business.ratingCount,
              bestRating: 5,
              worstRating: 1,
            },
          }
        : {}),
      ...(offerItems.length > 0
        ? {
            hasOfferCatalog: {
              "@type": "OfferCatalog",
              name: `${business.name} Services & Products`,
              itemListElement: offerItems,
            },
          }
        : {}),
    };

    return jsonLd;
  } catch {
    return null;
  }
}

async function StorefrontContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const jsonLd = await buildStorefrontJsonLd(slug);

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
          }}
        />
      )}
      <PublicStorefrontClient slug={slug} />
    </>
  );
}

export default function PublicBusinessStorefrontPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f5f6f2] font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          Loading business storefront...
        </div>
      }
    >
      <StorefrontContent params={params} />
    </Suspense>
  );
}
