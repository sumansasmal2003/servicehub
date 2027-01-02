import type { MetadataRoute } from "next";
import { connectDB } from "@/lib/db";
import { getSiteUrl } from "@/lib/site-url";
import { Business } from "@/models/Business";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const now = new Date();

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: `${siteUrl}/`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${siteUrl}/explore`,
      lastModified: now,
      changeFrequency: "hourly",
      priority: 0.9,
    },
  ];

  try {
    await connectDB();
    const businesses = await Business.find({
      isActive: true,
      "kyc.status": "approved",
      slug: { $exists: true, $ne: "" },
    })
      .select("slug updatedAt")
      .sort({ updatedAt: -1 })
      .limit(5000)
      .lean();

    const storeEntries: MetadataRoute.Sitemap = businesses.map((biz) => ({
      url: `${siteUrl}/store/${encodeURIComponent(biz.slug)}`,
      lastModified: biz.updatedAt ? new Date(biz.updatedAt) : now,
      changeFrequency: "daily",
      priority: 0.85,
    }));

    return [...staticEntries, ...storeEntries];
  } catch (err) {
    console.warn("[SITEMAP_DB_FALLBACK]", err);
    return staticEntries;
  }
}
