import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { User } from "@/models/User";
import { PortalShell, type NavItem } from "@/components/layout/PortalShell";

async function AdminShellGate({ children }: { children: ReactNode }) {
  const session = await getSession();

  if (!session) {
    redirect("/login?next=/admin");
  }

  if (session.role !== "super_admin" && session.role !== "admin") {
    redirect("/");
  }

  await connectDB();
  const liveUser = await User.findById(session.userId)
    .select("name email role permissions status")
    .lean();

  if (
    !liveUser ||
    liveUser.status !== "active" ||
    (liveUser.role !== "super_admin" && liveUser.role !== "admin")
  ) {
    redirect("/login?next=/admin");
  }

  const isSuper = liveUser.role === "super_admin";
  const perms = new Set(liveUser.permissions || []);
  const can = (p: string) => isSuper || perms.has(p as never);

  const navItems: NavItem[] = [
    { label: "Control Overview", href: "/admin", icon: "dashboard" },
    { label: "Financial Ledger", href: "/admin/ledger", icon: "ledger" },
    { label: "Tech SLA & Bans", href: "/admin/technician-sla", icon: "kyc" },
    { label: "Promos & Referrals", href: "/admin/promos", icon: "billing" },
    { label: "Tax & GST", href: "/admin/tax-reports", icon: "billing" },
    { label: "Disputes & Refunds", href: "/admin/disputes", icon: "kyc" },
  ];

  if (can("manage_moderation") || can("manage_disputes")) {
    navItems.push({
      label: "All Users & Roles",
      href: "/admin/users",
      icon: "users",
    });
  }

  if (can("manage_kyc") || can("manage_moderation")) {
    navItems.push(
      {
        label: "Businesses & KYC",
        href: "/admin/businesses",
        icon: "businesses",
      },
      {
        label: "Delivery Partners",
        href: "/admin/delivery-partners",
        icon: "truck",
      }
    );
  }

  if (can("manage_disputes")) {
    navItems.push({
      label: "Operations & Disputes",
      href: "/admin/operations",
      icon: "jobs",
    });
  }

  if (can("manage_moderation")) {
    navItems.push({
      label: "Catalog & Reviews",
      href: "/admin/moderation",
      icon: "reviews",
    });
  }

  if (can("manage_sectors")) {
    navItems.push({
      label: "Sectors & Rates",
      href: "/admin/sectors",
      icon: "sectors",
    });
  }

  if (can("manage_payouts")) {
    navItems.push(
      {
        label: "Payouts & Finance",
        href: "/admin/payouts",
        icon: "wallet",
      },
      {
        label: "Ads & Pro Plans",
        href: "/admin/monetization",
        icon: "analytics",
      }
    );
  }

  if (isSuper) {
    navItems.push({
      label: "Admin Team",
      href: "/admin/admins",
      icon: "settings",
    });
  }

  navItems.push({
    label: "Audit Logs",
    href: "/admin/audit-logs",
    icon: "audit",
  });

  return (
    <PortalShell
      portalTitle="Admin Console"
      portalSubtitle="Platform Governance"
      userName={liveUser.name}
      userEmail={liveUser.email}
      userRoleLabel={isSuper ? "Super Admin" : "Admin"}
      navItems={navItems}
    >
      {children}
    </PortalShell>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f5f6f2] px-4">
          <div className="flex items-center gap-3 border border-[#09090b] bg-white px-5 py-3.5 shadow-[4px_4px_0px_#09090b]">
            <span className="h-3 w-3 animate-pulse border border-[#09090b] bg-[#b3fc00]" />
            <span className="font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b]">
              Loading Admin Console...
            </span>
          </div>
        </div>
      }
    >
      <AdminShellGate>{children}</AdminShellGate>
    </Suspense>
  );
}
