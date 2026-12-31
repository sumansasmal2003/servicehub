"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Layers,
  Loader2,
  Plus,
  Power,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface ServiceItem {
  id: string;
  title: string;
  subCategory: string;
  description: string;
  pricingType: "fixed" | "hourly" | "quote";
  basePrice: number;
  durationMins: number;
  warrantyDays: number;
  inclusions: string[];
  exclusions: string[];
  isActive: boolean;
  totalBookings: number;
}

const PRICING_OPTIONS: DropdownOption[] = [
  { value: "fixed", label: "Fixed Price", description: "Standard upfront price" },
  { value: "hourly", label: "Hourly Rate", description: "Charged per hour" },
  {
    value: "quote",
    label: "Inspection / Quote-Based",
    description: "Custom quotation after review",
  },
];

export default function BusinessServicesPage() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;

  const [services, setServices] = useState<ServiceItem[]>([]);
  const [subCategoryOptions, setSubCategoryOptions] = useState<DropdownOption[]>(
    []
  );
  const [kycStatus, setKycStatus] = useState<string>("pending");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Form state
  const [title, setTitle] = useState("");
  const [subCategory, setSubCategory] = useState("");
  const [pricingType, setPricingType] = useState("fixed");
  const [basePrice, setBasePrice] = useState("499");
  const [durationMins, setDurationMins] = useState("60");
  const [warrantyDays, setWarrantyDays] = useState("30");
  const [description, setDescription] = useState("");
  const [inclusionsInput, setInclusionsInput] = useState("");
  const [exclusionsInput, setExclusionsInput] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [bizRes, svcRes] = await Promise.all([
        fetch(`/api/v1/business/${businessId}`, { cache: "no-store" }),
        fetch(`/api/v1/business/${businessId}/services`, { cache: "no-store" }),
      ]);
      const [bizJson, svcJson] = await Promise.all([
        bizRes.json(),
        svcRes.json(),
      ]);

      if (bizRes.ok && bizJson.success) {
        setKycStatus(bizJson.data.business.kyc.status);
        const subs: Array<{ name: string }> =
          bizJson.data.business.sector?.subCategories ?? [];
        setSubCategoryOptions(
          subs.map((s) => ({ value: s.name, label: s.name }))
        );
      }

      if (!svcRes.ok || !svcJson.success) {
        setError(svcJson.message || "Failed to load services.");
        return;
      }
      setServices(svcJson.data.services);
    } catch {
      setError("Network error while loading service catalog.");
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    if (businessId) loadData();
  }, [businessId, loadData]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);

    const inclusions = inclusionsInput
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const exclusions = exclusionsInput
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const res = await fetch(`/api/v1/business/${businessId}/services`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          subCategory,
          description,
          pricingType,
          basePrice: pricingType === "quote" ? 0 : Number(basePrice),
          durationMins: Number(durationMins),
          warrantyDays: Number(warrantyDays),
          inclusions,
          exclusions,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to create service.");
        return;
      }

      setNotice(`Service "${json.data.service.title}" added to catalog.`);
      setTitle("");
      setDescription("");
      setInclusionsInput("");
      setExclusionsInput("");
      await loadData();
    } catch {
      setError("Network error while adding service.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(svc: ServiceItem) {
    setBusyId(svc.id);
    setError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/services/${svc.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: !svc.isActive }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update service.");
        return;
      }
      setNotice(`Updated "${svc.title}".`);
      await loadData();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(svc: ServiceItem) {
    setBusyId(svc.id);
    setError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/services/${svc.id}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not delete service.");
        return;
      }
      setNotice(`Deleted "${svc.title}".`);
      await loadData();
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
            SERVICE CATALOG
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Services Catalog
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Publish fixed, hourly, or quote-gated services customers can book
            directly from your storefront and marketplace.
          </p>
        </div>

        <div className="border border-[#09090b] bg-white px-4 py-2 text-right">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Published Services
          </p>
          <p className="font-mono text-lg font-extrabold text-zinc-950">
            {services.filter((s) => s.isActive).length}{" "}
            <span className="text-xs font-semibold text-zinc-500">
              / {services.length}
            </span>
          </p>
        </div>
      </div>

      {kycStatus !== "approved" && (
        <div className="border-2 border-amber-600 bg-amber-50 p-3.5 text-xs text-amber-950">
          <strong className="font-mono uppercase">KYC Pending:</strong> You can
          build your service catalog now, but services become searchable by
          customers only after Admin approves your Business KYC.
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

      {/* Add Service Form */}
      <form
        onSubmit={handleCreate}
        className="border border-[#09090b] bg-white p-5 sm:p-6"
      >
        <div className="mb-5 flex items-center gap-2.5 border-b border-zinc-200 pb-3.5">
          <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
            <Plus className="h-4 w-4 stroke-[2.5]" />
          </span>
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-zinc-950">
            Add New Service
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2 lg:col-span-2">
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Service Title *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Split AC Foam-Jet Deep Service"
              className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Sub-category
            </label>
            <AnimatedDropdown
              placeholder="Select sub-category"
              options={subCategoryOptions}
              value={subCategory}
              onChange={setSubCategory}
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Pricing Model
            </label>
            <AnimatedDropdown
              options={PRICING_OPTIONS}
              value={pricingType}
              onChange={setPricingType}
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              {pricingType === "hourly"
                ? "Rate per Hour (₹)"
                : pricingType === "quote"
                ? "Inspection Fee (₹0 = Free)"
                : "Fixed Price (₹)"}
            </label>
            <input
              type="number"
              min={0}
              disabled={pricingType === "quote"}
              required={pricingType !== "quote"}
              value={pricingType === "quote" ? "0" : basePrice}
              onChange={(e) => setBasePrice(e.target.value)}
              className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00] disabled:bg-zinc-100 disabled:text-zinc-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                Duration (mins)
              </label>
              <input
                type="number"
                min={15}
                max={1440}
                value={durationMins}
                onChange={(e) => setDurationMins(e.target.value)}
                className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
            </div>
            <div>
              <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                Warranty (days)
              </label>
              <input
                type="number"
                min={0}
                value={warrantyDays}
                onChange={(e) => setWarrantyDays(e.target.value)}
                className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
            </div>
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Service Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain what the technician will perform and any preparation needed..."
              className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Inclusions (one per line)
            </label>
            <textarea
              rows={3}
              value={inclusionsInput}
              onChange={(e) => setInclusionsInput(e.target.value)}
              placeholder={
                "Indoor filter foam wash\nOutdoor condenser jet cleaning\nGas pressure check"
              }
              className="w-full border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div className="sm:col-span-1 lg:col-span-2">
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Exclusions (one per line)
            </label>
            <textarea
              rows={3}
              value={exclusionsInput}
              onChange={(e) => setExclusionsInput(e.target.value)}
              placeholder={
                "Spare parts or gas refill charges\nLadder or scaffolding arrangement"
              }
              className="w-full border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end border-t border-zinc-200 pt-4">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-55 disabled:shadow-none"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Publish Service
          </button>
        </div>
      </form>

      {/* Services List */}
      {loading ? (
        <div className="flex items-center justify-center py-12 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading service catalog...
        </div>
      ) : services.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
          <Layers className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
          <p className="text-sm font-bold text-zinc-800">
            No services added yet.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {services.map((svc) => {
            const isBusy = busyId === svc.id;
            return (
              <div
                key={svc.id}
                className="flex flex-col justify-between border border-[#09090b] bg-white p-5 transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[4px_4px_0px_#09090b]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                            svc.isActive
                              ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                              : "border-zinc-400 bg-zinc-200 text-zinc-700"
                          }`}
                        >
                          {svc.isActive ? "Active" : "Paused"}
                        </span>
                        {svc.pricingType === "quote" && (
                          <span className="border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#b3fc00]">
                            Quote-Gated
                          </span>
                        )}
                      </div>
                      <h3 className="mt-2 text-base font-extrabold text-zinc-950">
                        {svc.title}
                      </h3>
                      {svc.subCategory && (
                        <p className="mt-0.5 font-mono text-[11px] font-semibold text-zinc-500">
                          {svc.subCategory}
                        </p>
                      )}
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="font-mono text-xl font-extrabold text-zinc-950">
                        {svc.pricingType === "quote"
                          ? "QUOTE"
                          : `₹${svc.basePrice.toLocaleString("en-IN")}`}
                      </p>
                      <p className="font-mono text-[10px] font-bold uppercase text-zinc-500">
                        {svc.pricingType === "hourly"
                          ? "per hour"
                          : svc.pricingType === "fixed"
                          ? "fixed"
                          : "custom quote"}
                      </p>
                    </div>
                  </div>

                  {svc.description && (
                    <p className="mt-3 text-xs leading-relaxed text-zinc-600">
                      {svc.description}
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap gap-2 border border-zinc-200 bg-[#f5f6f2] px-3 py-2 font-mono text-[11px] font-semibold text-zinc-700">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-[#486500]" />
                      {svc.durationMins} mins
                    </span>
                    {svc.warrantyDays > 0 && (
                      <span className="inline-flex items-center gap-1 text-[#364c00]">
                        <ShieldCheck className="h-3.5 w-3.5 text-[#486500]" />
                        {svc.warrantyDays}d warranty
                      </span>
                    )}
                    <span className="ml-auto text-zinc-900">
                      {svc.totalBookings} booking
                      {svc.totalBookings === 1 ? "" : "s"}
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-end gap-2 border-t border-zinc-200 pt-3.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleToggle(svc)}
                    className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900 hover:bg-[#f7ffe6] disabled:opacity-55"
                  >
                    <Power className="h-3.5 w-3.5" />
                    {svc.isActive ? "Pause" : "Activate"}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleDelete(svc)}
                    className="inline-flex items-center gap-1.5 border border-red-600 bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-red-600 hover:bg-red-50 disabled:opacity-55"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
