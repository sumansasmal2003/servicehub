import { Suspense } from "react";
import type { Metadata } from "next";
import { getSiteUrl } from "@/lib/site-url";
import { PublicExploreClient } from "@/components/explore/PublicExploreClient";

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  title: "Explore Verified Local Services & Spare Parts",
  description:
    "Search KYC-verified home service professionals and genuine spare parts by pincode, sector, and warranty coverage — no sign-in required to browse.",
  alternates: {
    canonical: `${siteUrl}/explore`,
  },
  openGraph: {
    type: "website",
    url: `${siteUrl}/explore`,
    title: "Explore Verified Local Services & Spare Parts",
    description:
      "Browse KYC-verified businesses, transparent pricing, warranty-backed services, and in-stock hardware near your pincode.",
  },
};

export default function PublicExplorePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f5f6f2] font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          Loading verified directory...
        </div>
      }
    >
      <PublicExploreClient />
    </Suspense>
  );
}
