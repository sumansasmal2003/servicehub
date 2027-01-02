import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/site-url";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/explore", "/store/"],
        disallow: [
          "/admin",
          "/business",
          "/customer",
          "/technician",
          "/delivery",
          "/api/",
          "/login",
          "/register",
          "/verify-otp",
        ],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
