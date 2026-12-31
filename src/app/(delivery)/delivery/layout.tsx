import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { PortalShell, type NavItem } from "@/components/layout/PortalShell";

const navItems: NavItem[] = [
  { label: "Dashboard", href: "/delivery", icon: "dashboard" },
  { label: "My Deliveries", href: "/delivery/orders", icon: "truck" },
  { label: "Earnings & Payouts", href: "/delivery/earnings", icon: "wallet" },
  { label: "Earnings Ledger", href: "/delivery/ledger", icon: "ledger" },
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
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-zinc-500">
          Loading Delivery Portal...
        </div>
      }
    >
      <DeliveryPortalGate>{children}</DeliveryPortalGate>
    </Suspense>
  );
}
