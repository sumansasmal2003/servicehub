import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { PortalShell, type NavItem } from "@/components/layout/PortalShell";

const TECHNICIAN_NAV: NavItem[] = [
  { label: "Dashboard & Offers", href: "/technician", icon: "dashboard" },
  { label: "My Jobs & Execution", href: "/technician/jobs", icon: "jobs" },
  { label: "Earnings & Payouts", href: "/technician/earnings", icon: "wallet" },
  { label: "Earnings Ledger", href: "/technician/ledger", icon: "ledger" },
  { label: "Ratings & Reviews", href: "/technician/reviews", icon: "reviews" },
  { label: "Account & Security", href: "/technician/settings", icon: "settings" },
];

async function TechnicianShellGate({ children }: { children: ReactNode }) {
  const session = await getSession();

  if (!session) {
    redirect("/login?next=/technician");
  }

  if (session.role !== "technician") {
    redirect("/");
  }

  return (
    <PortalShell
      portalTitle="Field Pro"
      portalSubtitle="Technician Portal"
      userName={session.name}
      userEmail={session.email}
      userRoleLabel="Technician"
      navItems={TECHNICIAN_NAV}
    >
      {children}
    </PortalShell>
  );
}

export default function TechnicianLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f5f6f2] px-4">
          <div className="flex items-center gap-3 border border-[#09090b] bg-white px-5 py-3.5 shadow-[4px_4px_0px_#09090b]">
            <span className="h-3 w-3 animate-pulse border border-[#09090b] bg-[#b3fc00]" />
            <span className="font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b]">
              Loading Technician Portal...
            </span>
          </div>
        </div>
      }
    >
      <TechnicianShellGate>{children}</TechnicianShellGate>
    </Suspense>
  );
}
