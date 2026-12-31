"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  LayoutDashboard,
  LogOut,
  Menu,
  X,
} from "lucide-react";

const NAV_LINKS = [
  { label: "Services", href: "#services" },
  { label: "How It Works", href: "#how-it-works" },
  { label: "Platform OS", href: "#platform-features" },
  { label: "Portals", href: "#portals" },
];

interface ActiveSessionInfo {
  name: string;
  email: string;
  portalLabel: string;
  redirectTo: string;
}

export function LandingNavbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [sessionUser, setSessionUser] = useState<ActiveSessionInfo | null>(
    null
  );
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;

    async function checkSession() {
      try {
        const res = await fetch("/api/v1/auth/me", { cache: "no-store" });
        const json = await res.json();
        if (active && res.ok && json.success && json.data?.authenticated) {
          setSessionUser({
            name: json.data.user.name,
            email: json.data.user.email,
            portalLabel: json.data.portalLabel || "Dashboard",
            redirectTo: json.data.redirectTo || "/customer",
          });
        }
      } catch {
        // Treat as logged out on transient error
      } finally {
        if (active) setAuthChecked(true);
      }
    }

    checkSession();
    return () => {
      active = false;
    };
  }, []);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/v1/auth/logout", { method: "POST" });
      setSessionUser(null);
      setMobileOpen(false);
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-950 bg-white">
      {/* Top Acid-Lime Hairline */}
      <div className="h-1 w-full bg-[#b3fc00]" />

      <div className="mx-auto flex h-18 max-w-7xl items-center justify-between px-5 sm:px-8">
        {/* Brand */}
        <Link href="/" className="group flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center border border-[#09090b] bg-[#b3fc00] font-mono text-sm font-black tracking-tighter text-[#09090b] transition-transform group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 group-hover:shadow-[3px_3px_0px_#09090b]">
            SH
          </div>
          <div>
            <span className="block text-lg font-extrabold leading-none tracking-tight text-zinc-950">
              SERVICEHUB
            </span>
            <span className="mt-0.5 block font-mono text-[9px] font-bold uppercase tracking-[0.2em] text-[#486500]">
              FSM &amp; COMMERCE OS
            </span>
          </div>
        </Link>

        {/* Desktop Links */}
        <nav className="hidden items-center gap-8 lg:flex">
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="text-xs font-bold uppercase tracking-wider text-zinc-600 transition-colors hover:text-zinc-950"
            >
              {item.label}
            </a>
          ))}
          <Link
            href="/customer/products"
            className="text-xs font-bold uppercase tracking-wider text-zinc-600 transition-colors hover:text-zinc-950"
          >
            Shop Parts
          </Link>
        </nav>

        {/* Desktop Actions */}
        <div className="hidden items-center gap-2.5 md:flex">
          {!authChecked ? (
            <div className="h-10 w-44 animate-pulse border border-zinc-200 bg-zinc-100" />
          ) : sessionUser ? (
            <>
              <button
                type="button"
                disabled={signingOut}
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 border border-zinc-300 bg-white px-3.5 py-2.5 text-xs font-bold uppercase tracking-wider text-zinc-700 transition-colors hover:border-red-600 hover:bg-red-50 hover:text-red-700 disabled:opacity-60"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
              <Link
                href={sessionUser.redirectTo}
                className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                {sessionUser.portalLabel}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="border border-zinc-300 bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-zinc-900 transition-colors hover:border-[#09090b] hover:bg-[#f7ffe6]"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
              >
                Get Started
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </>
          )}
        </div>

        {/* Mobile Toggle */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          className="inline-flex items-center justify-center border border-[#09090b] bg-[#b3fc00] p-2.5 text-[#09090b] md:hidden"
        >
          {mobileOpen ? (
            <X className="h-5 w-5" />
          ) : (
            <Menu className="h-5 w-5" />
          )}
        </button>
      </div>

      {/* Mobile Dropdown */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.16 }}
            className="overflow-hidden border-t border-zinc-950 bg-white md:hidden"
          >
            <div className="space-y-1 px-5 py-5">
              {NAV_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="block border border-transparent px-3 py-2.5 text-xs font-bold uppercase tracking-wider text-zinc-800 hover:border-zinc-950 hover:bg-[#f7ffe6]"
                >
                  {item.label}
                </a>
              ))}
              <Link
                href="/customer/products"
                onClick={() => setMobileOpen(false)}
                className="block border border-transparent px-3 py-2.5 text-xs font-bold uppercase tracking-wider text-zinc-800 hover:border-zinc-950 hover:bg-[#f7ffe6]"
              >
                Shop Parts
              </Link>

              <div className="mt-4 border-t border-zinc-200 pt-4">
                {sessionUser ? (
                  <div className="space-y-2.5">
                    <Link
                      href={sessionUser.redirectTo}
                      onClick={() => setMobileOpen(false)}
                      className="flex w-full items-center justify-center gap-2 border border-[#09090b] bg-[#b3fc00] py-3 text-xs font-extrabold uppercase tracking-wider text-[#09090b]"
                    >
                      <LayoutDashboard className="h-4 w-4" />
                      Open {sessionUser.portalLabel}
                    </Link>
                    <button
                      type="button"
                      disabled={signingOut}
                      onClick={handleSignOut}
                      className="flex w-full items-center justify-center gap-1.5 border border-zinc-300 bg-white py-2.5 text-xs font-bold uppercase tracking-wider text-zinc-700 hover:border-red-600 hover:bg-red-50 hover:text-red-700"
                    >
                      <LogOut className="h-4 w-4" />
                      Sign Out ({sessionUser.name})
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <Link
                      href="/login"
                      onClick={() => setMobileOpen(false)}
                      className="border border-zinc-950 bg-white py-3 text-center text-xs font-bold uppercase tracking-wider text-zinc-950 hover:bg-[#f7ffe6]"
                    >
                      Sign In
                    </Link>
                    <Link
                      href="/register"
                      onClick={() => setMobileOpen(false)}
                      className="border border-[#09090b] bg-[#b3fc00] py-3 text-center text-xs font-extrabold uppercase tracking-wider text-[#09090b]"
                    >
                      Get Started
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
