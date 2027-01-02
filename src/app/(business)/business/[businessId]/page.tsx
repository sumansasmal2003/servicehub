"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  MapPin,
  Package,
  Settings,
  UserPlus,
  Wallet,
  Wrench,
} from "lucide-react";
import { StorefrontShareKit } from "@/components/business/StorefrontShareKit";

interface WorkspaceData {
  business: {
    id: string;
    name: string;
    slug: string;
    description: string;
    contactEmail: string;
    contactPhone: string;
    address: { line1: string; city: string; state: string; pincode: string };
    servicePincodes: string[];
    kyc: { status: "pending" | "approved" | "rejected"; rejectionReason?: string };
    commissionRate?: number;
    walletBalance: number;
    sector: { name: string; defaultCommissionRate?: number } | null;
  };
  stats: {
    totalTechnicians: number;
    availableTechnicians: number;
    activeServices: number;
    activeBookings: number;
    activeProducts: number;
    pendingOrders: number;
    openQuotations?: number;
    totalQuotations?: number;
    pendingInvoices?: number;
    unpaidInvoices?: number;
  };
}

export default function BusinessWorkspaceOverviewPage() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;

  const [data, setData] = useState<WorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError("");
      try {
        const res = await fetch(`/api/v1/business/${businessId}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          setError(json.message || "Unable to load business workspace.");
          return;
        }
        setData(json.data);
      } catch {
        setError("Network error while loading workspace.");
      } finally {
        setLoading(false);
      }
    }
    if (businessId) load();
  }, [businessId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
        Loading business workspace...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="border border-red-600 bg-red-50 p-5 text-xs font-semibold text-red-700">
        {error || "Workspace unavailable."}
      </div>
    );
  }

  const { business, stats } = data;
  const commissionRate =
    business.commissionRate ?? business.sector?.defaultCommissionRate ?? 10;
  const quoteCount = stats.openQuotations ?? stats.totalQuotations ?? 0;
  const unpaidCount = stats.pendingInvoices ?? stats.unpaidInvoices ?? 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
              {business.sector?.name || "WORKSPACE"}
            </span>
            <span className="border border-zinc-300 bg-white px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              COMMISSION: {commissionRate}%
            </span>
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            {business.name}
          </h1>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-600">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#486500]" />
            <span>
              {business.address.line1}, {business.address.city},{" "}
              {business.address.state} ({business.address.pincode})
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href={`/business/${business.id}/technicians`}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
          >
            <UserPlus className="h-4 w-4" />
            Onboard Technician
          </Link>
          <Link
            href={`/business/${business.id}/settings`}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-zinc-950 transition-colors hover:bg-[#f7ffe6]"
          >
            <Settings className="h-4 w-4" />
            Settings
          </Link>
        </div>
      </div>

      {/* KYC Status Banner */}
      {business.kyc.status === "pending" && (
        <div className="flex items-start gap-3 border-2 border-amber-600 bg-amber-50 p-4 text-xs text-amber-950">
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <p className="font-mono text-[11px] font-extrabold uppercase tracking-wider">
              KYC Verification Pending
            </p>
            <p className="mt-1 leading-relaxed text-amber-900">
              An admin is reviewing your business submission. You can onboard
              technicians and configure your workspace now; public marketplace
              visibility unlocks upon approval.
            </p>
          </div>
        </div>
      )}

      {business.kyc.status === "approved" && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-[#09090b] bg-[#f7ffe6] px-4 py-3 text-xs text-[#121900]">
          <span className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#486500]" />
            <span>
              <strong className="font-extrabold uppercase">
                Verified Business:
              </strong>{" "}
              KYC approved and ready for live operations.
            </span>
          </span>
          {business.slug && (
            <Link
              href={`/store/${business.slug}`}
              target="_blank"
              className="inline-flex items-center gap-1 border border-[#09090b] bg-[#b3fc00] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300]"
            >
              Open Live Storefront
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          )}
        </div>
      )}

      {business.kyc.status === "rejected" && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-red-600 bg-red-50 p-4 text-xs text-red-900">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div>
              <p className="font-mono text-[11px] font-extrabold uppercase tracking-wider">
                KYC Verification Rejected
              </p>
              <p className="mt-1">
                {business.kyc.rejectionReason ||
                  "Please review your business details and resubmit."}
              </p>
            </div>
          </div>
          <Link
            href={`/business/${business.id}/settings`}
            className="border border-red-700 bg-red-600 px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase tracking-wider text-white hover:bg-red-700"
          >
            Fix &amp; Resubmit KYC
          </Link>
        </div>
      )}

      {/* Workspace KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href={`/business/${business.id}/technicians`}
          className="group border border-[#09090b] bg-white p-5 transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[4px_4px_0px_#09090b]"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Active Technicians
            </span>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b] transition-colors group-hover:bg-[#b3fc00]">
              <Wrench className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-4 font-mono text-3xl font-extrabold text-zinc-950">
            {stats.totalTechnicians}
          </p>
          <p className="mt-1.5 text-xs font-medium text-zinc-600">
            {stats.availableTechnicians} currently available
          </p>
        </Link>

        <Link
          href={`/business/${business.id}/bookings`}
          className="group border border-[#09090b] bg-white p-5 transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[4px_4px_0px_#09090b]"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Services &amp; Bookings
            </span>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b] transition-colors group-hover:bg-[#b3fc00]">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-4 font-mono text-3xl font-extrabold text-zinc-950">
            {stats.activeServices}
          </p>
          <p className="mt-1.5 text-xs font-medium text-zinc-600">
            {stats.activeBookings} active booking
            {stats.activeBookings === 1 ? "" : "s"}
          </p>
        </Link>

        <Link
          href={`/business/${business.id}/products`}
          className="group border border-[#09090b] bg-white p-5 transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[4px_4px_0px_#09090b]"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Products &amp; Orders
            </span>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b] transition-colors group-hover:bg-[#b3fc00]">
              <Package className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-4 font-mono text-3xl font-extrabold text-zinc-950">
            {stats.activeProducts}
          </p>
          <p className="mt-1.5 text-xs font-medium text-zinc-600">
            {stats.pendingOrders} open order
            {stats.pendingOrders === 1 ? "" : "s"} · {quoteCount} quote
            {quoteCount === 1 ? "" : "s"}
          </p>
        </Link>

        <Link
          href={`/business/${business.id}/billing`}
          className="group border border-[#09090b] bg-[#09090b] p-5 text-white transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[4px_4px_0px_#b3fc00]"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Wallet Balance
            </span>
            <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-4 font-mono text-3xl font-extrabold text-[#b3fc00]">
            ₹{(business.walletBalance ?? 0).toLocaleString("en-IN")}
          </p>
          <p className="mt-1.5 text-xs font-medium text-zinc-400">
            {unpaidCount} unpaid invoice{unpaidCount === 1 ? "" : "s"}
          </p>
        </Link>
      </div>

            {/* Public Storefront Share Kit & Live View/Share Analytics */}
      <StorefrontShareKit
        businessId={business.id}
        businessName={business.name}
        slug={business.slug}
        city={business.address.city}
        sectorName={business.sector?.name}
        kycApproved={business.kyc.status === "approved"}
      />


      {/* Service Coverage */}
      <div className="border border-[#09090b] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3.5">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-zinc-950">
            <span className="flex h-7 w-7 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
              <FileText className="h-3.5 w-3.5" />
            </span>
            Serviceable Pincodes ({business.servicePincodes.length})
          </h2>
          <Link
            href={`/business/${business.id}/settings`}
            className="border border-[#09090b] bg-[#f7ffe6] px-3 py-1 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#b3fc00]"
          >
            Edit Coverage
          </Link>
        </div>

        {business.servicePincodes.length === 0 ? (
          <p className="mt-4 text-xs text-zinc-500">
            No service pincodes configured yet. Open Settings to auto-fill a
            100 km radius from your store GPS.
          </p>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            {business.servicePincodes.slice(0, 60).map((pin) => (
              <span
                key={pin}
                className="border border-zinc-300 bg-[#f5f6f2] px-2.5 py-1 font-mono text-xs font-bold text-zinc-900"
              >
                {pin}
              </span>
            ))}
            {business.servicePincodes.length > 60 && (
              <span className="border border-[#09090b] bg-[#b3fc00] px-2.5 py-1 font-mono text-xs font-extrabold text-[#09090b]">
                +{business.servicePincodes.length - 60} MORE
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
