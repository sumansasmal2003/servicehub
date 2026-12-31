"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  Bike,
  Building2,
  Check,
  ShieldCheck,
  User,
  Wrench,
} from "lucide-react";

export type AuthPortalKey =
  | "customer"
  | "business"
  | "technician"
  | "delivery"
  | "admin";

interface AuthSplitLayoutProps {
  mode: "login" | "register";
  activePortal: AuthPortalKey;
  children: ReactNode;
}

const PORTAL_SHOWCASE: Record<
  AuthPortalKey,
  {
    eyebrow: string;
    headline: string;
    description: string;
    icon: typeof User;
    metrics: Array<{ label: string; value: string }>;
    highlights: string[];
  }
> = {
  customer: {
    eyebrow: "CUSTOMER PORTAL",
    headline: "Book verified pros & order local parts with live OTP tracking.",
    description:
      "Every service visit and doorstep delivery is protected by 4-digit OTP handoffs, itemized PDF quotations, and instant GST invoices.",
    icon: User,
    metrics: [
      { label: "DELIVERY SECURITY", value: "4-DIGIT OTP" },
      { label: "BILLING", value: "AUTO PDF" },
      { label: "DISPATCH", value: "GPS MATCHED" },
    ],
    highlights: [
      "Approve itemized quotations before work begins",
      "Real-time rider tracking & instant invoice downloads",
      "Direct access to verified local business storefronts",
    ],
  },
  business: {
    eyebrow: "BUSINESS COMMAND",
    headline: "Run your storefront, dispatch fleet & ledger from one desk.",
    description:
      "Launch your free public business website, auto-fill 100 km service pincodes from GPS, gate bookings on quote acceptance, and track every rupee.",
    icon: Building2,
    metrics: [
      { label: "STOREFRONT", value: "FREE URL" },
      { label: "RADIUS ENGINE", value: "100 KM PINS" },
      { label: "SETTLEMENT", value: "LIVE LEDGER" },
    ],
    highlights: [
      "Automated CRM sync for every website & marketplace client",
      "Strict quote-gate controls for custom-priced jobs",
      "Unified revenue ledger for orders, bookings & payouts",
    ],
  },
  technician: {
    eyebrow: "TECHNICIAN FIELD APP",
    headline: "Accept job offers, verify start OTPs & track earnings live.",
    description:
      "Review transparent job payouts upfront, follow structured service checklists, and audit every completed job credit in your earnings ledger.",
    icon: Wrench,
    metrics: [
      { label: "JOB START", value: "OTP VERIFIED" },
      { label: "PAYOUTS", value: "TRANSPARENT" },
      { label: "SCHEDULE", value: "REAL-TIME" },
    ],
    highlights: [
      "Instant email & portal alerts on new dispatch offers",
      "Automatic payout recalculation on approved quotations",
      "Full chronological earnings & withdrawal ledger",
    ],
  },
  delivery: {
    eyebrow: "HYPERLOCAL FLEET",
    headline: "Smart GPS pickups, shortest drops & instant OTP handoffs.",
    description:
      "Go online to receive nearby store dispatches matched to your GPS coordinates, navigate directly to drop pins, and withdraw earnings anytime.",
    icon: Bike,
    metrics: [
      { label: "ROUTING", value: "GPS PINNED" },
      { label: "HANDOFF", value: "OTP PROOF" },
      { label: "WALLET", value: "FAST PAYOUT" },
    ],
    highlights: [
      "Exact store pickup & customer drop coordinates",
      "Per-drop distance & payout breakdown before pickup",
      "Complete delivery earnings & payout withdrawal ledger",
    ],
  },
  admin: {
    eyebrow: "PLATFORM GOVERNANCE",
    headline: "Complete oversight across every business, partner & rupee.",
    description:
      "Review business KYC applications, oversee settlements, and audit the platform-wide financial ledger across every account in real time.",
    icon: ShieldCheck,
    metrics: [
      { label: "AUDIT SCOPE", value: "ALL PORTALS" },
      { label: "KYC CONTROL", value: "VERIFIED" },
      { label: "REPORTING", value: "CSV EXPORT" },
    ],
    highlights: [
      "Drill-down financial ledger for every business & customer",
      "Commission & payout reconciliation across all sectors",
      "Role-based access controls and activity audit logs",
    ],
  },
};

export function AuthSplitLayout({
  mode,
  activePortal,
  children,
}: AuthSplitLayoutProps) {
  const showcase = PORTAL_SHOWCASE[activePortal] ?? PORTAL_SHOWCASE.customer;
  const ShowcaseIcon = showcase.icon;

  return (
    <div className="grid min-h-screen bg-[#f5f6f2] text-zinc-950 lg:grid-cols-12">
      {/* Left: Dark Obsidian Architectural Showcase */}
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-zinc-900 bg-[#09090b] p-10 text-white lg:col-span-5 lg:flex xl:col-span-5 xl:p-12">
        {/* Subtle Architectural Grid Lines */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #b3fc00 1px, transparent 1px), linear-gradient(to bottom, #b3fc00 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />

        {/* Top Accent Bar */}
        <div className="absolute inset-x-0 top-0 h-1 bg-[#b3fc00]" />

        {/* Brand Header */}
        <div className="relative z-10 flex items-center justify-between">
          <Link href="/" className="group inline-flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center bg-[#b3fc00] font-mono text-sm font-black tracking-tighter text-[#09090b]">
              SH
            </span>
            <div>
              <p className="text-sm font-extrabold tracking-tight text-white">
                SERVICEHUB
              </p>
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-400">
                FSM &amp; COMMERCE OS
              </p>
            </div>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1 border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-300 transition-colors hover:border-[#b3fc00] hover:text-[#b3fc00]"
          >
            Home
            <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>

        {/* Dynamic Portal Content */}
        <div className="relative z-10 my-10">
          <AnimatePresence mode="wait">
            <motion.div
              key={activePortal}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
              className="space-y-6"
            >
              <div className="inline-flex items-center gap-2 border border-[#b3fc00]/40 bg-[#b3fc00]/10 px-3 py-1.5">
                <ShowcaseIcon className="h-3.5 w-3.5 text-[#b3fc00]" />
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#b3fc00]">
                  {showcase.eyebrow}
                </span>
              </div>

              <h2 className="text-3xl font-extrabold leading-[1.12] tracking-tight text-white xl:text-4xl">
                {showcase.headline}
              </h2>

              <p className="text-sm leading-relaxed text-zinc-400">
                {showcase.description}
              </p>

              {/* Architectural Metrics Strip */}
              <div className="grid grid-cols-3 border border-zinc-800 bg-zinc-950/90">
                {showcase.metrics.map((metric, idx) => (
                  <div
                    key={metric.label}
                    className={`p-3.5 ${
                      idx !== 0 ? "border-l border-zinc-800" : ""
                    }`}
                  >
                    <p className="font-mono text-[9px] font-semibold uppercase tracking-wider text-zinc-500">
                      {metric.label}
                    </p>
                    <p className="mt-1 font-mono text-xs font-extrabold text-[#b3fc00]">
                      {metric.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Feature Checklist */}
              <ul className="space-y-2.5 pt-1">
                {showcase.highlights.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2.5 text-xs text-zinc-300"
                  >
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center bg-[#b3fc00] text-[#09090b]">
                      <Check className="h-3 w-3 stroke-[3]" />
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Bottom Architectural Status Strip */}
        <div className="relative z-10 flex items-center justify-between border-t border-zinc-800 pt-5 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
          <span>MULTI-PORTAL UNIFIED ACCESS</span>
          <span className="text-[#b3fc00]">
            {mode === "login" ? "SECURE SIGN-IN" : "NEW ACCOUNT"}
          </span>
        </div>
      </aside>

      {/* Right: Crisp White Rectangular Form Workspace */}
      <main className="flex min-h-screen flex-col justify-between bg-white px-5 py-8 sm:px-10 lg:col-span-7 lg:px-14 xl:px-20">
        {/* Mobile Brand Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 pb-4 lg:hidden">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center border border-[#09090b] bg-[#b3fc00] font-mono text-xs font-black text-[#09090b]">
              SH
            </span>
            <span className="text-sm font-extrabold tracking-tight text-zinc-950">
              SERVICEHUB
            </span>
          </Link>
          <span className="border border-zinc-900 bg-[#b3fc00] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#09090b]">
            {mode === "login" ? "Sign In" : "Register"}
          </span>
        </div>

        {/* Centered Form Slot */}
        <div className="mx-auto my-auto w-full max-w-md py-8">{children}</div>

        {/* Minimal Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-5 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
          <span>© {new Date().getFullYear()} SERVICEHUB</span>
          <span>ENCRYPTED SESSION · OTP PROTECTED</span>
        </div>
      </main>
    </div>
  );
}
