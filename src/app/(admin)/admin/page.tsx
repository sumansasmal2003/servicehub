"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Bike,
  Briefcase,
  Building2,
  Clock,
  IndianRupee,
  Layers,
  Loader2,
  Lock,
  Package,
  RefreshCw,
  ShieldCheck,
  Star,
  Users,
  Wallet,
} from "lucide-react";

interface OverviewData {
  actor: {
    name: string;
    role: string;
    permissions: string[];
  };
  metrics: {
    customersCount: number;
    ownersCount: number;
    techniciansCount: number;
    deliveryPartnersCount?: number;
    onlineDeliveryPartnersCount?: number;
    pendingDeliveryKycCount?: number;
    suspendedDeliveryPartnersCount?: number;
    suspendedUsersCount: number;
    totalBusinesses: number;
    pendingKycCount: number;
    suspendedBusinessesCount: number;
    activeServicesCount: number;
    activeProductsCount: number;
    activeBookingsCount: number;
    openOrdersCount: number;
    publishedReviewsCount: number;
    pendingPayoutsCount: number;
    pendingPayoutsAmount: number;
    totalGmv: number;
    totalCommission: number;
  };
  recentLogs: Array<{
    id: string;
    actorName: string;
    actorRole: string;
    action: string;
    summary: string;
    createdAt: string;
  }>;
}

export default function AdminOverviewPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/v1/admin/overview", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load admin overview.");
        return;
      }
      setData(json.data);
    } catch {
      setError("Network error while loading platform overview.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
        Loading platform overview...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex items-start gap-2.5 border border-red-600 bg-red-50 p-4 text-xs font-semibold text-red-700">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{error || "Unable to load admin metrics."}</span>
      </div>
    );
  }

  const { metrics, actor, recentLogs } = data;
  const deliveryCount = metrics.deliveryPartnersCount ?? 0;
  const onlineDeliveryCount = metrics.onlineDeliveryPartnersCount ?? 0;
  const pendingDeliveryKyc = metrics.pendingDeliveryKycCount ?? 0;
  const totalPendingKyc = metrics.pendingKycCount + pendingDeliveryKyc;

  const totalPortalUsers =
    metrics.customersCount +
    metrics.ownersCount +
    metrics.techniciansCount +
    deliveryCount;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            PLATFORM GOVERNANCE
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Platform Control Center
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Signed in as{" "}
            <strong className="text-zinc-950">{actor.name}</strong> (
            <span className="font-mono text-xs font-bold uppercase text-[#364c00]">
              {actor.role.replace(/_/g, " ")}
            </span>
            ). Manage governance across Customers, Businesses, Technicians, and
            Delivery Partners.
          </p>
        </div>

        <button
          type="button"
          onClick={loadOverview}
          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-zinc-950 transition-colors hover:bg-[#f7ffe6]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Metrics
        </button>
      </div>

      {/* Privacy Boundary Notice */}
      <div className="flex items-start gap-3 border-2 border-[#09090b] bg-[#f7ffe6] p-4 text-xs text-[#121900]">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
          <Lock className="h-3.5 w-3.5" />
        </span>
        <span className="leading-relaxed">
          <strong className="font-mono uppercase tracking-wider">
            Data Isolation Active:
          </strong>{" "}
          Admin controls cover platform users, business &amp; delivery partner
          KYC, storefronts, fleet status, commissions, disputes, moderation, and
          payouts. Private business CRM directories, offline quotations, manual
          invoices, and private booking chats remain strictly accessible only to
          their owning business.
        </span>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/admin/payouts"
          className="group border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Platform GMV
            </span>
            <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
              <IndianRupee className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-extrabold text-[#b3fc00]">
            ₹{metrics.totalGmv.toLocaleString("en-IN")}
          </p>
          <p className="mt-1.5 font-mono text-[11px] font-semibold text-zinc-300">
            Commission: ₹{metrics.totalCommission.toLocaleString("en-IN")}
          </p>
        </Link>

        <Link
          href="/admin/businesses"
          className="group border border-[#09090b] bg-white p-5 transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[4px_4px_0px_#09090b]"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Pending KYC Queue
            </span>
            <span className="flex h-8 w-8 items-center justify-center border border-amber-600 bg-amber-50 text-amber-800">
              <ShieldCheck className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-extrabold text-zinc-950">
            {totalPendingKyc}
          </p>
          <p className="mt-1.5 text-xs text-zinc-600">
            {metrics.pendingKycCount} business · {pendingDeliveryKyc} rider ·{" "}
            {metrics.suspendedBusinessesCount} suspended
          </p>
        </Link>

        <Link
          href="/admin/payouts"
          className="group border border-[#09090b] bg-white p-5 transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[4px_4px_0px_#09090b]"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Open Payouts
            </span>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f7ffe6] text-[#364c00] transition-colors group-hover:bg-[#b3fc00]">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-extrabold text-zinc-950">
            ₹{metrics.pendingPayoutsAmount.toLocaleString("en-IN")}
          </p>
          <p className="mt-1.5 text-xs text-zinc-600">
            {metrics.pendingPayoutsCount} request
            {metrics.pendingPayoutsCount === 1 ? "" : "s"} awaiting settlement
          </p>
        </Link>

        <Link
          href="/admin/users"
          className="group border border-[#09090b] bg-white p-5 transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[4px_4px_0px_#09090b]"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Portal Accounts
            </span>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b] transition-colors group-hover:bg-[#b3fc00]">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-extrabold text-zinc-950">
            {totalPortalUsers}
          </p>
          <p className="mt-1.5 text-xs text-zinc-600">
            {metrics.customersCount} cust · {metrics.ownersCount} biz ·{" "}
            {metrics.techniciansCount} tech · {deliveryCount} delivery
            {metrics.suspendedUsersCount > 0 && (
              <span className="ml-1 font-bold text-red-600">
                ({metrics.suspendedUsersCount} suspended)
              </span>
            )}
          </p>
        </Link>
      </div>

      {/* Operational Health Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Link
          href="/admin/operations"
          className="group flex items-center justify-between border border-[#09090b] bg-white p-4 transition-colors hover:bg-[#f7ffe6]"
        >
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Active Bookings
            </p>
            <p className="mt-1 font-mono text-xl font-extrabold text-zinc-950">
              {metrics.activeBookingsCount}
            </p>
          </div>
          <span className="flex h-9 w-9 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b] group-hover:bg-[#b3fc00]">
            <Briefcase className="h-4 w-4" />
          </span>
        </Link>

        <Link
          href="/admin/operations"
          className="group flex items-center justify-between border border-[#09090b] bg-white p-4 transition-colors hover:bg-[#f7ffe6]"
        >
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Open Orders
            </p>
            <p className="mt-1 font-mono text-xl font-extrabold text-zinc-950">
              {metrics.openOrdersCount}
            </p>
          </div>
          <span className="flex h-9 w-9 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b] group-hover:bg-[#b3fc00]">
            <Package className="h-4 w-4" />
          </span>
        </Link>

        <Link
          href="/admin/delivery-partners"
          className="group flex items-center justify-between border border-[#09090b] bg-white p-4 transition-colors hover:bg-[#f7ffe6]"
        >
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Delivery Fleet
            </p>
            <p className="mt-1 font-mono text-xl font-extrabold text-zinc-950">
              {deliveryCount}
            </p>
            <p className="font-mono text-[10px] font-bold text-[#364c00]">
              {onlineDeliveryCount} online · {pendingDeliveryKyc} KYC
            </p>
          </div>
          <span className="flex h-9 w-9 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b] group-hover:bg-[#b3fc00]">
            <Bike className="h-4 w-4" />
          </span>
        </Link>

        <Link
          href="/admin/moderation"
          className="group flex items-center justify-between border border-[#09090b] bg-white p-4 transition-colors hover:bg-[#f7ffe6]"
        >
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Live Catalog
            </p>
            <p className="mt-1 font-mono text-xl font-extrabold text-zinc-950">
              {metrics.activeServicesCount + metrics.activeProductsCount}
            </p>
            <p className="font-mono text-[10px] text-zinc-500">
              {metrics.activeServicesCount} svc · {metrics.activeProductsCount}{" "}
              prod
            </p>
          </div>
          <span className="flex h-9 w-9 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b] group-hover:bg-[#b3fc00]">
            <Layers className="h-4 w-4" />
          </span>
        </Link>

        <Link
          href="/admin/moderation"
          className="group flex items-center justify-between border border-[#09090b] bg-white p-4 transition-colors hover:bg-[#f7ffe6] sm:col-span-2 lg:col-span-1"
        >
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Published Reviews
            </p>
            <p className="mt-1 font-mono text-xl font-extrabold text-zinc-950">
              {metrics.publishedReviewsCount}
            </p>
          </div>
          <span className="flex h-9 w-9 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b] group-hover:bg-[#b3fc00]">
            <Star className="h-4 w-4" />
          </span>
        </Link>
      </div>

      {/* Quick Action Modules & Recent Audit Trail */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="border border-[#09090b] bg-white p-5">
          <h2 className="border-b border-zinc-200 pb-3 font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
            Governance Shortcuts
          </h2>
          <div className="mt-3.5 space-y-2 text-xs">
            {[
              {
                href: "/admin/users",
                label: "Manage Customers, Owners, Techs & Riders",
                icon: Users,
              },
              {
                href: "/admin/businesses",
                label: "Verify Business KYC, Storefronts & Rates",
                icon: Building2,
              },
              {
                href: "/admin/delivery-partners",
                label: "Verify, Suspend & Monitor Delivery Fleet",
                icon: Bike,
              },
              {
                href: "/admin/operations",
                label: "Intervene in Stuck Bookings & Orders",
                icon: Briefcase,
              },
              {
                href: "/admin/moderation",
                label: "Moderate Services, Products & Reviews",
                icon: Star,
              },
              {
                href: "/admin/payouts",
                label: "Approve & Settle Bank/UPI Payouts",
                icon: Wallet,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group flex items-center justify-between border border-zinc-300 bg-[#f5f6f2] px-3.5 py-2.5 font-bold text-zinc-900 transition-all hover:border-[#09090b] hover:bg-[#b3fc00] hover:text-[#09090b]"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0 text-[#486500] group-hover:text-[#09090b]" />
                    {item.label}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                </Link>
              );
            })}
          </div>
        </div>

        <div className="overflow-hidden border border-[#09090b] bg-white lg:col-span-2">
          <div className="flex items-center justify-between border-b-2 border-[#b3fc00] bg-[#09090b] px-5 py-4 text-white">
            <h2 className="flex items-center gap-2 font-mono text-xs font-extrabold uppercase tracking-[0.16em] text-[#b3fc00]">
              <Clock className="h-4 w-4" />
              Recent Admin Audit Activity
            </h2>
            <Link
              href="/admin/audit-logs"
              className="border border-zinc-700 bg-zinc-900 px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-zinc-200 hover:border-[#b3fc00] hover:text-[#b3fc00]"
            >
              Full Log →
            </Link>
          </div>

          <div className="p-5">
            {recentLogs.length === 0 ? (
              <p className="py-8 text-center text-xs font-semibold text-zinc-500">
                No governance actions logged yet.
              </p>
            ) : (
              <div className="divide-y divide-zinc-200 text-xs">
                {recentLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-start justify-between gap-2 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#121900]">
                          {log.action}
                        </span>
                        <span className="font-extrabold text-zinc-950">
                          {log.actorName}
                        </span>
                      </div>
                      <p className="mt-1.5 text-zinc-700">{log.summary}</p>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] font-semibold text-zinc-500">
                      {new Date(log.createdAt).toLocaleString("en-IN")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
