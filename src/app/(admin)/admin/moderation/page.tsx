"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  Package,
  Power,
  Search,
  Star,
  Wrench,
} from "lucide-react";
import { StarRating } from "@/components/reviews/StarRating";

interface ModService {
  id: string;
  title: string;
  pricingType: string;
  basePrice: number;
  totalBookings: number;
  isActive: boolean;
  businessName: string;
  sectorName: string;
  createdAt: string;
}

interface ModProduct {
  id: string;
  title: string;
  brand: string;
  price: number;
  stockQty: number;
  isActive: boolean;
  businessName: string;
  sectorName: string;
  createdAt: string;
}

interface ModReview {
  id: string;
  sourceType: "booking" | "order";
  sourceNumber: string;
  businessName: string;
  customerName: string;
  technicianName: string | null;
  businessRating: number;
  technicianRating: number | null;
  comment: string;
  status: "published" | "hidden";
  createdAt: string;
}

export default function AdminModerationPage() {
  const [tab, setTab] = useState<"services" | "products" | "reviews">(
    "services"
  );
  const [q, setQ] = useState("");
  const [services, setServices] = useState<ModService[]>([]);
  const [products, setProducts] = useState<ModProduct[]>([]);
  const [reviews, setReviews] = useState<ModReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [promptTarget, setPromptTarget] = useState<{
    targetType: "service" | "product" | "review";
    targetId: string;
  } | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ tab });
      if (q.trim() && tab !== "reviews") params.set("q", q.trim());

      const res = await fetch(
        `/api/v1/admin/moderation?${params.toString()}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load moderation queue.");
        return;
      }

      if (tab === "services") setServices(json.data.services || []);
      else if (tab === "products") setProducts(json.data.products || []);
      else setReviews(json.data.reviews || []);
    } catch {
      setError("Network error while loading moderation items.");
    } finally {
      setLoading(false);
    }
  }, [tab, q]);

  useEffect(() => {
    const timer = setTimeout(loadData, 250);
    return () => clearTimeout(timer);
  }, [loadData]);

  async function moderate(
    targetType: "service" | "product" | "review",
    targetId: string,
    enable: boolean,
    modReason = ""
  ) {
    setBusyId(targetId);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/v1/admin/moderation", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType,
          targetId,
          enable,
          reason: modReason,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Moderation update failed.");
        return;
      }
      setNotice(json.data.message);
      setPromptTarget(null);
      setReason("");
      await loadData();
    } catch {
      setError("Network error while updating item.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            TRUST &amp; SAFETY
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Catalog &amp; Reviews Moderation
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Pause or restore public marketplace listings and moderate abusive
            reviews with automatic star-rating recalculation.
          </p>
        </div>

        <div className="inline-flex border border-[#09090b] bg-white p-0.5">
          {[
            { key: "services" as const, label: "Services", icon: Layers },
            { key: "products" as const, label: "Products", icon: Package },
            { key: "reviews" as const, label: "Reviews", icon: Star },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setTab(item.key);
                  setPromptTarget(null);
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 font-mono text-xs font-extrabold uppercase tracking-wider transition-colors ${
                  tab === item.key
                    ? "bg-[#b3fc00] text-[#09090b]"
                    : "text-zinc-600 hover:text-zinc-950"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {tab !== "reviews" && (
        <div className="border border-[#09090b] bg-white p-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={`Search ${tab} by title...`}
              className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 border border-red-600 bg-red-50 p-3.5 text-xs font-semibold text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2.5 border border-[#09090b] bg-[#f7ffe6] p-3.5 text-xs font-semibold text-[#121900]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#486500]" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading {tab}...
        </div>
      ) : tab === "services" ? (
        services.length === 0 ? (
          <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center text-xs font-bold text-zinc-600">
            No services found.
          </div>
        ) : (
          <div className="space-y-4">
            {services.map((s) => {
              const isBusy = busyId === s.id;
              const isPrompt =
                promptTarget?.targetType === "service" &&
                promptTarget.targetId === s.id;

              return (
                <div
                  key={s.id}
                  className="border border-[#09090b] bg-white p-4 transition-shadow hover:shadow-[4px_4px_0px_#09090b] sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-zinc-950">
                          {s.title}
                        </span>
                        <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-[#121900]">
                          {s.sectorName}
                        </span>
                        <span
                          className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                            s.isActive
                              ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                              : "border-red-600 bg-red-50 text-red-700"
                          }`}
                        >
                          {s.isActive ? "Active" : "Paused"}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-zinc-600">
                        Business:{" "}
                        <strong className="text-zinc-950">
                          {s.businessName}
                        </strong>{" "}
                        ·{" "}
                        <span className="font-mono font-bold text-zinc-900">
                          {s.pricingType === "quote"
                            ? "Quote-based"
                            : `₹${s.basePrice.toLocaleString("en-IN")} (${s.pricingType})`}
                        </span>{" "}
                        · {s.totalBookings} bookings
                      </p>
                    </div>

                    {s.isActive ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setPromptTarget({
                            targetType: "service",
                            targetId: s.id,
                          });
                          setReason("");
                        }}
                        className="inline-flex items-center gap-1.5 border border-red-600 bg-white px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-red-600 hover:bg-red-50 disabled:opacity-55"
                      >
                        <Power className="h-3.5 w-3.5" />
                        Pause Listing
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => moderate("service", s.id, true)}
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                      >
                        <Power className="h-3.5 w-3.5" />
                        Restore Listing
                      </button>
                    )}
                  </div>

                  {isPrompt && (
                    <div className="mt-3.5 border-2 border-red-600 bg-red-50 p-3.5">
                      <input
                        type="text"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Reason for pausing this service (emailed to business)..."
                        className="w-full border border-red-400 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                      <div className="mt-2.5 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setPromptTarget(null)}
                          className="border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || reason.trim().length < 4}
                          onClick={() =>
                            moderate("service", s.id, false, reason.trim())
                          }
                          className="border border-red-700 bg-red-600 px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase text-white hover:bg-red-700 disabled:opacity-55"
                        >
                          Confirm Pause
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : tab === "products" ? (
        products.length === 0 ? (
          <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center text-xs font-bold text-zinc-600">
            No products found.
          </div>
        ) : (
          <div className="space-y-4">
            {products.map((p) => {
              const isBusy = busyId === p.id;
              const isPrompt =
                promptTarget?.targetType === "product" &&
                promptTarget.targetId === p.id;

              return (
                <div
                  key={p.id}
                  className="border border-[#09090b] bg-white p-4 transition-shadow hover:shadow-[4px_4px_0px_#09090b] sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-zinc-950">
                          {p.title}
                        </span>
                        <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-[#121900]">
                          {p.sectorName}
                        </span>
                        <span
                          className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                            p.isActive
                              ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                              : "border-red-600 bg-red-50 text-red-700"
                          }`}
                        >
                          {p.isActive ? "Active" : "Paused"}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-zinc-600">
                        Seller:{" "}
                        <strong className="text-zinc-950">
                          {p.businessName}
                        </strong>{" "}
                        {p.brand ? `· ${p.brand} ` : ""}·{" "}
                        <span className="font-mono font-bold text-zinc-900">
                          ₹{p.price.toLocaleString("en-IN")}
                        </span>{" "}
                        · Stock:{" "}
                        <span className="font-mono font-bold text-zinc-900">
                          {p.stockQty}
                        </span>
                      </p>
                    </div>

                    {p.isActive ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setPromptTarget({
                            targetType: "product",
                            targetId: p.id,
                          });
                          setReason("");
                        }}
                        className="inline-flex items-center gap-1.5 border border-red-600 bg-white px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-red-600 hover:bg-red-50 disabled:opacity-55"
                      >
                        <Power className="h-3.5 w-3.5" />
                        Pause Product
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => moderate("product", p.id, true)}
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                      >
                        <Power className="h-3.5 w-3.5" />
                        Restore Product
                      </button>
                    )}
                  </div>

                  {isPrompt && (
                    <div className="mt-3.5 border-2 border-red-600 bg-red-50 p-3.5">
                      <input
                        type="text"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Reason for pausing this product (emailed to seller)..."
                        className="w-full border border-red-400 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                      <div className="mt-2.5 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setPromptTarget(null)}
                          className="border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || reason.trim().length < 4}
                          onClick={() =>
                            moderate("product", p.id, false, reason.trim())
                          }
                          className="border border-red-700 bg-red-600 px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase text-white hover:bg-red-700 disabled:opacity-55"
                        >
                          Confirm Pause
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : reviews.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center text-xs font-bold text-zinc-600">
          No customer reviews submitted yet.
        </div>
      ) : (
        <div className="space-y-4">
          {reviews.map((r) => {
            const isBusy = busyId === r.id;
            const isPrompt =
              promptTarget?.targetType === "review" &&
              promptTarget.targetId === r.id;

            return (
              <div
                key={r.id}
                className="border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-zinc-950">
                        {r.customerName}
                      </span>
                      <span className="font-mono text-xs text-zinc-400">→</span>
                      <span className="text-sm font-bold text-zinc-900">
                        {r.businessName}
                      </span>
                      <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-800">
                        {r.sourceNumber}
                      </span>
                      <span
                        className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                          r.status === "published"
                            ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                            : "border-zinc-400 bg-zinc-200 text-zinc-700"
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <StarRating value={r.businessRating} readOnly size="sm" />
                      {r.technicianName && r.technicianRating && (
                        <span className="inline-flex items-center gap-1 border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#121900]">
                          <Wrench className="h-3 w-3 text-[#486500]" />
                          {r.technicianName}: {r.technicianRating}★
                        </span>
                      )}
                      <span className="font-mono text-[10px] font-semibold text-zinc-500">
                        {new Date(r.createdAt).toLocaleDateString("en-IN")}
                      </span>
                    </div>

                    {r.comment && (
                      <p className="mt-2.5 border-l-2 border-[#09090b] bg-[#f5f6f2] px-3 py-2 text-xs leading-relaxed text-zinc-800">
                        {r.comment}
                      </p>
                    )}
                  </div>

                  {r.status === "published" ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setPromptTarget({
                          targetType: "review",
                          targetId: r.id,
                        });
                        setReason("");
                      }}
                      className="inline-flex items-center gap-1.5 border border-red-600 bg-white px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-red-600 hover:bg-red-50 disabled:opacity-55"
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                      Hide Review
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => moderate("review", r.id, true)}
                      className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Restore Review
                    </button>
                  )}
                </div>

                {isPrompt && (
                  <div className="mt-3.5 border-2 border-red-600 bg-red-50 p-3.5">
                    <input
                      type="text"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Moderation reason (hiding automatically recalculates star averages)..."
                      className="w-full border border-red-400 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                    <div className="mt-2.5 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setPromptTarget(null)}
                        className="border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || reason.trim().length < 4}
                        onClick={() =>
                          moderate("review", r.id, false, reason.trim())
                        }
                        className="border border-red-700 bg-red-600 px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase text-white hover:bg-red-700 disabled:opacity-55"
                      >
                        Confirm Hide
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
