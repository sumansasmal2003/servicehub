"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Plus,
  Power,
  Trash2,
} from "lucide-react";
import { AnimatedDropdown } from "@/components/ui/AnimatedDropdown";

interface SectorItem {
  id: string;
  name: string;
  slug: string;
  description: string;
  icon: string;
  defaultCommissionRate: number;
  subCategories: Array<{ name: string; slug: string }>;
  isActive: boolean;
}

const ICON_OPTIONS = [
  { value: "Wind", label: "Wind (AC / HVAC)" },
  { value: "PaintRoller", label: "Paint Roller (Painting)" },
  { value: "Zap", label: "Zap (Electrical)" },
  { value: "Droplets", label: "Droplets (Plumbing)" },
  { value: "Hammer", label: "Hammer (Carpentry)" },
  { value: "Cpu", label: "CPU (Appliances / IT)" },
  { value: "Wrench", label: "Wrench (General Repair)" },
  { value: "Sparkles", label: "Sparkles (Cleaning)" },
];

export default function AdminSectorsPage() {
  const [sectors, setSectors] = useState<SectorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Form State
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("Wrench");
  const [commission, setCommission] = useState("10");
  const [subCategoriesInput, setSubCategoriesInput] = useState("");

  async function fetchSectors() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/v1/admin/sectors", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load sectors.");
        return;
      }
      setSectors(json.data.sectors);
    } catch {
      setError("Network error while loading sectors.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchSectors();
  }, []);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);

    const subCategories = subCategoriesInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const res = await fetch("/api/v1/admin/sectors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description,
          icon,
          defaultCommissionRate: Number(commission),
          subCategories,
        }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setError(json.message || "Failed to create sector.");
        return;
      }

      setNotice(`Sector "${json.data.sector.name}" created.`);
      setName("");
      setDescription("");
      setCommission("10");
      setSubCategoriesInput("");
      await fetchSectors();
    } catch {
      setError("Network error while creating sector.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(sector: SectorItem) {
    setBusyId(sector.id);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/admin/sectors/${sector.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !sector.isActive }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update sector.");
        return;
      }
      setNotice(`Updated "${sector.name}" status.`);
      await fetchSectors();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(sector: SectorItem) {
    setBusyId(sector.id);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/admin/sectors/${sector.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not delete sector.");
        return;
      }
      setNotice(`Deleted "${sector.name}".`);
      await fetchSectors();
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
            INDUSTRY TAXONOMY
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Sectors &amp; Categories
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Define industry sectors and default platform commission rates
            available during business registration.
          </p>
        </div>

        <div className="border border-[#09090b] bg-white px-4 py-2 text-right">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Active Sectors
          </p>
          <p className="font-mono text-lg font-extrabold text-zinc-950">
            {sectors.filter((s) => s.isActive).length}{" "}
            <span className="text-xs font-semibold text-zinc-500">
              / {sectors.length}
            </span>
          </p>
        </div>
      </div>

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

      {/* Create Sector Form */}
      <form
        onSubmit={handleCreate}
        className="border border-[#09090b] bg-white p-5 sm:p-6"
      >
        <div className="mb-5 flex items-center gap-2.5 border-b border-zinc-200 pb-3.5">
          <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
            <Plus className="h-4 w-4 stroke-[2.5]" />
          </span>
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-zinc-950">
            Add New Sector
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Sector Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Pest Control"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Icon Preset
            </label>
            <AnimatedDropdown
              options={ICON_OPTIONS}
              value={icon}
              onChange={setIcon}
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Default Commission (%) *
            </label>
            <input
              type="number"
              min={0}
              max={50}
              step="0.5"
              required
              value={commission}
              onChange={(e) => setCommission(e.target.value)}
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-bold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Sub-categories (comma separated)
            </label>
            <input
              type="text"
              value={subCategoriesInput}
              onChange={(e) => setSubCategoriesInput(e.target.value)}
              placeholder="Termite Treatment, Cockroach Control, Deep Fogging"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description shown to businesses and customers"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end border-t border-zinc-200 pt-4">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-5 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-55 disabled:shadow-none"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Create Sector
          </button>
        </div>
      </form>

      {/* Sectors Grid */}
      {loading ? (
        <div className="flex items-center justify-center py-12 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading sectors...
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {sectors.map((sector) => {
            const isBusy = busyId === sector.id;
            return (
              <div
                key={sector.id}
                className="flex flex-col justify-between border border-[#09090b] bg-white p-5 transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[4px_4px_0px_#09090b]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-extrabold text-zinc-950">
                          {sector.name}
                        </h3>
                        <span
                          className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                            sector.isActive
                              ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                              : "border-zinc-400 bg-zinc-200 text-zinc-700"
                          }`}
                        >
                          {sector.isActive ? "Active" : "Inactive"}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[11px] font-bold text-zinc-600">
                        /{sector.slug} ·{" "}
                        <span className="text-[#364c00]">
                          {sector.defaultCommissionRate}% DEFAULT COMMISSION
                        </span>
                      </p>
                    </div>
                  </div>

                  {sector.description && (
                    <p className="mt-2.5 text-xs leading-relaxed text-zinc-600">
                      {sector.description}
                    </p>
                  )}

                  {sector.subCategories.length > 0 && (
                    <div className="mt-3.5 flex flex-wrap gap-1.5">
                      {sector.subCategories.map((sub) => (
                        <span
                          key={sub.slug}
                          className="border border-zinc-300 bg-[#f5f6f2] px-2.5 py-0.5 font-mono text-[10px] font-bold text-zinc-800"
                        >
                          {sub.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-end gap-2 border-t border-zinc-200 pt-3.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleToggleActive(sector)}
                    className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900 hover:bg-[#f7ffe6] disabled:opacity-55"
                  >
                    <Power className="h-3.5 w-3.5" />
                    {sector.isActive ? "Deactivate" : "Activate"}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleDelete(sector)}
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
