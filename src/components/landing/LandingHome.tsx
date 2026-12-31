"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Bike,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Globe,
  KeyRound,
  Lock,
  MapPin,
  Package,
  Paintbrush,
  Plug,
  Radar,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
  User,
  Wallet,
  Wind,
  Wrench,
} from "lucide-react";
import { LandingNavbar } from "./LandingNavbar";
import { LandingFooter } from "./LandingFooter";

type SubCategoryEntry =
  | string
  | {
      _id?: string;
      id?: string;
      name?: string;
      title?: string;
      slug?: string;
    };

interface SectorItem {
  id: string;
  name: string;
  slug: string;
  description?: string;
  subCategories?: SubCategoryEntry[];
}

type EcosystemRoleKey = "customer" | "business" | "technician" | "delivery";

function getSubCategoryLabel(sub: SubCategoryEntry): string {
  if (typeof sub === "string") return sub;
  return sub.name || sub.title || sub.slug || "";
}

function getSubCategoryKey(
  sectorId: string,
  sub: SubCategoryEntry,
  index: number
): string {
  if (typeof sub === "string") return `${sectorId}-${sub}-${index}`;
  const identifier =
    sub._id || sub.id || sub.slug || sub.name || sub.title || "item";
  return `${sectorId}-${identifier}-${index}`;
}

const ROTATING_SERVICES = [
  "AC Servicing & Repair",
  "Home & Office Painting",
  "Electrical Diagnostics",
  "Plumbing & Fixtures",
  "Genuine Parts Delivery",
];

const FALLBACK_SECTORS: SectorItem[] = [
  {
    id: "ac-repair",
    name: "AC & Cooling",
    slug: "ac-repair",
    description:
      "Foam-jet servicing, gas refilling, PCB repair, and split/window installations.",
    subCategories: ["Split AC Service", "Gas Refill", "Installation"],
  },
  {
    id: "painting",
    name: "Interior & Exterior Painting",
    slug: "painting",
    description:
      "Site inspection, itemized wall-putty & emulsion quotes, and dust-free execution.",
    subCategories: ["Full Home", "Waterproofing", "Texture"],
  },
  {
    id: "electrical",
    name: "Electrical & Wiring",
    slug: "electrical",
    description:
      "MCB & switchgear upgrades, inverter setup, lighting, and fault troubleshooting.",
    subCategories: ["Wiring", "Inverter Setup", "Appliance Points"],
  },
  {
    id: "plumbing",
    name: "Plumbing & Sanitary",
    slug: "plumbing",
    description:
      "Leak detection, motor & tank fittings, bathroom fixtures, and pipeline repair.",
    subCategories: ["Leak Repair", "Motor Fitting", "Bath Fixtures"],
  },
  {
    id: "cleaning",
    name: "Deep Cleaning",
    slug: "cleaning",
    description:
      "Kitchen degreasing, bathroom sanitization, sofa shampooing, and move-in cleans.",
    subCategories: ["Full Home", "Kitchen", "Sofa & Carpet"],
  },
  {
    id: "parts",
    name: "Genuine Parts & Hardware",
    slug: "parts",
    description:
      "Order stabilizers, filters, paints, and spares directly from KYC-verified sellers.",
    subCategories: ["Stabilizers", "Filters", "Paints & Tools"],
  },
];

function getSectorIcon(slugOrName: string) {
  const key = slugOrName.toLowerCase();
  if (key.includes("ac") || key.includes("cool") || key.includes("hvac")) {
    return Wind;
  }
  if (key.includes("paint") || key.includes("decor")) return Paintbrush;
  if (key.includes("electr") || key.includes("wire") || key.includes("power")) {
    return Plug;
  }
  if (key.includes("clean") || key.includes("sanit")) return Sparkles;
  if (key.includes("part") || key.includes("product") || key.includes("store")) {
    return Package;
  }
  return Wrench;
}

const TRUST_PILLARS = [
  {
    icon: ShieldCheck,
    code: "01",
    title: "100% KYC-Verified Providers",
    desc: "Every business passes PAN, GST & license verification before going live.",
  },
  {
    icon: Lock,
    code: "02",
    title: "Quote-Gated Service Bookings",
    desc: "Custom quote-based jobs stay locked until you approve the itemized PDF quote.",
  },
  {
    icon: KeyRound,
    code: "03",
    title: "Start, Completion & Delivery OTPs",
    desc: "Every technician visit and doorstep drop requires your private 4-digit OTP.",
  },
  {
    icon: BookOpen,
    code: "04",
    title: "Audited Ledger & Auto GST PDFs",
    desc: "Every booking, order, fee, and payout is tracked with downloadable invoices.",
  },
];

const PLATFORM_CAPABILITIES = [
  {
    icon: Globe,
    tag: "INCLUDED FREE",
    title: "Free Business Website (/store/your-brand)",
    description:
      "Every approved business gets a dedicated, SEO-ready public storefront URL to showcase services, products, and reviews. Outside customers authenticate inline and auto-sync directly into your CRM.",
  },
  {
    icon: Radar,
    tag: "GPS ENGINE",
    title: "Exact Store GPS & 100 km Auto-Fill Pincodes",
    description:
      "Pin your store once on GPS and automatically populate every service and delivery PIN code within a 15–100 km radius—powering smart hyperlocal dispatch and exact route distances.",
  },
  {
    icon: FileSpreadsheet,
    tag: "ZERO SURPRISES",
    title: "Strict Quotation Gate Before Dispatch",
    description:
      "For quote-based services, booking confirmation and technician assignment stay locked until the business sends an itemized PDF quotation and the customer approves it.",
  },
  {
    icon: Bike,
    tag: "HYPERLOCAL FLEET",
    title: "GPS-Matched Delivery & 4-Digit Drop OTP",
    description:
      "Multi-seller product orders split automatically per vendor, match nearby online delivery partners using store & drop GPS pins, and settle on 4-digit Delivery OTP verification.",
  },
  {
    icon: BookOpen,
    tag: "FULL AUDIT",
    title: "Revenue & Earnings Ledgers Across Portals",
    description:
      "Chronological credit/debit ledgers with running balances, platform commission tracking, fleet deductions, and 1-click CSV export for businesses, technicians, riders, and admins.",
  },
  {
    icon: ShieldCheck,
    tag: "ONE SIGN-IN",
    title: "Unified Smart Multi-Portal Authentication",
    description:
      "Enter your email and password or 6-digit Email OTP once—ServiceHub routes you straight to your portal or lets you choose when one login spans multiple roles.",
  },
];

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Discover by Pincode or Storefront URL",
    description:
      "Search verified local businesses by sector and pincode, or visit a provider's dedicated /store/slug website to browse services and genuine spare parts.",
  },
  {
    step: "02",
    title: "Approve Itemized Quote & Pin GPS",
    description:
      "Quote-based bookings require your upfront approval on a PDF quotation before dispatch unlocks. Product orders lock your exact GPS drop pin for fast delivery.",
  },
  {
    step: "03",
    title: "Verify 4-Digit OTP & Receive Tax PDF",
    description:
      "Share your Start/Completion OTP with technicians or Delivery OTP with riders. Official PDF invoices email automatically and every rupee posts to the ledger.",
  },
];

const ECOSYSTEM_PORTALS: Record<
  EcosystemRoleKey,
  {
    label: string;
    eyebrow: string;
    headline: string;
    description: string;
    icon: typeof User;
    primaryCta: { label: string; href: string };
    secondaryCta: { label: string; href: string };
    highlights: string[];
    metrics: Array<{ label: string; value: string }>;
  }
> = {
  customer: {
    label: "Customers",
    eyebrow: "HOMEOWNERS & TEAMS",
    headline: "Book verified services & shop local parts with full protection",
    description:
      "Track active bookings, approve or revise quotations online, monitor live doorstep deliveries with your 4-digit OTP, and download permanent GST invoices.",
    icon: User,
    primaryCta: { label: "Create Free Account", href: "/register" },
    secondaryCta: { label: "Browse Services", href: "/customer" },
    highlights: [
      "Instant pincode matching across KYC-verified local businesses",
      "Approve, reject, or request revisions on itemized PDF quotations",
      "GPS-pinned multi-vendor product cart with 4-digit Delivery OTP",
      "Dual verified ratings for both the business and assigned technician",
    ],
    metrics: [
      { label: "PROTECTION", value: "3x OTP GATES" },
      { label: "PRICING", value: "QUOTE LOCKED" },
      { label: "INVOICING", value: "AUTO GST PDF" },
    ],
  },
  business: {
    label: "Businesses",
    eyebrow: "SERVICE & PARTS OPERATORS",
    headline: "Free storefront website, smart dispatch & revenue ledger in one hub",
    description:
      "Manage multiple business workspaces, customize your free /store/slug website URL, auto-fill 100 km service pincodes from GPS, and track every rupee in your ledger.",
    icon: Building2,
    primaryCta: {
      label: "Register Your Business",
      href: "/register?role=business_owner",
    },
    secondaryCta: { label: "Business Sign In", href: "/login?next=/business" },
    highlights: [
      "Free public business website with automatic Client Portal CRM sync",
      "1-click 100 km radius PIN code auto-fill from store GPS coordinates",
      "Quote-gated booking approvals, technician dispatch & product inventory",
      "Chronological Revenue Ledger with CSV export & UPI/Bank payouts",
    ],
    metrics: [
      { label: "WEBSITE", value: "/STORE/SLUG" },
      { label: "COVERAGE", value: "100 KM RADAR" },
      { label: "ACCOUNTING", value: "LIVE LEDGER" },
    ],
  },
  technician: {
    label: "Technicians",
    eyebrow: "FIELD SPECIALISTS",
    headline: "Clear job offers, OTP check-ins & transparent job payouts",
    description:
      "Receive instant dispatch offers with upfront payout visibility, start work after quote approval & Start OTP check, and audit every credit in your earnings ledger.",
    icon: Wrench,
    primaryCta: { label: "Technician Sign In", href: "/login?next=/technician" },
    secondaryCta: { label: "Join via Business", href: "/login" },
    highlights: [
      "Email & portal alerts for every dispatched job offer with payout details",
      "Automatic payout sync when customers approve revised quotations",
      "4-digit Start & Completion OTP verification for dispute-free sign-offs",
      "Dedicated Technician Earnings Ledger with running wallet balance",
    ],
    metrics: [
      { label: "DISPATCH", value: "OFFER ACCEPT" },
      { label: "VERIFICATION", value: "START/END OTP" },
      { label: "PAYOUTS", value: "PER-JOB LEDGER" },
    ],
  },
  delivery: {
    label: "Delivery Partners",
    eyebrow: "HYPERLOCAL FLEET",
    headline: "GPS store pickups, shortest drop routes & instant OTP handoffs",
    description:
      "Go online to receive hyperlocal product deliveries matched to your GPS coordinates, navigate store-to-door routes, verify customer OTPs, and withdraw wallet earnings.",
    icon: Bike,
    primaryCta: {
      label: "Apply as Delivery Partner",
      href: "/register/delivery",
    },
    secondaryCta: { label: "Delivery Sign In", href: "/login?next=/delivery" },
    highlights: [
      "Smart rider matching using exact store GPS and customer drop pins",
      "Per-drop distance calculation & transparent delivery fee credits",
      "4-digit Delivery OTP confirmation for prepaid & COD orders",
      "Full Delivery Earnings Ledger with running balance & CSV export",
    ],
    metrics: [
      { label: "ROUTING", value: "EXACT GPS PIN" },
      { label: "HANDOFF", value: "4-DIGIT OTP" },
      { label: "EARNINGS", value: "WALLET + CSV" },
    ],
  },
};

export function LandingHome() {
  const router = useRouter();
  const [wordIndex, setWordIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [pincode, setPincode] = useState("");
  const [sectors, setSectors] = useState<SectorItem[]>(FALLBACK_SECTORS);
  const [activePortalTab, setActivePortalTab] =
    useState<EcosystemRoleKey>("business");

  useEffect(() => {
    const interval = setInterval(() => {
      setWordIndex((prev) => (prev + 1) % ROTATING_SERVICES.length);
    }, 2800);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    let active = true;
    async function loadSectors() {
      try {
        const res = await fetch("/api/v1/sectors");
        const json = await res.json();
        if (
          active &&
          res.ok &&
          json.success &&
          Array.isArray(json.data?.sectors) &&
          json.data.sectors.length > 0
        ) {
          setSectors(json.data.sectors.slice(0, 6));
        }
      } catch {
        // Keep clean default categories
      }
    }
    loadSectors();
    return () => {
      active = false;
    };
  }, []);

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set("q", searchQuery.trim());
    if (pincode.trim()) params.set("pincode", pincode.trim());
    const qs = params.toString();
    router.push(qs ? `/customer?${qs}` : "/customer");
  }

  const activePortal = ECOSYSTEM_PORTALS[activePortalTab];
  const ActivePortalIcon = activePortal.icon;

  return (
    <div className="min-h-screen bg-[#f5f6f2] text-zinc-950">
      <LandingNavbar />

      <main>
        {/* HERO SECTION */}
        <section className="relative border-b border-zinc-950 bg-white">
          <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-24">
            <div className="grid items-start gap-12 lg:grid-cols-12 lg:items-center">
              {/* Left Column: Oversized Architectural Headline + Unified Search */}
              <div className="lg:col-span-7">
                <div className="inline-flex items-center gap-2 border border-[#09090b] bg-[#f7ffe6] px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#121900]">
                  <span className="h-2 w-2 bg-[#b3fc00] ring-1 ring-[#09090b]" />
                  KYC-Verified Pros · Quote-Gated · GPS Delivery
                </div>

                <h1 className="mt-7 text-4xl font-extrabold leading-[1.06] tracking-tight text-zinc-950 sm:text-5xl lg:text-6xl">
                  Accountable local experts for
                  <span className="mt-2 block h-[1.24em] overflow-hidden">
                    <AnimatePresence mode="wait">
                      <motion.span
                        key={ROTATING_SERVICES[wordIndex]}
                        initial={{ opacity: 0, y: 18 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -18 }}
                        transition={{ duration: 0.28, ease: "easeOut" }}
                        className="inline-block border-b-4 border-[#09090b] bg-[#b3fc00] px-2.5 text-[#09090b]"
                      >
                        {ROTATING_SERVICES[wordIndex]}
                      </motion.span>
                    </AnimatePresence>
                  </span>
                </h1>

                <p className="mt-6 max-w-2xl text-base leading-relaxed text-zinc-600 sm:text-lg">
                  Book verified service businesses, approve itemized quotations
                  before dispatch unlocks, order genuine spare parts with live
                  GPS delivery, and verify every handoff with 4-digit OTPs.
                </p>

                {/* Sharp Rectangular Unified Search Bar */}
                <form
                  onSubmit={handleSearchSubmit}
                  className="mt-8 border-2 border-[#09090b] bg-white p-2 shadow-[6px_6px_0px_#09090b] sm:flex sm:items-center sm:gap-2"
                >
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="What service or part do you need? (e.g. Split AC, Painting)"
                      className="w-full border-0 bg-transparent py-3 pl-10 pr-3 text-sm font-medium text-zinc-950 placeholder:text-zinc-400 focus:shadow-none focus:outline-none"
                    />
                  </div>

                  <div className="hidden h-8 w-px bg-zinc-300 sm:block" />

                  <div className="relative mt-2 border-t border-zinc-200 pt-2 sm:mt-0 sm:w-40 sm:border-t-0 sm:pt-0">
                    <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#486500]" />
                    <input
                      type="text"
                      value={pincode}
                      onChange={(e) =>
                        setPincode(
                          e.target.value.replace(/\s+/g, "").slice(0, 10)
                        )
                      }
                      placeholder="Pincode"
                      className="w-full border-0 bg-transparent py-3 pl-9 pr-3 font-mono text-sm font-semibold text-zinc-950 placeholder:font-sans placeholder:font-normal placeholder:text-zinc-400 focus:shadow-none focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    className="mt-2 flex w-full items-center justify-center gap-2 border border-[#09090b] bg-[#b3fc00] px-6 py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-colors hover:bg-[#a1e300] sm:mt-0 sm:w-auto"
                  >
                    Find Pros
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>

                {/* Popular Quick Searches */}
                <div className="mt-5 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Popular:
                  </span>
                  {[
                    "AC Service",
                    "Full Home Painting",
                    "Wiring Check",
                    "Stabilizer",
                  ].map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() =>
                        router.push(`/customer?q=${encodeURIComponent(term)}`)
                      }
                      className="border border-zinc-300 bg-[#f5f6f2] px-3 py-1.5 text-xs font-semibold text-zinc-800 transition-colors hover:border-[#09090b] hover:bg-[#b3fc00] hover:text-[#09090b]"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>

              {/* Right Column: Obsidian Architectural Live Operations Card */}
              <div className="lg:col-span-5">
                <motion.div
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: "easeOut" }}
                  className="border-2 border-[#09090b] bg-[#09090b] text-white shadow-[8px_8px_0px_#b3fc00]"
                >
                  {/* Top Terminal Bar */}
                  <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
                    <div>
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#b3fc00]">
                        LIVE SERVICE &amp; DELIVERY PROTECTION
                      </span>
                      <h2 className="mt-1 text-lg font-extrabold text-white">
                        Split AC Service + Spare Filter
                      </h2>
                    </div>
                    <span className="border border-[#b3fc00] bg-[#b3fc00] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-[#09090b]">
                      KYC VERIFIED
                    </span>
                  </div>

                  {/* Step Matrix */}
                  <div className="divide-y divide-zinc-800 p-6">
                    <div className="flex items-center justify-between gap-4 pb-4">
                      <div className="flex items-center gap-3.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center border border-zinc-700 bg-zinc-900 text-[#b3fc00]">
                          <FileSpreadsheet className="h-5 w-5" />
                        </div>
                        <div>
                          <p className="text-sm font-bold text-white">
                            1. Quote Gate Approved
                          </p>
                          <p className="text-xs text-zinc-400">
                            Dispatch unlocked only after customer acceptance
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-sm font-extrabold text-[#b3fc00]">
                        ₹699
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-4 py-4">
                      <div className="flex items-center gap-3.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center bg-[#b3fc00] text-[#09090b]">
                          <KeyRound className="h-5 w-5" />
                        </div>
                        <div>
                          <p className="text-sm font-bold text-white">
                            2. Visit &amp; Delivery OTP
                          </p>
                          <p className="text-xs text-zinc-400">
                            Share 4-digit code only at doorstep arrival
                          </p>
                        </div>
                      </div>
                      <span className="border border-[#b3fc00] bg-zinc-950 px-3 py-1.5 font-mono text-sm font-black tracking-[0.25em] text-[#b3fc00]">
                        4829
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-4 pt-4">
                      <div className="flex items-center gap-3.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center border border-zinc-700 bg-zinc-900 text-[#b3fc00]">
                          <FileText className="h-5 w-5" />
                        </div>
                        <div>
                          <p className="text-sm font-bold text-white">
                            3. Tax Invoice &amp; Ledger Sync
                          </p>
                          <p className="text-xs text-zinc-400">
                            Auto PDF emailed &amp; posted to revenue ledger
                          </p>
                        </div>
                      </div>
                      <span className="border border-zinc-700 bg-zinc-900 px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-zinc-200">
                        GST PDF
                      </span>
                    </div>
                  </div>

                  {/* Bottom Storefront Link Strip */}
                  <div className="flex items-center justify-between border-t border-zinc-800 bg-zinc-950 px-6 py-3 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                    <span>FREE STOREFRONT: /STORE/YOUR-BUSINESS</span>
                    <span className="text-[#b3fc00]">100 KM GPS READY</span>
                  </div>
                </motion.div>
              </div>
            </div>

            {/* Trust Pillars Architectural Strip */}
            <div className="mt-16 grid border border-zinc-950 bg-[#f5f6f2] sm:grid-cols-2 lg:grid-cols-4">
              {TRUST_PILLARS.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className={`p-6 ${
                      idx !== 0
                        ? "border-t border-zinc-300 sm:border-l sm:border-t-0"
                        : ""
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className="font-mono text-xs font-extrabold text-zinc-400">
                        {item.code}
                      </span>
                    </div>
                    <h3 className="mt-4 text-sm font-extrabold text-zinc-950">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-600">
                      {item.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* CATEGORIES / SECTORS SECTION */}
        <section id="services" className="py-20 lg:py-28">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
              <div className="max-w-2xl">
                <span className="font-mono text-xs font-bold uppercase tracking-[0.18em] text-[#486500]">
                  EXPLORE SECTORS
                </span>
                <h2 className="mt-2.5 text-3xl font-extrabold tracking-tight text-zinc-950 sm:text-4xl">
                  Services &amp; genuine parts across every sector
                </h2>
                <p className="mt-3 text-sm text-zinc-600 sm:text-base">
                  Pick a category to browse KYC-verified local businesses, fixed
                  or quote-based services, and in-stock hardware in your area.
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <Link
                  href="/customer"
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-5 py-3 text-xs font-bold uppercase tracking-wider text-zinc-950 transition-colors hover:bg-[#f7ffe6]"
                >
                  All Services
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/customer/products"
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#b3fc00] transition-colors hover:bg-zinc-900"
                >
                  <Package className="h-4 w-4" />
                  Shop Storefront
                </Link>
              </div>
            </div>

            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {sectors.map((sector) => {
                const Icon = getSectorIcon(sector.slug || sector.name);
                const isProductsCard = sector.slug === "parts";
                const href = isProductsCard
                  ? "/customer/products"
                  : `/customer?q=${encodeURIComponent(sector.name)}`;

                return (
                  <Link
                    key={sector.id}
                    href={href}
                    className="group flex flex-col justify-between border border-zinc-950 bg-white p-6 transition-all duration-150 hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[5px_5px_0px_#09090b]"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <div className="flex h-12 w-12 items-center justify-center border border-zinc-950 bg-[#f5f6f2] text-zinc-950 transition-colors group-hover:bg-[#b3fc00]">
                          <Icon className="h-6 w-6" />
                        </div>
                        <ArrowUpRight className="h-5 w-5 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-zinc-950" />
                      </div>

                      <h3 className="mt-6 text-lg font-extrabold text-zinc-950">
                        {sector.name}
                      </h3>

                      {sector.description && (
                        <p className="mt-2 text-xs leading-relaxed text-zinc-600">
                          {sector.description}
                        </p>
                      )}
                    </div>

                    {sector.subCategories && sector.subCategories.length > 0 && (
                      <div className="mt-6 flex flex-wrap gap-1.5 border-t border-zinc-200 pt-4">
                        {sector.subCategories.slice(0, 3).map((sub, idx) => {
                          const label = getSubCategoryLabel(sub);
                          if (!label) return null;
                          return (
                            <span
                              key={getSubCategoryKey(sector.id, sub, idx)}
                              className="border border-zinc-300 bg-[#f5f6f2] px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-zinc-700"
                            >
                              {label}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        {/* PLATFORM CAPABILITIES MATRIX (DARK OBSIDIAN SECTION) */}
        <section
          id="platform-features"
          className="border-y border-zinc-950 bg-[#09090b] py-20 text-white lg:py-28"
        >
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
              <div className="max-w-2xl">
                <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-[#b3fc00]">
                  COMPLETE PLATFORM OS
                </span>
                <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                  Built for real-world field service, local commerce &amp; fleet logistics
                </h2>
              </div>
              <p className="max-w-md text-sm leading-relaxed text-zinc-400">
                Every workflow—from free custom storefronts and 100 km GPS
                pincode discovery to quote-gated dispatch and audited financial
                ledgers—runs natively under one login.
              </p>
            </div>

            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {PLATFORM_CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                return (
                  <div
                    key={cap.title}
                    className="flex flex-col justify-between border border-zinc-800 bg-zinc-950 p-6 transition-colors hover:border-[#b3fc00]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex h-11 w-11 items-center justify-center bg-[#b3fc00] text-[#09090b]">
                          <Icon className="h-5 w-5" />
                        </span>
                        <span className="border border-zinc-800 bg-zinc-900 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#b3fc00]">
                          {cap.tag}
                        </span>
                      </div>

                      <h3 className="mt-5 text-base font-extrabold text-white">
                        {cap.title}
                      </h3>
                      <p className="mt-2.5 text-xs leading-relaxed text-zinc-400">
                        {cap.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* HOW IT WORKS SECTION */}
        <section id="how-it-works" className="border-b border-zinc-300 bg-white py-20 lg:py-28">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="max-w-2xl">
              <span className="font-mono text-xs font-bold uppercase tracking-[0.18em] text-[#486500]">
                END-TO-END ACCOUNTABILITY
              </span>
              <h2 className="mt-2.5 text-3xl font-extrabold tracking-tight text-zinc-950 sm:text-4xl">
                How ServiceHub protects every booking &amp; order
              </h2>
              <p className="mt-3 text-sm text-zinc-600 sm:text-base">
                Zero surprise billing, verified doorstep arrival, and permanent
                GST invoices &amp; ledger trails from request to settlement.
              </p>
            </div>

            <div className="mt-12 grid gap-6 lg:grid-cols-3">
              {WORKFLOW_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="border border-zinc-950 bg-[#f5f6f2] p-7"
                >
                  <span className="inline-flex h-11 w-11 items-center justify-center border border-[#09090b] bg-[#b3fc00] font-mono text-sm font-black text-[#09090b]">
                    {item.step}
                  </span>
                  <h3 className="mt-6 text-lg font-extrabold text-zinc-950">
                    {item.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-zinc-600">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* INTERACTIVE MULTI-PORTAL ECOSYSTEM SECTION */}
        <section id="portals" className="py-20 lg:py-28">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
              <div>
                <span className="font-mono text-xs font-bold uppercase tracking-[0.18em] text-[#486500]">
                  UNIFIED MULTI-PORTAL ACCESS
                </span>
                <h2 className="mt-2.5 text-3xl font-extrabold tracking-tight text-zinc-950 sm:text-4xl">
                  Dedicated workspaces for every role
                </h2>
              </div>

              {/* Role Switcher Tabs */}
              <div className="grid grid-cols-2 border border-zinc-950 bg-white sm:flex">
                {(
                  Object.keys(ECOSYSTEM_PORTALS) as EcosystemRoleKey[]
                ).map((roleKey) => {
                  const item = ECOSYSTEM_PORTALS[roleKey];
                  const Icon = item.icon;
                  const active = activePortalTab === roleKey;
                  return (
                    <button
                      key={roleKey}
                      type="button"
                      onClick={() => setActivePortalTab(roleKey)}
                      className={`flex items-center justify-center gap-2 border-r border-zinc-200 px-4 py-3 text-xs font-extrabold uppercase tracking-wider transition-colors last:border-r-0 ${
                        active
                          ? "bg-[#b3fc00] text-[#09090b]"
                          : "bg-white text-zinc-600 hover:bg-[#f7ffe6] hover:text-zinc-950"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Portal Architectural Panel */}
            <AnimatePresence mode="wait">
              <motion.div
                key={activePortalTab}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.16 }}
                className="mt-8 grid border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#09090b] lg:grid-cols-12"
              >
                <div className="p-8 sm:p-10 lg:col-span-7">
                  <span className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3 py-1 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#09090b]">
                    <ActivePortalIcon className="h-3.5 w-3.5" />
                    {activePortal.eyebrow}
                  </span>

                  <h3 className="mt-5 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
                    {activePortal.headline}
                  </h3>

                  <p className="mt-3 text-sm leading-relaxed text-zinc-600 sm:text-base">
                    {activePortal.description}
                  </p>

                  <ul className="mt-7 space-y-3 text-sm text-zinc-800">
                    {activePortal.highlights.map((point) => (
                      <li key={point} className="flex items-start gap-3">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                        </span>
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-9 flex flex-wrap gap-3">
                    <Link
                      href={activePortal.primaryCta.href}
                      className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-6 py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
                    >
                      {activePortal.primaryCta.label}
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link
                      href={activePortal.secondaryCta.href}
                      className="inline-flex items-center gap-2 border border-zinc-950 bg-white px-6 py-3.5 text-xs font-bold uppercase tracking-wider text-zinc-950 transition-colors hover:bg-[#f7ffe6]"
                    >
                      {activePortal.secondaryCta.label}
                    </Link>
                  </div>
                </div>

                {/* Right Specs & Highlights Column */}
                <div className="flex flex-col justify-between border-t-2 border-[#09090b] bg-[#09090b] p-8 text-white lg:col-span-5 lg:border-l-2 lg:border-t-0">
                  <div>
                    <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#b3fc00]">
                      WORKSPACE CAPABILITIES
                    </p>
                    <div className="mt-5 space-y-3">
                      {activePortal.metrics.map((m) => (
                        <div
                          key={m.label}
                          className="flex items-center justify-between border border-zinc-800 bg-zinc-950 px-4 py-3.5"
                        >
                          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                            {m.label}
                          </span>
                          <span className="font-mono text-xs font-extrabold text-[#b3fc00]">
                            {m.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="mt-8 border-t border-zinc-800 pt-5">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span className="inline-flex items-center gap-1.5">
                        <Truck className="h-4 w-4 text-[#b3fc00]" />
                        GPS Smart Dispatch
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Wallet className="h-4 w-4 text-[#b3fc00]" />
                        Audited Ledger
                      </span>
                    </div>
                    <p className="mt-3 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                      Sign in once at /login — multi-role accounts choose their
                      portal automatically.
                    </p>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </section>

        {/* FINAL CTA BANNER */}
        <section className="pb-20 lg:pb-28">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="border-2 border-[#09090b] bg-[#b3fc00] px-8 py-14 text-center text-[#09090b] shadow-[8px_8px_0px_#09090b] sm:px-14 sm:py-16">
              <span className="inline-block border border-[#09090b] bg-[#09090b] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#b3fc00]">
                READY TO LAUNCH
              </span>
              <h2 className="mx-auto mt-5 max-w-2xl text-3xl font-extrabold tracking-tight text-[#09090b] sm:text-4xl">
                Book verified services or launch your free business website today
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-sm font-medium text-[#121900] sm:text-base">
                Get instant access to quote-gated bookings, 100 km GPS pincode
                coverage, hyperlocal fleet delivery, and complete financial
                ledgers.
              </p>
              <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
                <Link
                  href="/customer"
                  className="inline-flex items-center gap-2 border-2 border-[#09090b] bg-[#09090b] px-7 py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#b3fc00] transition-colors hover:bg-zinc-900 sm:text-sm"
                >
                  Browse Services
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/register?role=business_owner"
                  className="inline-flex items-center gap-2 border-2 border-[#09090b] bg-white px-7 py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-colors hover:bg-[#f7ffe6] sm:text-sm"
                >
                  List Your Business Free
                </Link>
                <Link
                  href="/register/delivery"
                  className="inline-flex items-center gap-2 border-2 border-[#09090b] bg-transparent px-6 py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-colors hover:bg-[#09090b] hover:text-[#b3fc00] sm:text-sm"
                >
                  <Bike className="h-4 w-4" />
                  Deliver with Us
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <LandingFooter />
    </div>
  );
}
