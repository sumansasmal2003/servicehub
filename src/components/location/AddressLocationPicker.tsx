"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  CheckCircle2,
  Crosshair,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Search,
  X,
} from "lucide-react";

export interface ShippingAddressValue {
  line1: string;
  line2: string;
  city: string;
  state: string;
  pincode: string;
  latitude: number | null;
  longitude: number | null;
}

interface AddressSuggestion {
  line1: string;
  line2: string;
  city: string;
  state: string;
  pincode: string;
  lat: number;
  lng: number;
  displayName: string;
}

interface AddressLocationPickerProps {
  value: ShippingAddressValue;
  onChange: (next: ShippingAddressValue) => void;
  title?: string;
}

function buildOsmEmbedUrl(lat: number, lng: number): string {
  const delta = 0.006;
  const bbox = [
    (lng - delta).toFixed(6),
    (lat - delta).toFixed(6),
    (lng + delta).toFixed(6),
    (lat + delta).toFixed(6),
  ].join(",");
  return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(
    bbox
  )}&layer=mapnik&marker=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function AddressLocationPicker({
  value,
  onChange,
  title = "Delivery Address & GPS Pin",
}: AddressLocationPickerProps) {
  const [searchText, setSearchText] = useState("");
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [locating, setLocating] = useState(false);
  const [pinningTyped, setPinningTyped] = useState(false);
  const [pinLabel, setPinLabel] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [statusError, setStatusError] = useState("");

  const containerRef = useRef<HTMLDivElement>(null);

  // Close autocomplete dropdown on outside click
  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // Debounced Nominatim search
  useEffect(() => {
    const q = searchText.trim();
    if (q.length < 3) {
      setSuggestions([]);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `/api/v1/location/resolve?mode=search&q=${encodeURIComponent(q)}`,
          { signal: controller.signal, cache: "no-store" }
        );
        const json = await res.json();
        if (res.ok && json.success) {
          setSuggestions(json.data?.suggestions ?? []);
          setDropdownOpen(true);
        }
      } catch {
        // Ignore aborted requests
      } finally {
        setSearching(false);
      }
    }, 450);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchText]);

  function updateField<K extends keyof ShippingAddressValue>(
    key: K,
    fieldVal: ShippingAddressValue[K]
  ) {
    onChange({
      ...value,
      [key]: fieldVal,
    });
  }

  function applySuggestion(s: AddressSuggestion) {
    onChange({
      line1: s.line1 || value.line1,
      line2: s.line2 || "",
      city: s.city || value.city,
      state: s.state || value.state,
      pincode: s.pincode || value.pincode,
      latitude: s.lat,
      longitude: s.lng,
    });
    setPinLabel(s.displayName);
    setStatusMessage("Location pinned on map for accurate rider matching.");
    setStatusError("");
    setSearchText("");
    setSuggestions([]);
    setDropdownOpen(false);
  }

  function handleDetectGps() {
    setStatusError("");
    setStatusMessage("");

    if (typeof window === "undefined" || !navigator.geolocation) {
      setStatusError(
        "Geolocation is not supported in this browser. Search your landmark or click 'Verify Address Pin'."
      );
      return;
    }

    if (!window.isSecureContext) {
      setStatusError(
        "Browser GPS requires HTTPS or http://localhost. Use the address search box below instead."
      );
      return;
    }

    setLocating(true);

    const onSuccess = async (pos: GeolocationPosition) => {
      const lat = Number(pos.coords.latitude.toFixed(6));
      const lng = Number(pos.coords.longitude.toFixed(6));

      try {
        const res = await fetch(
          `/api/v1/location/resolve?mode=reverse&lat=${lat}&lng=${lng}`,
          { cache: "no-store" }
        );
        const json = await res.json();

        if (res.ok && json.success && json.data?.location) {
          const loc: AddressSuggestion = json.data.location;
          onChange({
            line1: loc.line1 || value.line1,
            line2: loc.line2 || value.line2,
            city: loc.city || value.city,
            state: loc.state || value.state,
            pincode: loc.pincode || value.pincode,
            latitude: lat,
            longitude: lng,
          });
          setPinLabel(loc.displayName);
          setStatusMessage(
            "Current GPS locked & address auto-filled! You can add house/flat number below."
          );
        } else {
          onChange({ ...value, latitude: lat, longitude: lng });
          setPinLabel(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
          setStatusMessage(
            "GPS coordinates locked! Fill in your street & house number below."
          );
        }
      } catch {
        onChange({ ...value, latitude: lat, longitude: lng });
        setPinLabel(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
        setStatusMessage(
          "GPS coordinates locked! Complete the address fields below."
        );
      } finally {
        setLocating(false);
      }
    };

    const onFinalError = (err: GeolocationPositionError) => {
      setLocating(false);
      if (err.code === err.PERMISSION_DENIED) {
        setStatusError(
          "Location permission denied. Allow location in your browser bar, or search your area below."
        );
      } else {
        setStatusError(
          "Could not detect device GPS right now. Use the landmark search box or click 'Verify Address Pin'."
        );
      }
    };

    navigator.geolocation.getCurrentPosition(
      onSuccess,
      (firstErr) => {
        if (firstErr.code === firstErr.PERMISSION_DENIED) {
          onFinalError(firstErr);
          return;
        }
        navigator.geolocation.getCurrentPosition(onSuccess, onFinalError, {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 0,
        });
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 }
    );
  }

  async function handlePinTypedAddress() {
    setStatusError("");
    setStatusMessage("");

    if (!value.line1.trim() && !value.city.trim() && !value.pincode.trim()) {
      setStatusError("Enter your street, city, or pincode first.");
      return;
    }

    setPinningTyped(true);
    try {
      const qs = new URLSearchParams({
        mode: "geocode",
        line1: value.line1.trim(),
        line2: value.line2.trim(),
        city: value.city.trim(),
        state: value.state.trim(),
        pincode: value.pincode.trim(),
      });

      const res = await fetch(`/api/v1/location/resolve?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();

      if (!res.ok || !json.success || !json.data?.location) {
        setStatusError(
          json.message ||
            "Could not pinpoint this address. Try searching a nearby landmark above."
        );
        return;
      }

      const loc = json.data.location as {
        lat: number;
        lng: number;
        displayName: string;
        precision: string;
      };

      onChange({
        ...value,
        latitude: loc.lat,
        longitude: loc.lng,
      });
      setPinLabel(loc.displayName);
      setStatusMessage(
        loc.precision === "exact"
          ? "Exact address pin verified on map."
          : "Locality/pincode verified on map. Use GPS for doorstep accuracy."
      );
    } catch {
      setStatusError("Network error while verifying address location.");
    } finally {
      setPinningTyped(false);
    }
  }

  const hasCoords =
    typeof value.latitude === "number" && typeof value.longitude === "number";

  return (
    <div
      ref={containerRef}
      className="space-y-3.5 border border-[#09090b] bg-[#f5f6f2] p-4"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-zinc-950">
          <MapPin className="h-3.5 w-3.5 text-[#486500]" />
          {title}
        </span>

        <button
          type="button"
          disabled={locating}
          onClick={handleDetectGps}
          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3 py-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-55 disabled:shadow-none"
        >
          {locating ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Crosshair className="h-3.5 w-3.5" />
          )}
          {locating ? "Detecting GPS..." : "Use My Current Location"}
        </button>
      </div>

      {/* Live Area / Landmark Search Box */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
        <input
          type="text"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          onFocus={() => suggestions.length > 0 && setDropdownOpen(true)}
          placeholder="Search street, landmark, area, or pincode to auto-fill..."
          className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-9 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
        />
        {searching ? (
          <Loader2 className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-[#09090b]" />
        ) : searchText ? (
          <button
            type="button"
            onClick={() => {
              setSearchText("");
              setSuggestions([]);
              setDropdownOpen(false);
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-zinc-500 hover:text-[#09090b]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}

        <AnimatePresence>
          {dropdownOpen && suggestions.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.14 }}
              className="absolute left-0 right-0 top-full z-30 mt-1 max-h-60 overflow-y-auto border border-[#09090b] bg-white shadow-[4px_4px_0px_#09090b]"
            >
              {suggestions.map((item, idx) => (
                <button
                  key={`${item.lat}-${item.lng}-${idx}`}
                  type="button"
                  onClick={() => applySuggestion(item)}
                  className="flex w-full items-start gap-2.5 border-b border-zinc-100 px-3 py-2.5 text-left text-xs transition-colors last:border-b-0 hover:bg-[#f7ffe6]"
                >
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#486500]" />
                  <div className="min-w-0">
                    <p className="truncate font-bold text-zinc-950">
                      {item.line1}
                      {item.city ? `, ${item.city}` : ""}
                    </p>
                    <p className="line-clamp-1 text-[11px] text-zinc-600">
                      {item.displayName}
                    </p>
                  </div>
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Feedback */}
      {statusError && (
        <div className="flex items-start gap-2 border border-red-600 bg-red-50 p-2.5 text-[11px] font-semibold text-red-700">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{statusError}</span>
        </div>
      )}

      {statusMessage && (
        <div className="flex items-start gap-2 border border-[#09090b] bg-[#f7ffe6] p-2.5 text-[11px] font-semibold text-[#121900]">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#486500]" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Structured Address Fields */}
      <div className="space-y-2.5">
        <input
          type="text"
          required
          value={value.line1}
          onChange={(e) => updateField("line1", e.target.value)}
          placeholder="House / Flat No., Building, Street *"
          className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
        />

        <input
          type="text"
          value={value.line2}
          onChange={(e) => updateField("line2", e.target.value)}
          placeholder="Nearby Landmark / Locality (Optional)"
          className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
        />

        <div className="grid gap-2.5 sm:grid-cols-3">
          <input
            type="text"
            required
            value={value.city}
            onChange={(e) => updateField("city", e.target.value)}
            placeholder="City *"
            className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />
          <input
            type="text"
            required
            value={value.state}
            onChange={(e) => updateField("state", e.target.value)}
            placeholder="State *"
            className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            required
            value={value.pincode}
            onChange={(e) =>
              updateField(
                "pincode",
                e.target.value.replace(/\D/g, "").slice(0, 6)
              )
            }
            placeholder="6-digit Pincode *"
            className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-sm text-zinc-950 placeholder:font-sans placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />
        </div>
      </div>

      {/* Pin Verification & Live Map Preview */}
      <div className="border border-[#09090b] bg-white p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-mono text-xs">
            <span
              className={`h-2.5 w-2.5 border border-[#09090b] ${
                hasCoords ? "bg-[#b3fc00]" : "bg-amber-400"
              }`}
            />
            {hasCoords ? (
              <span className="font-extrabold text-[#121900]">
                GPS PINNED ({value.latitude!.toFixed(4)},{" "}
                {value.longitude!.toFixed(4)})
              </span>
            ) : (
              <span className="font-semibold text-zinc-600">
                Pin address for fastest rider matching
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {hasCoords && (
              <a
                href={`https://www.openstreetmap.org/?mlat=${value.latitude}&mlon=${value.longitude}#map=16/${value.latitude}/${value.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 border border-zinc-300 bg-white px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-zinc-800 hover:border-[#09090b] hover:bg-[#f7ffe6]"
              >
                Map
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <button
              type="button"
              disabled={pinningTyped}
              onClick={handlePinTypedAddress}
              className="inline-flex items-center gap-1 border border-[#09090b] bg-[#f7ffe6] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#b3fc00] disabled:opacity-55"
            >
              {pinningTyped ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Navigation className="h-3 w-3 text-[#486500]" />
              )}
              {hasCoords ? "Re-Pin Address" : "Verify Address Pin"}
            </button>
          </div>
        </div>

        {hasCoords && (
          <div className="mt-3 overflow-hidden border border-[#09090b]">
            <iframe
              title="Delivery Location Preview"
              src={buildOsmEmbedUrl(value.latitude!, value.longitude!)}
              className="h-36 w-full border-0"
              loading="lazy"
            />
            {pinLabel && (
              <p className="truncate border-t border-zinc-200 bg-[#f5f6f2] px-3 py-1.5 font-mono text-[10px] font-semibold text-zinc-700">
                {pinLabel}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
