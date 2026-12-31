"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  MapPinned,
  Radar,
  Trash2,
} from "lucide-react";
import type { ShippingAddressValue } from "@/components/location/AddressLocationPicker";

interface ServicePincodesRadiusFieldProps {
  storeAddress: ShippingAddressValue;
  value: string;
  onChange: (nextCommaSeparated: string) => void;
  onCoordsResolved?: (lat: number, lng: number) => void;
  label?: string;
}

const RADIUS_PRESETS = [15, 30, 50, 100] as const;

export function ServicePincodesRadiusField({
  storeAddress,
  value,
  onChange,
  onCoordsResolved,
  label = "Service & Delivery Pincodes (comma-separated)",
}: ServicePincodesRadiusFieldProps) {
  const [radiusKm, setRadiusKm] = useState<number>(100);
  const [fetching, setFetching] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [meta, setMeta] = useState<{
    total: number;
    radiusKm: number;
    districts: string[];
  } | null>(null);

  const uniquePincodeCount = useMemo(() => {
    const pins = value
      .split(/[,\s]+/)
      .map((p) => p.trim())
      .filter((p) => /^\d{6}$/.test(p));
    return new Set(pins).size;
  }, [value]);

  const hasCoords =
    typeof storeAddress.latitude === "number" &&
    typeof storeAddress.longitude === "number";

  async function handleFetchRadiusPincodes(targetRadius = radiusKm) {
    setError("");
    setFetching(true);

    try {
      const qs = new URLSearchParams({
        radiusKm: String(targetRadius),
      });

      if (hasCoords) {
        qs.set("lat", String(storeAddress.latitude));
        qs.set("lng", String(storeAddress.longitude));
      }
      if (storeAddress.line1.trim()) qs.set("line1", storeAddress.line1.trim());
      if (storeAddress.city.trim()) qs.set("city", storeAddress.city.trim());
      if (storeAddress.state.trim()) qs.set("state", storeAddress.state.trim());
      if (storeAddress.pincode.trim()) {
        qs.set("pincode", storeAddress.pincode.trim());
      }

      const res = await fetch(
        `/api/v1/location/nearby-pincodes?${qs.toString()}`,
        { cache: "no-store" }
      );
      const json = await res.json();

      if (!res.ok || !json.success) {
        setError(
          json.message ||
            "Could not fetch pincodes for this store location. Pin your GPS or enter a valid pincode first."
        );
        return;
      }

      onChange(json.data.commaSeparated || "");
      setMeta({
        total: json.data.total ?? 0,
        radiusKm: json.data.radiusKm ?? targetRadius,
        districts: Array.isArray(json.data.districtsCovered)
          ? json.data.districtsCovered
          : [],
      });

      if (
        json.data.resolvedByGeocode &&
        json.data.center &&
        onCoordsResolved
      ) {
        onCoordsResolved(json.data.center.lat, json.data.center.lng);
      }
    } catch {
      setError("Network error while loading nearby pincodes.");
    } finally {
      setFetching(false);
    }
  }

  function handleCopy() {
    if (!value.trim() || typeof navigator === "undefined") return;
    navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div className="space-y-3.5 border border-[#09090b] bg-[#f5f6f2] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-zinc-950">
            <MapPinned className="h-3.5 w-3.5 text-[#486500]" />
            {label}
          </label>
          <span className="border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#b3fc00]">
            {uniquePincodeCount} PIN{uniquePincodeCount === 1 ? "" : "S"}
          </span>
        </div>

        {/* Radius Selector + Auto-Fill Trigger */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex border border-[#09090b] bg-white p-0.5">
            {RADIUS_PRESETS.map((km) => {
              const active = radiusKm === km;
              return (
                <button
                  key={km}
                  type="button"
                  onClick={() => setRadiusKm(km)}
                  className={`px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase transition-colors ${
                    active
                      ? "bg-[#b3fc00] text-[#09090b]"
                      : "text-zinc-600 hover:text-zinc-950"
                  }`}
                >
                  {km} km
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={fetching}
            onClick={() => handleFetchRadiusPincodes(radiusKm)}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-55 disabled:shadow-none"
          >
            {fetching ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Radar className="h-3.5 w-3.5" />
            )}
            {fetching
              ? `Finding ${radiusKm} km...`
              : `Auto-Fill ${radiusKm} km Pincodes`}
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 border border-red-600 bg-red-50 p-2.5 text-xs font-semibold text-red-700">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {meta && (
        <div className="flex items-start gap-2.5 border border-[#09090b] bg-[#f7ffe6] p-3 text-xs text-[#121900]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#486500]" />
          <div>
            <p className="font-extrabold">
              Loaded {meta.total} PIN codes within {meta.radiusKm} km of your
              store (sorted nearest first).
            </p>
            {meta.districts.length > 0 && (
              <p className="mt-0.5 font-mono text-[11px] text-[#364c00]">
                Districts: {meta.districts.slice(0, 8).join(", ")}
                {meta.districts.length > 8
                  ? ` +${meta.districts.length - 8} more`
                  : ""}
              </p>
            )}
          </div>
        </div>
      )}

      <textarea
        rows={4}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Click 'Auto-Fill 100 km Pincodes' above after pinning your store location, or enter 6-digit pincodes separated by commas..."
        className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-xs leading-relaxed text-zinc-950 placeholder:font-sans placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
      />

      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-zinc-600">
        <span>
          {hasCoords
            ? `STORE GPS: (${storeAddress.latitude!.toFixed(4)}, ${storeAddress.longitude!.toFixed(4)})`
            : "Pin store GPS above or enter store pincode/city before auto-filling."}
        </span>

        <div className="flex items-center gap-2">
          {value.trim() && (
            <>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-zinc-900 hover:bg-[#f7ffe6]"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-[#486500]" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {copied ? "Copied" : "Copy All"}
              </button>
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setMeta(null);
                }}
                className="inline-flex items-center gap-1 border border-red-600 bg-white px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-3 w-3" />
                Clear
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
