"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  BarChart3,
  Bell,
  Bike,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  Home,
  Layers,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store,
  Truck,
  Users,
  Wallet,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { PortalSwitcher } from "@/components/layout/PortalSwitcher";

export type NavIconKey =
  | "dashboard"
  | "home"
  | "bookings"
  | "jobs"
  | "orders"
  | "products"
  | "services"
  | "customers"
  | "users"
  | "technicians"
  | "staff"
  | "billing"
  | "invoice"
  | "invoices"
  | "quotations"
  | "wallet"
  | "payouts"
  | "ledger"
  | "truck"
  | "delivery"
  | "reviews"
  | "settings"
  | "sectors"
  | "businesses"
  | "kyc"
  | "analytics"
  | "notifications"
  | "store"
  | "shield"
  | "audit"
  | "map";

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
  userRoleLabel?: string;
  navItems: NavItem[];
  sidebarTopSlot?: ReactNode;
  sidebarHeaderSlot?: ReactNode;
  headerRightSlot?: ReactNode;
  children: ReactNode;
}

const SIDEBAR_STORAGE_KEY = "sh_desktop_sidebar_collapsed";

const ICON_MAP: Record<NavIconKey, LucideIcon> = {
  dashboard: LayoutDashboard,
  home: Home,
  bookings: Calendar,
  jobs: Briefcase,
  orders: ShoppingBag,
  products: Package,
  services: Wrench,
  customers: Users,
  users: Users,
  technicians: Wrench,
  staff: Users,
  billing: ReceiptText,
  invoice: FileText,
  invoices: FileText,
  quotations: FileSpreadsheet,
  wallet: Wallet,
  payouts: Wallet,
  ledger: BookOpen,
  truck: Truck,
  delivery: Bike,
  reviews: Star,
  settings: Settings,
  sectors: Layers,
  businesses: Building2,
  kyc: ClipboardCheck,
  analytics: BarChart3,
  notifications: Bell,
  store: Store,
  shield: ShieldCheck,
  audit: ShieldCheck,
  map: MapPin,
};

function getInitials(name: string): string {
  const parts = (name || "U").trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return (parts[0] || "U").slice(0, 2).toUpperCase();
}

export function PortalShell({
  portalTitle,
  portalSubtitle,
  userName,
  userEmail,
  userRoleLabel,
  navItems,
  sidebarTopSlot,
  sidebarHeaderSlot,
  headerRightSlot,
  children,
}: PortalShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const resolvedSidebarSlot = sidebarTopSlot ?? sidebarHeaderSlot;

  // Hydrate saved desktop collapse state client-side
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === "1") setDesktopCollapsed(true);
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, []);

  const toggleDesktopSidebar = useCallback(() => {
    setDesktopCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  // Keyboard shortcut: Ctrl+B / Cmd+B toggles desktop sidebar
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        if (
          tag === "input" ||
          tag === "textarea" ||
          target?.isContentEditable
        ) {
          return;
        }
        e.preventDefault();
        toggleDesktopSidebar();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggleDesktopSidebar]);

  const activeHref = navItems.reduce<string | null>((best, item) => {
    const exact = pathname === item.href;
    const prefix = pathname.startsWith(`${item.href}/`);
    if (!exact && !prefix) return best;
    if (!best) return item.href;
    return item.href.length > best.length ? item.href : best;
  }, null);

  const activeNavItem = navItems.find((item) => item.href === activeHref);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/v1/auth/logout", { method: "POST" });
    } catch {
      // Redirect to login regardless
    } finally {
      window.location.assign("/login");
    }
  }

  function renderSidebarContent(options?: {
    onNavigate?: () => void;
    collapsed?: boolean;
  }) {
    const onNavigate = options?.onNavigate;
    const collapsed = Boolean(options?.collapsed);

    return (
      <div className="flex h-full flex-col bg-[#09090b] text-white">
        {/* Top #b3fc00 Hairline */}
        <div className="h-1 w-full shrink-0 bg-[#b3fc00]" />

        {/* Portal Brand Header */}
        <div
          className={`flex items-center border-b border-zinc-800 py-4 ${
            collapsed ? "justify-center px-2" : "justify-between px-5"
          }`}
        >
          <div
            className={`flex min-w-0 items-center ${
              collapsed ? "justify-center" : "gap-3"
            }`}
          >
            <button
              type="button"
              onClick={collapsed ? toggleDesktopSidebar : undefined}
              title={
                collapsed ? `${portalTitle} — Click to expand` : portalTitle
              }
              className={`flex h-9 w-9 shrink-0 items-center justify-center bg-[#b3fc00] font-mono text-xs font-black tracking-tight text-[#09090b] ${
                collapsed ? "cursor-pointer hover:bg-[#a1e300]" : "cursor-default"
              }`}
            >
              SH
            </button>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-extrabold tracking-tight text-white">
                  {portalTitle}
                </p>
                {portalSubtitle && (
                  <p className="truncate font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                    {portalSubtitle}
                  </p>
                )}
              </div>
            )}
          </div>

          {onNavigate && !collapsed && (
            <button
              type="button"
              onClick={onNavigate}
              aria-label="Close navigation"
              className="border border-zinc-800 p-1.5 text-zinc-400 hover:border-[#b3fc00] hover:text-[#b3fc00] lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Optional Workspace Switcher / Context Slot */}
        {resolvedSidebarSlot && (
          <div
            className={`border-b border-zinc-800 ${
              collapsed ? "flex justify-center px-2 py-3" : "px-4 py-3"
            }`}
          >
            {collapsed ? (
              <button
                type="button"
                onClick={toggleDesktopSidebar}
                title="Expand sidebar to switch workspace"
                aria-label="Expand sidebar to switch workspace"
                className="flex h-10 w-10 items-center justify-center border border-zinc-800 bg-zinc-950 text-zinc-300 transition-colors hover:border-[#b3fc00] hover:text-[#b3fc00]"
              >
                <Building2 className="h-4 w-4" />
              </button>
            ) : (
              resolvedSidebarSlot
            )}
          </div>
        )}

        {/* Navigation Links */}
        <nav
          className={`flex-1 space-y-1 overflow-y-auto py-4 ${
            collapsed ? "px-2" : "px-3"
          }`}
        >
          {!collapsed && (
            <p className="px-2 pb-2 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-500">
              Navigation
            </p>
          )}

          {navItems.map((item) => {
            const Icon = ICON_MAP[item.icon] ?? LayoutDashboard;
            const isActive = item.href === activeHref;
            const hasBadge = item.badge !== undefined && item.badge !== "";

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                title={collapsed ? item.label : undefined}
                aria-label={item.label}
                className={`group relative flex items-center border py-2.5 text-xs font-semibold transition-colors ${
                  collapsed
                    ? "justify-center px-0"
                    : "justify-between gap-2.5 px-3"
                } ${
                  isActive
                    ? "border-[#b3fc00] bg-[#b3fc00] font-bold text-[#09090b]"
                    : "border-transparent text-zinc-400 hover:border-zinc-800 hover:bg-zinc-900 hover:text-white"
                }`}
              >
                <span
                  className={`flex min-w-0 items-center ${
                    collapsed ? "justify-center" : "gap-2.5"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive
                        ? "text-[#09090b]"
                        : "text-zinc-500 group-hover:text-[#b3fc00]"
                    }`}
                  />
                  {!collapsed && (
                    <span className="truncate">{item.label}</span>
                  )}
                </span>

                {hasBadge &&
                  (collapsed ? (
                    <span
                      className={`absolute right-1.5 top-1.5 h-2 w-2 ${
                        isActive ? "bg-[#09090b]" : "bg-[#b3fc00]"
                      }`}
                    />
                  ) : (
                    <span
                      className={`px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                        isActive
                          ? "bg-[#09090b] text-[#b3fc00]"
                          : "bg-zinc-800 text-zinc-300"
                      }`}
                    >
                      {item.badge}
                    </span>
                  ))}
              </Link>
            );
          })}
        </nav>

        {/* User Profile & Sign Out Footer */}
        <div className={`border-t border-zinc-800 ${collapsed ? "p-2.5" : "p-4"}`}>
          {collapsed ? (
            <div className="flex flex-col items-center gap-2.5">
              <span
                title={`${userName}${userRoleLabel ? ` (${userRoleLabel})` : ""} · ${userEmail}`}
                className="flex h-9 w-9 items-center justify-center border border-[#b3fc00]/50 bg-[#b3fc00]/15 font-mono text-xs font-extrabold text-[#b3fc00]"
              >
                {getInitials(userName)}
              </span>

              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                title="Sign Out"
                aria-label="Sign Out"
                className="flex h-9 w-9 items-center justify-center border border-zinc-800 bg-zinc-950 text-zinc-300 transition-colors hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b] disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 border border-zinc-800 bg-zinc-950 p-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#b3fc00]/50 bg-[#b3fc00]/15 font-mono text-xs font-extrabold text-[#b3fc00]">
                  {getInitials(userName)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-xs font-bold text-white">
                      {userName}
                    </p>
                    {userRoleLabel && (
                      <span className="shrink-0 bg-[#b3fc00] px-1.5 py-0.5 font-mono text-[9px] font-extrabold uppercase text-[#09090b]">
                        {userRoleLabel}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-[11px] text-zinc-500">
                    {userEmail}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                className="mt-2.5 flex w-full items-center justify-center gap-2 border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-semibold text-zinc-300 transition-colors hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b] disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                {loggingOut ? "Signing out..." : "Sign Out"}
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#f5f6f2] text-zinc-950">
      {/* Desktop Collapsible Fixed Sidebar */}
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 border-r border-zinc-900 transition-[width] duration-200 ease-out lg:block ${
          desktopCollapsed ? "w-[72px]" : "w-64"
        }`}
      >
        {renderSidebarContent({ collapsed: desktopCollapsed })}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-zinc-950/65"
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "tween", duration: 0.2 }}
              className="relative z-10 h-full w-72 max-w-[85vw] border-r border-zinc-900"
            >
              {renderSidebarContent({
                onNavigate: () => setMobileOpen(false),
                collapsed: false,
              })}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Crisp White Architectural Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-zinc-300 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            {/* Mobile Drawer Trigger */}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-9 w-9 items-center justify-center border border-zinc-900 bg-[#b3fc00] text-[#09090b] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            {/* Desktop Collapse / Expand Trigger */}
            <button
              type="button"
              onClick={toggleDesktopSidebar}
              aria-label={
                desktopCollapsed ? "Expand sidebar" : "Collapse sidebar"
              }
              title={
                desktopCollapsed
                  ? "Expand sidebar (Ctrl+B)"
                  : "Collapse sidebar (Ctrl+B)"
              }
              className="hidden h-9 w-9 items-center justify-center border border-[#09090b] bg-white text-[#09090b] transition-colors hover:bg-[#b3fc00] lg:flex"
            >
              {desktopCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>

            <div className="min-w-0">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#486500]">
                {portalTitle}
              </p>
              <p className="truncate text-sm font-extrabold tracking-tight text-zinc-950">
                {activeNavItem?.label ?? portalTitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {headerRightSlot}

            {/* Multi-Portal Switcher */}
            <PortalSwitcher />

            {/* Live Notification Bell */}
            <NotificationBell />

            <div className="hidden items-center gap-2 border border-zinc-300 bg-[#f7ffe6] px-3 py-1.5 sm:flex">
              <span className="h-2 w-2 bg-[#09090b]" />
              <span className="font-mono text-[11px] font-bold text-[#121900]">
                {userName}
              </span>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
