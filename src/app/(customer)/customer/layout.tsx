import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { PortalShell, type NavItem } from "@/components/layout/PortalShell";

const CUSTOMER_NAV: NavItem[] = [
  { label: "Explore Services", href: "/customer", icon: "sectors" },
  { label: "My Bookings", href: "/customer/bookings", icon: "jobs" },
  { label: "Shop Products", href: "/customer/products", icon: "orders" },
  { label: "My Orders", href: "/customer/orders", icon: "products" },
  { label: "Quotations & Invoices", href: "/customer/billing", icon: "invoice" },
  { label: "AMC Plans", href: "/customer/amc", icon: "services" },
  { label: "Rewards & Promos", href: "/customer/rewards", icon: "billing" },
  { label: "Disputes & Refunds", href: "/customer/disputes", icon: "billing" }
];

async function CustomerShellGate({ children }: { children: ReactNode }) {
  const session = await getSession();

  if (!session) {
    redirect("/login?next=/customer");
  }

  if (session.role !== "customer") {
    redirect("/");
  }

  return (
    <PortalShell
      portalTitle="ServiceHub"
      portalSubtitle="Customer Portal"
      userName={session.name}
      userEmail={session.email}
      userRoleLabel="Customer"
      navItems={CUSTOMER_NAV}
    >
      {children}
    </PortalShell>
  );
}

export default function CustomerLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f5f6f2] px-4">
          <div className="flex items-center gap-3 border border-[#09090b] bg-white px-5 py-3.5 shadow-[4px_4px_0px_#09090b]">
            <span className="h-3 w-3 animate-pulse border border-[#09090b] bg-[#b3fc00]" />
            <span className="font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b]">
              Loading Customer Portal...
            </span>
          </div>
        </div>
      }
    >
      <CustomerShellGate>{children}</CustomerShellGate>
    </Suspense>
  );
}
