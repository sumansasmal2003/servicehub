"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

export function LandingFooter() {
  const [year, setYear] = useState(2026);

  useEffect(() => {
    setYear(new Date().getFullYear());
  }, []);

  return (
    <footer className="border-t-2 border-[#09090b] bg-[#09090b] text-white">
      <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-20">
        <div className="grid gap-12 sm:grid-cols-2 lg:grid-cols-4">
          {/* Brand Column */}
          <div className="sm:col-span-2 lg:col-span-1">
            <Link href="/" className="inline-flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center bg-[#b3fc00] font-mono text-sm font-black text-[#09090b]">
                SH
              </div>
              <div>
                <span className="block text-base font-extrabold leading-none tracking-tight text-white">
                  SERVICEHUB
                </span>
                <span className="mt-1 block font-mono text-[9px] uppercase tracking-[0.2em] text-[#b3fc00]">
                  FSM &amp; COMMERCE OS
                </span>
              </div>
            </Link>
            <p className="mt-4 max-w-xs text-xs leading-relaxed text-zinc-400">
              Verified home and commercial services paired with free business
              websites, quote-gated dispatch, GPS-routed deliveries, and audited
              revenue ledgers.
            </p>
          </div>

          {/* Marketplace */}
          <div>
            <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#b3fc00]">
              Marketplace
            </h3>
            <ul className="mt-4 space-y-3 text-xs font-medium text-zinc-400">
              <li>
                <Link href="/customer" className="hover:text-[#b3fc00]">
                  Explore Verified Services
                </Link>
              </li>
              <li>
                <Link
                  href="/customer/products"
                  className="hover:text-[#b3fc00]"
                >
                  Shop Genuine Spare Parts
                </Link>
              </li>
              <li>
                <a href="#platform-features" className="hover:text-[#b3fc00]">
                  Free Business Storefronts
                </a>
              </li>
              <li>
                <a href="#how-it-works" className="hover:text-[#b3fc00]">
                  Quote-Gate &amp; OTP Protection
                </a>
              </li>
              <li>
                <Link href="/register" className="hover:text-[#b3fc00]">
                  Create Customer Account
                </Link>
              </li>
            </ul>
          </div>

          {/* For Partners */}
          <div>
            <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#b3fc00]">
              For Partners
            </h3>
            <ul className="mt-4 space-y-3 text-xs font-medium text-zinc-400">
              <li>
                <Link
                  href="/register?role=business_owner"
                  className="hover:text-[#b3fc00]"
                >
                  Register Your Business
                </Link>
              </li>
              <li>
                <Link
                  href="/register/delivery"
                  className="hover:text-[#b3fc00]"
                >
                  Apply as Delivery Partner
                </Link>
              </li>
              <li>
                <Link
                  href="/login?next=/business"
                  className="hover:text-[#b3fc00]"
                >
                  Business Hub &amp; Ledger
                </Link>
              </li>
              <li>
                <Link
                  href="/login?next=/technician"
                  className="hover:text-[#b3fc00]"
                >
                  Technician Field Portal
                </Link>
              </li>
              <li>
                <Link
                  href="/login?next=/delivery"
                  className="hover:text-[#b3fc00]"
                >
                  Delivery Fleet Console
                </Link>
              </li>
            </ul>
          </div>

          {/* Unified Portal Access */}
          <div>
            <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#b3fc00]">
              Unified Sign-In
            </h3>
            <div className="mt-4 flex flex-col gap-2 text-xs">
              {[
                { label: "Customer Portal", href: "/login?next=/customer" },
                { label: "Business Console", href: "/login?next=/business" },
                { label: "Technician Portal", href: "/login?next=/technician" },
                { label: "Delivery Partner Portal", href: "/login?next=/delivery" },
                { label: "Platform Admin", href: "/login?next=/admin" },
              ].map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="inline-flex items-center justify-between border border-zinc-800 bg-zinc-950 px-3 py-2 font-semibold text-zinc-300 transition-colors hover:border-[#b3fc00] hover:text-[#b3fc00]"
                >
                  <span>{link.label}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-14 flex flex-col items-center justify-between gap-4 border-t border-zinc-800 pt-8 font-mono text-[10px] uppercase tracking-wider text-zinc-500 sm:flex-row">
          <p>© {year} SERVICEHUB. ALL RIGHTS RESERVED.</p>
          <div className="flex flex-wrap items-center justify-center gap-5 text-zinc-400">
            <span>KYC-VERIFIED PROVIDERS</span>
            <span className="text-[#b3fc00]">/</span>
            <span>QUOTE-GATED DISPATCH</span>
            <span className="text-[#b3fc00]">/</span>
            <span>100 KM GPS ROUTING</span>
            <span className="text-[#b3fc00]">/</span>
            <span>AUDITED LEDGERS</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
