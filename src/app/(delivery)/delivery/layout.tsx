import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { PortalShell, type NavItem } from "@/components/layout/PortalShell";

const navItems: NavItem[] = [
  { label: "Dashboard", href: "/delivery", icon: "dashboard" },
  { label: "My Deliveries", href: "/delivery/orders", icon: "truck" },
  { label: "Earnings & Payouts", href: "/delivery/earnings", icon: "wallet" },
  { label: "Earnings Ledger", href: "/delivery/ledger", icon: "ledger" },
  { label: "COD Cash", href: "/delivery/cod", icon: "billing" },
  { label: "Payouts", href: "/delivery/payouts", icon: "billing" }
];

async function DeliveryPortalGate({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session || session.role !== "delivery_partner") {
    redirect("/login?portal=delivery&next=/delivery");
  }

  return (
    <PortalShell
      portalTitle="Delivery Portal"
      portalSubtitle="Hyperlocal Fleet"
      userName={session.name}
      userEmail={session.email}
      userRoleLabel="Delivery"
      navItems={navItems}
    >
      {children}
    </PortalShell>
  );
}

export default function DeliveryPortalLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f5f6f2] px-4">
          <div className="flex items-center gap-3 border border-[#09090b] bg-white px-5 py-3.5 shadow-[4px_4px_0px_#09090b]">
            <span className="h-3 w-3 animate-pulse border border-[#09090b] bg-[#b3fc00]" />
            <span className="font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b]">
              Loading Delivery Portal...
            </span>
          </div>
        </div>
      }
    >
      <DeliveryPortalGate>{children}</DeliveryPortalGate>
    </Suspense>
  );
}
