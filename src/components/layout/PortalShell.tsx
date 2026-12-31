"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  Briefcase,
  Building2,
  BookOpen,
  Calendar,
  ChevronRight,
  CreditCard,
  FileText,
  Home,
  Layers,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Star,
  Users,
  Wallet,
  Wrench,
  X,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { NotificationBell } from "@/components/notifications/NotificationBell";

export type NavIconKey =
  | "dashboard"
  | "jobs"
  | "users"
  | "invoice"
  | "layers"
  | "wrench"
  | "package"
  | "star"
  | "wallet"
  | "settings"
  | "building"
  | "search"
  | "truck"
  | "calendar"
  | "store"
  | "orders"
  | "cart"
  | "shield"
  | "message"
  | "bell"
  | "home"
  | "card"
  | "ledger";

export interface NavItem {
  label: string;
  href: string;
  icon: NavIconKey;
  badge?: string | number;
}

interface PortalShellProps {
  portalTitle: string;
  portalSubtitle?: string;
  userName: string;
  userEmail: string;
  userRoleLabel: string;
  navItems: NavItem[];
  sidebarHeaderSlot?: ReactNode;
  headerRightSlot?: ReactNode;
  showNotifications?: boolean;
  children: ReactNode;
}

const ICON_MAP: Record<NavIconKey, LucideIcon> = {
  dashboard: LayoutDashboard,
  jobs: Briefcase,
  users: Users,
  invoice: FileText,
  layers: Layers,
  wrench: Wrench,
  package: Package,
  star: Star,
  wallet: Wallet,
  settings: Settings,
  building: Building2,
  search: Search,
  calendar: Calendar,
  store: ShoppingBag,
  orders: ShoppingBag,
  cart: ShoppingBag,
  shield: ShieldCheck,
  message: MessageSquare,
  bell: Bell,
  home: Home,
  card: CreditCard,
  ledger: BookOpen,
  truck: Truck,
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function resolveActiveHref(pathname: string, items: NavItem[]): string | null {
  let bestMatch: string | null = null;

  for (const item of items) {
    const exact = pathname === item.href;
    const nested =
      item.href !== "/" && pathname.startsWith(`${item.href}/`);

    if (exact || nested) {
      if (!bestMatch || item.href.length > bestMatch.length) {
        bestMatch = item.href;
      }
    }
  }

  return bestMatch;
}

export function PortalShell({
  portalTitle,
  portalSubtitle,
  userName,
  userEmail,
  userRoleLabel,
  navItems,
  sidebarHeaderSlot,
  headerRightSlot,
  showNotifications = true,
  children,
}: PortalShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const activeHref = useMemo(
    () => resolveActiveHref(pathname, navItems),
    [pathname, navItems]
  );

  const activeItem = useMemo(
    () => navItems.find((item) => item.href === activeHref) ?? null,
    [navItems, activeHref]
  );

  const initials = useMemo(() => getInitials(userName), [userName]);

  useEffect(() => {
    setMobileDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileDrawerOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileDrawerOpen(false);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileDrawerOpen]);

  async function handleLogout() {
    setSigningOut(true);
    try {
      await fetch("/api/v1/auth/logout", { method: "POST" });
    } catch {
      // Proceed to login even if network call fails
    } finally {
      router.push("/login");
      router.refresh();
    }
  }

  function renderNavList(scope: "desktop" | "mobile") {
    return (
      <nav
        aria-label={`${portalTitle} navigation`}
        className="flex-1 space-y-1 overflow-y-auto px-3.5 py-4"
      >
        <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-widest text-zinc-400">
          Workspace
        </p>

        {navItems.map((item) => {
          const Icon = ICON_MAP[item.icon] ?? LayoutDashboard;
          const isActive = activeHref === item.href;

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={
                scope === "mobile"
                  ? () => setMobileDrawerOpen(false)
                  : undefined
              }
              className={`group relative flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? "text-blue-700"
                  : "text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950"
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId={`portal-active-pill-${scope}`}
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-xl border border-blue-200/70 bg-blue-50/90"
                />
              )}

              <span className="relative z-10 flex min-w-0 items-center gap-3">
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 transition-transform duration-150 ${
                    isActive
                      ? "text-blue-600"
                      : "text-zinc-400 group-hover:translate-x-0.5 group-hover:text-zinc-700"
                  }`}
                />
                <span className="truncate font-semibold">{item.label}</span>
              </span>

              {item.badge !== undefined && item.badge !== "" && (
                <span
                  className={`relative z-10 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    isActive
                      ? "bg-blue-600 text-white"
                      : "bg-zinc-100 text-zinc-600"
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    );
  }

  function renderProfileFooter() {
    return (
      <div className="border-t border-zinc-200/80 p-3.5">
        <div className="rounded-2xl border border-zinc-200/80 bg-slate-50/80 p-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-xs font-extrabold text-white shadow-2xs">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-xs font-bold text-zinc-950">
                  {userName}
                </p>
                <span className="shrink-0 rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                  {userRoleLabel}
                </span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                {userEmail}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={signingOut}
            onClick={handleLogout}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-60"
          >
            {signingOut ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <LogOut className="h-3.5 w-3.5" />
            )}
            {signingOut ? "Signing out..." : "Sign Out"}
          </button>
        </div>
      </div>
    );
  }

  const mobileQuickItems = navItems.slice(0, 4);

  return (
    <div className="min-h-screen bg-slate-50/70 text-zinc-950">
      {/* DESKTOP FIXED SIDEBAR */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 flex-col border-r border-zinc-200/80 bg-white lg:flex">
        <div className="flex h-[72px] shrink-0 items-center justify-between border-b border-zinc-100 px-5">
          <Link href="/" className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
              <Layers className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold tracking-tight text-zinc-950">
                {portalTitle}
              </p>
              {portalSubtitle && (
                <p className="truncate text-[11px] font-medium text-zinc-500">
                  {portalSubtitle}
                </p>
              )}
            </div>
          </Link>
        </div>

        {sidebarHeaderSlot && (
          <div className="relative z-20 shrink-0 border-b border-zinc-100 px-3.5 py-3">
            {sidebarHeaderSlot}
          </div>
        )}

        {renderNavList("desktop")}
        {renderProfileFooter()}
      </aside>

      {/* MOBILE SLIDE-OVER DRAWER */}
      <AnimatePresence>
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setMobileDrawerOpen(false)}
              className="fixed inset-0 bg-zinc-950/40 backdrop-blur-[2px]"
            />

            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 360, damping: 34 }}
              className="fixed inset-y-0 left-0 flex w-[84vw] max-w-xs flex-col border-r border-zinc-200 bg-white shadow-2xl"
            >
              <div className="flex h-16 shrink-0 items-center justify-between border-b border-zinc-100 px-4">
                <Link
                  href="/"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="flex min-w-0 items-center gap-2.5"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
                    <Layers className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold tracking-tight text-zinc-950">
                      {portalTitle}
                    </p>
                    {portalSubtitle && (
                      <p className="truncate text-[11px] text-zinc-500">
                        {portalSubtitle}
                      </p>
                    )}
                  </div>
                </Link>

                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="rounded-xl border border-zinc-200 p-2 text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {sidebarHeaderSlot && (
                <div className="relative z-20 shrink-0 border-b border-zinc-100 px-3.5 py-3">
                  {sidebarHeaderSlot}
                </div>
              )}

              {renderNavList("mobile")}
              {renderProfileFooter()}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* MAIN CONTENT COLUMN */}
      <div className="flex min-h-screen flex-col lg:pl-72">
        <header className="sticky top-0 z-20 border-b border-zinc-200/80 bg-white/85 backdrop-blur-md">
          <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:h-[72px] lg:px-10">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                aria-label="Open navigation menu"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 transition-colors hover:bg-zinc-50 lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>

              <div className="min-w-0">
                <div className="hidden items-center gap-1.5 text-[11px] font-medium text-zinc-400 sm:flex">
                  <span>{portalTitle}</span>
                  {activeItem && (
                    <>
                      <ChevronRight className="h-3 w-3" />
                      <span className="text-zinc-600">{activeItem.label}</span>
                    </>
                  )}
                </div>
                <p className="truncate text-sm font-bold tracking-tight text-zinc-950 sm:text-base">
                  {activeItem?.label ?? portalTitle}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
              {headerRightSlot}
              {showNotifications && <NotificationBell />}

              <Link
                href="/"
                className="hidden items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-600 transition-colors hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950 sm:inline-flex"
              >
                <Home className="h-3.5 w-3.5" />
                Marketplace
              </Link>

              <div className="flex items-center gap-2.5 rounded-xl border border-zinc-200/80 bg-slate-50/70 py-1.5 pl-1.5 pr-3">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-[11px] font-extrabold text-white">
                  {initials}
                </div>
                <div className="hidden leading-tight md:block">
                  <p className="max-w-[130px] truncate text-xs font-bold text-zinc-900">
                    {userName}
                  </p>
                  <p className="text-[10px] font-medium text-zinc-500">
                    {userRoleLabel}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-24 pt-6 sm:px-6 lg:px-10 lg:py-9">
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            {children}
          </motion.div>
        </main>
      </div>

      {/* MOBILE BOTTOM QUICK NAVIGATION BAR */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200/90 bg-white/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 gap-1">
          {mobileQuickItems.map((item) => {
            const Icon = ICON_MAP[item.icon] ?? LayoutDashboard;
            const isActive = activeHref === item.href;

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[10px] font-semibold transition-colors ${
                  isActive
                    ? "text-blue-600"
                    : "text-zinc-500 hover:text-zinc-900"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="portal-mobile-bottom-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-blue-50/90"
                  />
                )}
                <Icon className="relative z-10 h-4 w-4" />
                <span className="relative z-10 max-w-full truncate px-1">
                  {item.label.split(" ")[0]}
                </span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[10px] font-semibold text-zinc-500 transition-colors hover:bg-zinc-50 hover:text-zinc-900"
          >
            <Menu className="h-4 w-4" />
            <span>Menu</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
