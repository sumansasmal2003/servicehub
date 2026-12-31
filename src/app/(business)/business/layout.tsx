import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { Business } from "@/models/Business";
import "@/models/Sector";
import { BusinessPortalShell } from "@/components/business/BusinessPortalShell";
import type { SwitcherBusinessItem } from "@/components/business/BusinessSwitcher";

async function BusinessShellGate({ children }: { children: ReactNode }) {
  const session = await getSession();

  if (!session) {
    redirect("/login?next=/business");
  }

  if (session.role !== "business_owner") {
    redirect("/");
  }

  await connectDB();

  const docs = await Business.find({ ownerId: session.userId })
    .populate("sectorId", "name")
    .select(
      "name slug kyc.status isActive suspensionReason suspendedAt sectorId"
    )
    .sort({ createdAt: -1 })
    .lean();

  const businesses: SwitcherBusinessItem[] = docs.map((b) => {
    const sector = b.sectorId as unknown as { name?: string } | null;
    return {
      id: b._id.toString(),
      name: b.name,
      sectorName: sector?.name ?? "Business",
      kycStatus: b.kyc.status,
      isActive: b.isActive,
      suspensionReason: b.suspensionReason || "",
      suspendedAt: b.suspendedAt ? new Date(b.suspendedAt).toISOString() : null,
    };
  });

  return (
    <BusinessPortalShell
      userName={session.name}
      userEmail={session.email}
      businesses={businesses}
    >
      {children}
    </BusinessPortalShell>
  );
}

export default function BusinessLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f5f6f2] px-4">
          <div className="flex items-center gap-3 border border-[#09090b] bg-white px-5 py-3.5 shadow-[4px_4px_0px_#09090b]">
            <span className="h-3 w-3 animate-pulse border border-[#09090b] bg-[#b3fc00]" />
            <span className="font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b]">
              Loading Business Hub...
            </span>
          </div>
        </div>
      }
    >
      <BusinessShellGate>{children}</BusinessShellGate>
    </Suspense>
  );
}
