"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Ban } from "lucide-react";
import { PortalShell, type NavItem } from "@/components/layout/PortalShell";
import {
  BusinessSwitcher,
  type SwitcherBusinessItem,
} from "@/components/business/BusinessSwitcher";

interface BusinessPortalShellProps {
  userName: string;
  userEmail: string;
  businesses: SwitcherBusinessItem[];
  children: ReactNode;
}

export function BusinessPortalShell({
  userName,
  userEmail,
  businesses,
  children,
}: BusinessPortalShellProps) {
  const pathname = usePathname();

  const segments = pathname.split("/").filter(Boolean);
  const candidateId =
    segments[0] === "business" && segments[1] && segments[1] !== "new"
      ? segments[1]
      : null;

  const activeBusiness =
    businesses.find((b) => b.id === candidateId) ?? null;

  const isSuspended = activeBusiness?.isActive === false;

  const navItems: NavItem[] = activeBusiness
    ? [
        {
          label: "Workspace Overview",
          href: `/business/${activeBusiness.id}`,
          icon: "dashboard",
        },
        {
          label: "Bookings & Dispatch",
          href: `/business/${activeBusiness.id}/bookings`,
          icon: "jobs",
        },
        {
          label: "Customers (CRM)",
          href: `/business/${activeBusiness.id}/customers`,
          icon: "users",
        },
        {
          label: "Quotations & Invoices",
          href: `/business/${activeBusiness.id}/billing`,
          icon: "invoice",
        },
        {
          label: "Services Catalog",
          href: `/business/${activeBusiness.id}/services`,
          icon: "sectors",
        },
        {
          label: "Technicians",
          href: `/business/${activeBusiness.id}/technicians`,
          icon: "technicians",
        },
        {
          label: "Products & Orders",
          href: `/business/${activeBusiness.id}/products`,
          icon: "products",
        },
        {
          label: "Promotions & Boosts",
          href: `/business/${activeBusiness.id}/promotions`,
          icon: "analytics",
          badge: "ADS",
        },
        {
          label: "Pro Plan & Analytics",
          href: `/business/${activeBusiness.id}/subscription`,
          icon: "store",
          badge: "PRO",
        },
        {
          label: "Reviews & Ratings",
          href: `/business/${activeBusiness.id}/reviews`,
          icon: "reviews",
        },
        {
          label: "Payouts & Wallet",
          href: `/business/${activeBusiness.id}/payouts`,
          icon: "wallet",
        },
        {
          label: "Delivery Fleet",
          href: `/business/${activeBusiness.id}/delivery`,
          icon: "truck",
        },
        {
          label: "Revenue Ledger",
          href: `/business/${activeBusiness.id}/ledger`,
          icon: "ledger",
        },
        {
          label: "COD Reconciliation",
          href: `/business/${activeBusiness.id}/cod`,
          icon: "billing",
        },
        {
          label: "AMC Plans",
          href: `/business/${activeBusiness.id}/amc`,
          icon: "services",
        },
        {
          label: "Coupons",
          href: `/business/${activeBusiness.id}/coupons`,
          icon: "billing",
        },
        {
          label: "Tax & GST",
          href: `/business/${activeBusiness.id}/tax-reports`,
          icon: "quotations",
        },
        {
          label: "Disputes",
          href: `/business/${activeBusiness.id}/disputes`,
          icon: "shield",
        },
        {
          label: "Warranty Claims",
          href: `/business/${activeBusiness.id}/warranty`,
          icon: "shield",
        },
        {
          label: "Business Settings",
          href: `/business/${activeBusiness.id}/settings`,
          icon: "settings",
        },
      ]
    : [
        { label: "All Businesses", href: "/business", icon: "businesses" },
        { label: "Register Business", href: "/business/new", icon: "dashboard" },
      ];

  return (
    <PortalShell
      portalTitle="Business Hub"
      portalSubtitle={
        activeBusiness ? activeBusiness.sectorName : "Multi-Sector Panel"
      }
      userName={userName}
      userEmail={userEmail}
      userRoleLabel="Owner"
      navItems={navItems}
      sidebarTopSlot={
        <BusinessSwitcher
          businesses={businesses}
          activeBusinessId={activeBusiness?.id ?? null}
        />
      }
    >
      {isSuspended && activeBusiness && (
        <div
          role="alert"
          className="mb-6 border-2 border-red-600 bg-red-50 p-4 shadow-[5px_5px_0px_#09090b] sm:p-5"
        >
          <div className="flex items-start gap-3.5">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center border border-red-700 bg-red-600 text-white">
              <Ban className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="bg-red-600 px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-white">
                  SUSPENDED
                </span>
                <h2 className="text-sm font-extrabold text-red-950">
                  Storefront Suspended by Platform Administration
                </h2>
                {activeBusiness.suspendedAt && (
                  <span className="border border-red-300 bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-red-800">
                    Since{" "}
                    {new Date(activeBusiness.suspendedAt).toLocaleDateString(
                      "en-IN"
                    )}
                  </span>
                )}
              </div>

              <p className="mt-2 text-xs leading-relaxed text-red-900">
                <strong>{activeBusiness.name}</strong> is currently hidden from
                the Customer Marketplace—customers cannot discover your
                services/products or place new bookings and orders while
                suspended.
              </p>

              <div className="mt-3 border border-red-300 bg-white px-3.5 py-2.5 text-xs text-red-950">
                <strong className="font-mono text-[10px] uppercase tracking-wider text-red-700">
                  Suspension Reason:
                </strong>{" "}
                {activeBusiness.suspensionReason ||
                  "Suspended pending administrative review. Please check your email or contact platform support."}
              </div>
            </div>
          </div>
        </div>
      )}

      {children}
    </PortalShell>
  );
}
