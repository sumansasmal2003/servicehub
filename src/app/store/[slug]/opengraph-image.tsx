import { ImageResponse } from "next/og";
import { connectDB } from "@/lib/db";
import { resolveBusinessPartnerBadge } from "@/lib/sponsored-tracking";
import { Business } from "@/models/Business";
import { Product } from "@/models/Product";
import { Service } from "@/models/Service";
import "@/models/Sector";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "ServiceHub Verified Business Storefront";


export default async function StorefrontOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const cleanSlug = (slug || "").trim().toLowerCase();

  let name = "Verified Local Business";
  let sectorName = "HOME SERVICES & PARTS";
  let location = "India";
  let ratingText = "KYC VERIFIED";
  let partnerBadge = "";
  let servicesCount = 0;
  let productsCount = 0;

  try {
    await connectDB();
    const business = await Business.findOne({
      slug: cleanSlug,
      isActive: true,
      "kyc.status": "approved",
    })
      .populate("sectorId", "name")
      .select("name address ratingAvg ratingCount sectorId subscription")
      .lean();

    if (business) {
      name = business.name;
      const sector = business.sectorId as unknown as { name?: string } | null;
      sectorName = (sector?.name || "VERIFIED SERVICES").toUpperCase();
      location = [business.address?.city, business.address?.state]
        .filter(Boolean)
        .join(", ");
      partnerBadge = resolveBusinessPartnerBadge(business);

      if (business.ratingCount > 0 && business.ratingAvg > 0) {
        ratingText = `★ ${business.ratingAvg.toFixed(1)} (${business.ratingCount} REVIEWS)`;
      }

      const [svcCount, prodCount] = await Promise.all([
        Service.countDocuments({ businessId: business._id, isActive: true }),
        Product.countDocuments({
          businessId: business._id,
          isActive: true,
          stockQty: { $gt: 0 },
        }),
      ]);
      servicesCount = svcCount;
      productsCount = prodCount;
    }
  } catch {
    // Render clean default card if DB is unreachable
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#09090b",
          color: "#ffffff",
          padding: "56px 64px",
          borderTop: "14px solid #b3fc00",
          fontFamily: "sans-serif",
        }}
      >
        {/* Top Badges */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", gap: "14px", alignItems: "center" }}>
            <div
              style={{
                backgroundColor: "#b3fc00",
                color: "#09090b",
                padding: "8px 18px",
                fontSize: "18px",
                fontWeight: 900,
                letterSpacing: "2px",
              }}
            >
              KYC VERIFIED
            </div>
            {partnerBadge ? (
              <div
                style={{
                  border: "2px solid #b3fc00",
                  color: "#b3fc00",
                  padding: "6px 16px",
                  fontSize: "18px",
                  fontWeight: 800,
                  letterSpacing: "1.5px",
                }}
              >
                {partnerBadge}
              </div>
            ) : null}
          </div>

          <div
            style={{
              fontSize: "20px",
              fontWeight: 800,
              color: "#a1a1aa",
              letterSpacing: "2px",
            }}
          >
            SERVICEHUB
          </div>
        </div>

        {/* Center Title */}
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div
            style={{
              fontSize: "22px",
              fontWeight: 800,
              color: "#b3fc00",
              letterSpacing: "2.5px",
            }}
          >
            {sectorName} · {location.toUpperCase()}
          </div>
          <div
            style={{
              fontSize: name.length > 28 ? "56px" : "68px",
              fontWeight: 900,
              lineHeight: 1.08,
              color: "#ffffff",
            }}
          >
            {name}
          </div>
          <div style={{ fontSize: "24px", color: "#d4d4d8", fontWeight: 500 }}>
            Book certified technicians &amp; shop genuine parts with OTP
            protection and GST invoices.
          </div>
        </div>

        {/* Bottom Stats Bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "2px solid #27272a",
            paddingTop: "24px",
          }}
        >
          <div style={{ display: "flex", gap: "36px", fontSize: "22px" }}>
            <div style={{ display: "flex", gap: "8px", fontWeight: 800 }}>
              <span style={{ color: "#b3fc00" }}>{servicesCount}</span>
              <span style={{ color: "#a1a1aa" }}>SERVICES</span>
            </div>
            <div style={{ display: "flex", gap: "8px", fontWeight: 800 }}>
              <span style={{ color: "#b3fc00" }}>{productsCount}</span>
              <span style={{ color: "#a1a1aa" }}>PRODUCTS</span>
            </div>
            <div style={{ color: "#fde047", fontWeight: 800 }}>
              {ratingText}
            </div>
          </div>

          <div
            style={{
              fontSize: "20px",
              fontWeight: 700,
              color: "#b3fc00",
            }}
          >
            /store/{cleanSlug}
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
