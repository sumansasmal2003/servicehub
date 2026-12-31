"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Loader2,
  MapPin,
  Save,
  ShieldCheck,
} from "lucide-react";
import { StorefrontUrlCard } from "@/components/business/StorefrontUrlCard";
import {
  AddressLocationPicker,
  type ShippingAddressValue,
} from "@/components/location/AddressLocationPicker";
import { ServicePincodesRadiusField } from "@/components/location/ServicePincodesRadiusField";

const EMPTY_ADDRESS: ShippingAddressValue = {
  line1: "",
  line2: "",
  city: "",
  state: "",
  pincode: "",
  latitude: null,
  longitude: null,
};

export default function BusinessSettingsPage() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [website, setWebsite] = useState("");
  const [logoUrl, setLogoUrl] = useState("");

  const [storeAddress, setStoreAddress] =
    useState<ShippingAddressValue>(EMPTY_ADDRESS);
  const [servicePincodesText, setServicePincodesText] = useState("");

  const [gstNumber, setGstNumber] = useState("");
  const [panNumber, setPanNumber] = useState("");
  const [tradeLicenseNumber, setTradeLicenseNumber] = useState("");
  const [isGstRegistered, setIsGstRegistered] = useState(false);
  const [defaultTaxRate, setDefaultTaxRate] = useState("18");
  const [invoicePrefix, setInvoicePrefix] = useState("INV");
  const [quotePrefix, setQuotePrefix] = useState("QTN");

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/v1/business/${businessId}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not load business settings.");
        return;
      }

      const b = json.data.business;
      setName(b.name || "");
      setDescription(b.description || "");
      setContactEmail(b.contactEmail || "");
      setContactPhone(b.contactPhone || "");
      setWebsite(b.website || "");
      setLogoUrl(b.logoUrl || "");

      setStoreAddress({
        line1: b.address?.line1 || "",
        line2: b.address?.line2 || "",
        city: b.address?.city || "",
        state: b.address?.state || "",
        pincode: b.address?.pincode || "",
        latitude:
          typeof b.storeLocation?.latitude === "number"
            ? b.storeLocation.latitude
            : null,
        longitude:
          typeof b.storeLocation?.longitude === "number"
            ? b.storeLocation.longitude
            : null,
      });

      setServicePincodesText((b.servicePincodes || []).join(", "));
      setGstNumber(b.kyc?.gstNumber || "");
      setPanNumber(b.kyc?.panNumber || "");
      setTradeLicenseNumber(b.kyc?.tradeLicenseNumber || "");
      setIsGstRegistered(Boolean(b.taxConfig?.isGstRegistered));
      setDefaultTaxRate(String(b.taxConfig?.defaultTaxRate ?? 18));
      setInvoicePrefix(b.taxConfig?.invoicePrefix || "INV");
      setQuotePrefix(b.taxConfig?.quotePrefix || "QTN");
    } catch {
      setError("Network error while loading business settings.");
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);

    const parsedPins = Array.from(
      new Set(
        servicePincodesText
          .split(/[,\s]+/)
          .map((p) => p.trim())
          .filter((p) => /^\d{4,12}$/.test(p))
      )
    );

    const payload: Record<string, unknown> = {
      name: name.trim(),
      description: description.trim(),
      logoUrl: logoUrl.trim(),
      contactEmail: contactEmail.trim().toLowerCase(),
      contactPhone: contactPhone.trim(),
      website: website.trim(),
      address: {
        line1: storeAddress.line1.trim(),
        line2: storeAddress.line2.trim(),
        city: storeAddress.city.trim(),
        state: storeAddress.state.trim(),
        pincode: storeAddress.pincode.trim(),
      },
      servicePincodes: parsedPins,
      gstNumber: gstNumber.trim().toUpperCase(),
      panNumber: panNumber.trim().toUpperCase(),
      tradeLicenseNumber: tradeLicenseNumber.trim(),
      isGstRegistered,
      defaultTaxRate: Number(defaultTaxRate) || 0,
      invoicePrefix: invoicePrefix.trim().toUpperCase() || "INV",
      quotePrefix: quotePrefix.trim().toUpperCase() || "QTN",
    };

    if (
      typeof storeAddress.latitude === "number" &&
      typeof storeAddress.longitude === "number"
    ) {
      payload.latitude = storeAddress.latitude;
      payload.longitude = storeAddress.longitude;
    }

    try {
      const res = await fetch(`/api/v1/business/${businessId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setError(json.message || "Could not save settings.");
        return;
      }

      setNotice(json.data.message || "Settings updated successfully.");
      await loadSettings();
    } catch {
      setError("Network error while saving settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="border-b border-zinc-300 pb-5">
        <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
          STORE CONFIGURATION
        </span>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
          Business Settings &amp; Storefront
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Manage your free public website URL, exact GPS store pickup pin,
          100 km service pincodes, and invoice tax settings.
        </p>
      </div>

      {/* Free Business Website URL Card */}
      <StorefrontUrlCard businessId={businessId} />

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
          Loading store settings...
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          {/* Store GPS Location & 100 km Pincodes */}
          <div className="space-y-5 border border-[#09090b] bg-white p-6">
            <div className="flex items-center gap-3 border-b border-zinc-200 pb-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
                <MapPin className="h-4 w-4" />
              </span>
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#486500]">
                  SECTION 01
                </p>
                <h2 className="text-sm font-extrabold text-zinc-950">
                  Store Pickup Address, GPS Coordinates &amp; 100 km Pincodes
                </h2>
              </div>
            </div>

            <AddressLocationPicker
              value={storeAddress}
              onChange={setStoreAddress}
              title="Store GPS Pin (Used by Smart Dispatch & Rider Navigation)"
            />

            <ServicePincodesRadiusField
              storeAddress={storeAddress}
              value={servicePincodesText}
              onChange={setServicePincodesText}
              onCoordsResolved={(lat, lng) =>
                setStoreAddress((prev) => ({
                  ...prev,
                  latitude: lat,
                  longitude: lng,
                }))
              }
            />
          </div>

          {/* Profile & Contact */}
          <div className="space-y-5 border border-[#09090b] bg-white p-6">
            <div className="flex items-center gap-3 border-b border-zinc-200 pb-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
                <Building2 className="h-4 w-4" />
              </span>
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#486500]">
                  SECTION 02
                </p>
                <h2 className="text-sm font-extrabold text-zinc-950">
                  Profile &amp; Contact Information
                </h2>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Business Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Logo URL (Optional)
                </label>
                <input
                  type="url"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                Description
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Contact Email *
                </label>
                <input
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Contact Phone *
                </label>
                <input
                  type="tel"
                  required
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  External Website
                </label>
                <input
                  type="url"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://..."
                  className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>
            </div>
          </div>

          {/* Tax & KYC */}
          <div className="space-y-5 border border-[#09090b] bg-white p-6">
            <div className="flex items-center gap-3 border-b border-zinc-200 pb-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#486500]">
                  SECTION 03
                </p>
                <h2 className="text-sm font-extrabold text-zinc-950">
                  Tax, Billing &amp; KYC Details
                </h2>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  PAN Number
                </label>
                <input
                  type="text"
                  value={panNumber}
                  onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                  className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-sm uppercase text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>
              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  GSTIN
                </label>
                <input
                  type="text"
                  value={gstNumber}
                  onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                  className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-sm uppercase text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>
              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Trade License
                </label>
                <input
                  type="text"
                  value={tradeLicenseNumber}
                  onChange={(e) => setTradeLicenseNumber(e.target.value)}
                  className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>
            </div>

            <div className="grid gap-4 border border-[#09090b] bg-[#f5f6f2] p-4 sm:grid-cols-3">
              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-bold text-zinc-950 sm:col-span-3">
                <input
                  type="checkbox"
                  checked={isGstRegistered}
                  onChange={(e) => setIsGstRegistered(e.target.checked)}
                  className="h-4 w-4 border-[#09090b] accent-[#09090b]"
                />
                This business is GST-registered for tax invoices
              </label>

              <div>
                <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Default Tax (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={28}
                  value={defaultTaxRate}
                  onChange={(e) => setDefaultTaxRate(e.target.value)}
                  className="w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Invoice Prefix
                </label>
                <input
                  type="text"
                  value={invoicePrefix}
                  onChange={(e) =>
                    setInvoicePrefix(e.target.value.toUpperCase())
                  }
                  className="w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-sm uppercase text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Quote Prefix
                </label>
                <input
                  type="text"
                  value={quotePrefix}
                  onChange={(e) => setQuotePrefix(e.target.value.toUpperCase())}
                  className="w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-sm uppercase text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end border-2 border-[#09090b] bg-white p-4 shadow-[5px_5px_0px_#09090b]">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-55 disabled:shadow-none"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Save Business Settings
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
