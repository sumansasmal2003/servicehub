"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Loader2,
  MapPin,
  Plus,
  Wrench,
} from "lucide-react";

interface OwnedBusiness {
  id: string;
  name: string;
  slug: string;
  description: string;
  contactEmail: string;
  contactPhone: string;
  address: { city: string; state: string; pincode: string };
  kycStatus: "pending" | "approved" | "rejected";
  rejectionReason: string;
  walletBalance: number;
  technicianCount: number;
  sector: { id: string; name: string } | null;
}

export default function BusinessHubPage() {
  const [businesses, setBusinesses] = useState<OwnedBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/v1/business", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok || !json.success) {
          setError(json.message || "Failed to load your businesses.");
          return;
        }
        setBusinesses(json.data.businesses);
      } catch {
        setError("Network error while loading businesses.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            WORKSPACE DIRECTORY
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Your Businesses
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Operate multiple businesses across AC, Painting, Electrical, and
            other sectors from one command hub.
          </p>
        </div>

        <Link
          href="/business/new"
          className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" />
          Register New Business
        </Link>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 border border-red-600 bg-red-50 p-4 text-xs font-semibold text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading your workspaces...
        </div>
      ) : businesses.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
            <Building2 className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-extrabold text-zinc-950">
            Register your first business
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-zinc-600">
            Choose a sector, pin your store GPS for 100 km service pincodes,
            submit KYC details, and start managing technicians, customers,
            products, quotations, and invoices.
          </p>
          <Link
            href="/business/new"
            className="mt-6 inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            Create Business Workspace
          </Link>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {businesses.map((biz) => (
            <div
              key={biz.id}
              className="group flex flex-col justify-between border border-[#09090b] bg-white transition-all duration-150 hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[5px_5px_0px_#09090b]"
            >
              <div className="p-5">
                <div className="flex items-start justify-between gap-2">
                  <span className="border border-[#09090b] bg-[#f7ffe6] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#121900]">
                    {biz.sector?.name || "General"}
                  </span>
                  <span
                    className={`border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                      biz.kycStatus === "approved"
                        ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                        : biz.kycStatus === "rejected"
                        ? "border-red-600 bg-red-50 text-red-700"
                        : "border-amber-600 bg-amber-50 text-amber-900"
                    }`}
                  >
                    KYC {biz.kycStatus}
                  </span>
                </div>

                <h3 className="mt-4 text-lg font-extrabold tracking-tight text-zinc-950">
                  {biz.name}
                </h3>

                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-zinc-600">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#486500]" />
                  <span>
                    {biz.address.city}, {biz.address.state} (
                    <span className="font-mono font-semibold text-zinc-900">
                      {biz.address.pincode}
                    </span>
                    )
                  </span>
                </p>

                {biz.kycStatus === "rejected" && biz.rejectionReason && (
                  <p className="mt-3.5 border border-red-600 bg-red-50 p-2.5 text-xs text-red-700">
                    <strong>KYC Feedback:</strong> {biz.rejectionReason}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-zinc-200 bg-[#f5f6f2] px-5 py-3.5">
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-zinc-700">
                  <Wrench className="h-3.5 w-3.5 text-[#486500]" />
                  {biz.technicianCount} Tech
                  {biz.technicianCount === 1 ? "" : "s"}
                </span>

                <Link
                  href={`/business/${biz.id}`}
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#09090b] transition-colors group-hover:bg-[#b3fc00]"
                >
                  Open
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
