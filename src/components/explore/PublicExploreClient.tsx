"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Package,
  Search,
  ShieldCheck,
  Star,
  Store,
  Wrench,
} from "lucide-react";
import { LandingNavbar } from "@/components/landing/LandingNavbar";
import { LandingFooter } from "@/components/landing/LandingFooter";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";
import {
  SponsoredTrackerCard,
  trackSponsoredClick,
} from "@/components/marketplace/SponsoredTrackerCard";

interface PublicServiceItem {
  id: string;
  title: string;
  description: string;
  pricingType: "fixed" | "hourly" | "quote";
  basePrice: number;
  durationMins: number;
  warrantyDays: number;
  inclusions: string[];
  isSponsored?: boolean;
  sponsoredCampaignId?: string | null;
  sector: { id: string; name: string } | null;
  business: {
    id: string;
    slug: string;
    name: string;
    city: string;
    state: string;
    ratingAvg: number;
    ratingCount: number;
    partnerBadgeLabel?: string;
  } | null;
}

interface PublicProductItem {
  id: string;
  title: string;
  description: string;
  category: string;
  price: number;
  compareAtPrice: number;
  taxRate: number;
  stockQty: number;
  unit: string;
  imageUrl: string;
  warrantyMonths: number;
  shippingFee: number;
  isSponsored?: boolean;
  sponsoredCampaignId?: string | null;
  sector: { id: string; name: string } | null;
  business: {
    id: string;
    slug?: string;
    name: string;
    city: string;
    state: string;
    partnerBadgeLabel?: string;
  } | null;
}

const PRICING_FILTERS: DropdownOption[] = [
  { value: "all", label: "All Pricing Types" },
  { value: "fixed", label: "Fixed Price" },
  { value: "hourly", label: "Hourly Rate" },
  { value: "quote", label: "Quote / Inspection" },
];

export function PublicExploreClient() {
  const searchParams = useSearchParams();

  const initialTab =
    searchParams.get("tab") === "products" ? "products" : "services";
  const [tab, setTab] = useState<"services" | "products">(initialTab);

  const [sectorOptions, setSectorOptions] = useState<DropdownOption[]>([
    { value: "all", label: "All Sectors" },
  ]);
  const [q, setQ] = useState(searchParams.get("q") || "");
  const [sectorId, setSectorId] = useState(
    searchParams.get("sectorId") || "all"
  );
  const [pincode, setPincode] = useState(searchParams.get("pincode") || "");
  const [pricingType, setPricingType] = useState("all");
  const [warrantyOnly, setWarrantyOnly] = useState(false);

  const [services, setServices] = useState<PublicServiceItem[]>([]);
  const [products, setProducts] = useState<PublicProductItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadSectors() {
      try {
        const res = await fetch("/api/v1/sectors");
        const json = await res.json();
        if (active && res.ok && json.success) {
          setSectorOptions([
            { value: "all", label: "All Sectors" },
            ...json.data.sectors.map((s: { id: string; name: string }) => ({
              value: s.id,
              label: s.name,
            })),
          ]);
        }
      } catch {
        // non-blocking
      }
    }
    loadSectors();
    return () => {
      active = false;
    };
  }, []);

  const fetchCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (sectorId !== "all") params.set("sectorId", sectorId);
      if (pincode.trim()) params.set("pincode", pincode.trim());

      if (tab === "services") {
        if (pricingType !== "all") params.set("pricingType", pricingType);
        if (warrantyOnly) params.set("warrantyOnly", "true");
        const res = await fetch(
          `/api/v1/marketplace/services?${params.toString()}`,
          { cache: "no-store" }
        );
        const json = await res.json();
        if (res.ok && json.success) {
          setServices(json.data.services || []);
        }
      } else {
        const res = await fetch(
          `/api/v1/marketplace/products?${params.toString()}`,
          { cache: "no-store" }
        );
        const json = await res.json();
        if (res.ok && json.success) {
          setProducts(json.data.products || []);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [tab, q, sectorId, pincode, pricingType, warrantyOnly]);

  useEffect(() => {
    const timer = setTimeout(fetchCatalog, 250);
    return () => clearTimeout(timer);
  }, [fetchCatalog]);

  const resultCount = tab === "services" ? services.length : products.length;

  return (
    <div className="min-h-screen bg-[#f5f6f2] text-zinc-950">
      <LandingNavbar />

      <main className="mx-auto max-w-7xl px-5 py-10 sm:px-8">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-[#09090b] pb-6">
          <div>
            <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
              PUBLIC VERIFIED DIRECTORY
            </span>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-zinc-950 sm:text-4xl">
              Explore KYC-Verified Pros &amp; Local Stores
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-zinc-600">
              Browse transparent service rates, warranty-backed visits, and
              in-stock hardware near your pincode. Visit any business&apos;s
              direct storefront to book or order.
            </p>
          </div>

          {/* Services vs Products Switcher */}
          <div className="inline-flex border-2 border-[#09090b] bg-white p-1">
            <button
              type="button"
              onClick={() => setTab("services")}
              className={`inline-flex items-center gap-1.5 px-4 py-2 font-mono text-xs font-extrabold uppercase transition-colors ${
                tab === "services"
                  ? "bg-[#09090b] text-[#b3fc00]"
                  : "text-zinc-700 hover:bg-[#f7ffe6]"
              }`}
            >
              <Wrench className="h-3.5 w-3.5" />
              Services
            </button>
            <button
              type="button"
              onClick={() => setTab("products")}
              className={`inline-flex items-center gap-1.5 px-4 py-2 font-mono text-xs font-extrabold uppercase transition-colors ${
                tab === "products"
                  ? "bg-[#09090b] text-[#b3fc00]"
                  : "text-zinc-700 hover:bg-[#f7ffe6]"
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              Products
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-6 space-y-3 border-2 border-[#09090b] bg-white p-4 shadow-[5px_5px_0px_#09090b]">
          <div
            className={`grid gap-3 ${
              tab === "services"
                ? "sm:grid-cols-2 lg:grid-cols-4"
                : "sm:grid-cols-3"
            }`}
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={
                  tab === "services"
                    ? "Search AC repair, painting, wiring..."
                    : "Search stabilizers, paints, filters..."
                }
                className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
            </div>

            <AnimatedDropdown
              options={sectorOptions}
              value={sectorId}
              onChange={setSectorId}
            />

            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#486500]" />
              <input
                type="text"
                value={pincode}
                onChange={(e) =>
                  setPincode(e.target.value.replace(/\s+/g, "").slice(0, 10))
                }
                placeholder="Filter by pincode (e.g. 721301)"
                className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 font-mono text-xs text-zinc-950 placeholder:font-sans placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
            </div>

            {tab === "services" && (
              <AnimatedDropdown
                options={PRICING_FILTERS}
                value={pricingType}
                onChange={setPricingType}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-3">
            {tab === "services" ? (
              <button
                type="button"
                onClick={() => setWarrantyOnly((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 border px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase tracking-wider transition-colors ${
                  warrantyOnly
                    ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                    : "border-zinc-300 bg-[#f5f6f2] text-zinc-700 hover:border-[#09090b] hover:bg-[#f7ffe6]"
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {warrantyOnly
                  ? "Warranty-Backed Only"
                  : "Filter: Warranty Included"}
              </button>
            ) : (
              <span className="font-mono text-[10px] font-bold uppercase text-zinc-500">
                Showing in-stock products from KYC-approved sellers
              </span>
            )}

            <span className="font-mono text-[11px] font-extrabold uppercase text-zinc-700">
              {resultCount} {tab === "services" ? "service" : "product"}
              {resultCount === 1 ? "" : "s"} found
            </span>
          </div>
        </div>

        {/* Results Grid */}
        <div className="mt-8">
          {loading ? (
            <div className="flex items-center justify-center py-24 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
              Searching verified businesses...
            </div>
          ) : resultCount === 0 ? (
            <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
              <Search className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
              <p className="text-sm font-extrabold text-zinc-950">
                No matching verified {tab} found
              </p>
              <p className="mt-1 text-xs text-zinc-600">
                Try clearing your pincode or sector filter to explore nearby
                businesses.
              </p>
            </div>
          ) : tab === "services" ? (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {services.map((svc) => {
                const storeHref = svc.business?.slug
                  ? `/store/${svc.business.slug}#services`
                  : "/customer";
                return (
                  <SponsoredTrackerCard
                    key={svc.id}
                    campaignId={svc.isSponsored ? svc.sponsoredCampaignId : null}
                    className={`flex flex-col justify-between bg-white transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 ${
                      svc.isSponsored
                        ? "border-2 border-[#09090b] shadow-[4px_4px_0px_#b3fc00] hover:shadow-[6px_6px_0px_#b3fc00]"
                        : "border border-[#09090b] hover:shadow-[5px_5px_0px_#09090b]"
                    }`}
                  >
                    <div className="p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {svc.isSponsored && (
                            <span className="border border-[#09090b] bg-[#b3fc00] px-2 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider text-[#09090b]">
                              SPONSORED
                            </span>
                          )}
                          <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#121900]">
                            {svc.sector?.name || "Service"}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {svc.business?.partnerBadgeLabel && (
                            <span className="border border-[#09090b] bg-[#b3fc00] px-2 py-0.5 font-mono text-[9px] font-black uppercase text-[#09090b]">
                              {svc.business.partnerBadgeLabel}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-[#b3fc00]">
                            <CheckCircle2 className="h-3 w-3" />
                            KYC
                          </span>
                        </div>
                      </div>

                      <h2 className="mt-3.5 text-base font-extrabold text-zinc-950">
                        {svc.title}
                      </h2>

                      {svc.business && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                          <Link
                            href={`/store/${svc.business.slug}`}
                            onClick={() =>
                              svc.isSponsored &&
                              trackSponsoredClick(svc.sponsoredCampaignId)
                            }
                            className="flex items-center gap-1.5 font-semibold text-zinc-700 hover:text-[#09090b] hover:underline"
                          >
                            <Building2 className="h-3.5 w-3.5 text-[#486500]" />
                            {svc.business.name} · {svc.business.city}
                          </Link>
                          {svc.business.ratingCount > 0 && (
                            <span className="inline-flex items-center gap-1 border border-amber-600 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-amber-900">
                              <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                              {svc.business.ratingAvg.toFixed(1)}
                            </span>
                          )}
                        </div>
                      )}

                      {svc.description && (
                        <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-zinc-600">
                          {svc.description}
                        </p>
                      )}

                      <div className="mt-3.5 flex flex-wrap gap-2 border border-zinc-200 bg-[#f5f6f2] px-3 py-2 font-mono text-[11px] font-semibold text-zinc-700">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-[#486500]" />
                          {svc.durationMins} mins
                        </span>
                        {svc.warrantyDays > 0 && (
                          <span className="inline-flex items-center gap-1 border border-[#09090b] bg-[#f7ffe6] px-1.5 py-0.5 text-[10px] font-extrabold text-[#121900]">
                            <ShieldCheck className="h-3 w-3 text-[#486500]" />
                            {svc.warrantyDays}d Warranty
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-zinc-200 bg-[#f5f6f2] px-5 py-3.5">
                      <div>
                        <p className="font-mono text-lg font-extrabold text-zinc-950">
                          {svc.pricingType === "quote"
                            ? "QUOTE"
                            : `₹${svc.basePrice.toLocaleString("en-IN")}`}
                        </p>
                        <p className="font-mono text-[10px] font-bold uppercase text-zinc-500">
                          {svc.pricingType}
                        </p>
                      </div>

                      <Link
                        href={storeHref}
                        onClick={() =>
                          svc.isSponsored &&
                          trackSponsoredClick(svc.sponsoredCampaignId)
                        }
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300]"
                      >
                        <Store className="h-3.5 w-3.5" />
                        Visit &amp; Book
                      </Link>
                    </div>
                  </SponsoredTrackerCard>
                );
              })}
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((prod) => {
                const storeHref = prod.business?.slug
                  ? `/store/${prod.business.slug}#products`
                  : "/customer/products";
                const hasDiscount =
                  prod.compareAtPrice > 0 && prod.compareAtPrice > prod.price;

                return (
                  <SponsoredTrackerCard
                    key={prod.id}
                    campaignId={
                      prod.isSponsored ? prod.sponsoredCampaignId : null
                    }
                    className={`flex flex-col justify-between overflow-hidden bg-white transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 ${
                      prod.isSponsored
                        ? "border-2 border-[#09090b] shadow-[4px_4px_0px_#b3fc00] hover:shadow-[6px_6px_0px_#b3fc00]"
                        : "border border-[#09090b] hover:shadow-[5px_5px_0px_#09090b]"
                    }`}
                  >
                    <div>
                      {prod.imageUrl ? (
                        <div className="h-44 w-full overflow-hidden border-b border-[#09090b] bg-zinc-100">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={prod.imageUrl}
                            alt={prod.title}
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ) : (
                        <div className="flex h-32 items-center justify-center border-b border-zinc-200 bg-[#f5f6f2] text-zinc-400">
                          <Package className="h-10 w-10" />
                        </div>
                      )}

                      <div className="p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {prod.isSponsored && (
                              <span className="border border-[#09090b] bg-[#b3fc00] px-2 py-0.5 font-mono text-[9px] font-black uppercase text-[#09090b]">
                                SPONSORED
                              </span>
                            )}
                            <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#121900]">
                              {prod.sector?.name || prod.category || "Hardware"}
                            </span>
                            {prod.business?.partnerBadgeLabel && (
                              <span className="border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-[#b3fc00]">
                                {prod.business.partnerBadgeLabel}
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[10px] font-bold text-[#364c00]">
                            {prod.stockQty} IN STOCK
                          </span>
                        </div>

                        <h2 className="mt-3 text-base font-extrabold text-zinc-950">
                          {prod.title}
                        </h2>

                        {prod.business && (
                          <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-zinc-600">
                            <Building2 className="h-3.5 w-3.5 text-[#486500]" />
                            {prod.business.name} · {prod.business.city}
                          </p>
                        )}

                        {prod.description && (
                          <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-zinc-600">
                            {prod.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-zinc-200 bg-[#f5f6f2] px-5 py-3.5">
                      <div>
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-mono text-lg font-extrabold text-zinc-950">
                            ₹{prod.price.toLocaleString("en-IN")}
                          </span>
                          {hasDiscount && (
                            <span className="font-mono text-xs text-zinc-400 line-through">
                              ₹{prod.compareAtPrice.toLocaleString("en-IN")}
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[10px] uppercase text-zinc-500">
                          +{prod.taxRate}% GST / {prod.unit}
                        </p>
                      </div>

                      <Link
                        href={storeHref}
                        onClick={() =>
                          prod.isSponsored &&
                          trackSponsoredClick(prod.sponsoredCampaignId)
                        }
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                      >
                        Shop Store
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </SponsoredTrackerCard>
                );
              })}
            </div>
          )}
        </div>
      </main>

      <LandingFooter />
    </div>
  );
}
