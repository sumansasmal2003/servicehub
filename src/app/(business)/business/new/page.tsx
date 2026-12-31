"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  FileText,
  Globe,
  Loader2,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";
import {
  AddressLocationPicker,
  type ShippingAddressValue,
} from "@/components/location/AddressLocationPicker";
import { ServicePincodesRadiusField } from "@/components/location/ServicePincodesRadiusField";

const EMPTY_STORE_ADDRESS: ShippingAddressValue = {
  line1: "",
  line2: "",
  city: "",
  state: "",
  pincode: "",
  latitude: null,
  longitude: null,
};

export default function RegisterNewBusinessPage() {
  const router = useRouter();

  const [sectorOptions, setSectorOptions] = useState<DropdownOption[]>([]);
  const [loadingSectors, setLoadingSectors] = useState(true);

  // Core Business Profile
  const [name, setName] = useState("");
  const [sectorId, setSectorId] = useState("");
  const [description, setDescription] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [website, setWebsite] = useState("");

  // GPS Store Location & 100 km Service Pincodes
  const [storeAddress, setStoreAddress] =
    useState<ShippingAddressValue>(EMPTY_STORE_ADDRESS);
  const [servicePincodesText, setServicePincodesText] = useState("");

  // KYC & Tax / Billing Setup
  const [gstNumber, setGstNumber] = useState("");
  const [panNumber, setPanNumber] = useState("");
  const [tradeLicenseNumber, setTradeLicenseNumber] = useState("");
  const [isGstRegistered, setIsGstRegistered] = useState(false);
  const [defaultTaxRate, setDefaultTaxRate] = useState("18");
  const [invoicePrefix, setInvoicePrefix] = useState("INV");
  const [quotePrefix, setQuotePrefix] = useState("QTN");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadMeta() {
      try {
        const [secRes, meRes] = await Promise.all([
          fetch("/api/v1/sectors", { cache: "no-store" }),
          fetch("/api/v1/auth/me", { cache: "no-store" }),
        ]);
        const [secJson, meJson] = await Promise.all([
          secRes.json(),
          meRes.json(),
        ]);

        if (active && secRes.ok && secJson.success) {
          const opts: DropdownOption[] = (secJson.data?.sectors ?? []).map(
            (s: { id: string; name: string }) => ({
              value: s.id,
              label: s.name,
            })
          );
          setSectorOptions(opts);
          if (opts.length > 0) {
            setSectorId((prev) => prev || opts[0].value);
          }
        }

        if (active && meRes.ok && meJson.success && meJson.data?.user) {
          setContactEmail((prev) => prev || meJson.data.user.email || "");
          setContactPhone((prev) => prev || meJson.data.user.phone || "");
        }
      } catch {
        if (active) setError("Could not load available service sectors.");
      } finally {
        if (active) setLoadingSectors(false);
      }
    }
    loadMeta();
    return () => {
      active = false;
    };
  }, []);

  const hasGpsPin =
    typeof storeAddress.latitude === "number" &&
    typeof storeAddress.longitude === "number";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");

    if (!sectorId) {
      setError("Please select a business sector.");
      return;
    }

    if (
      storeAddress.line1.trim().length < 3 ||
      storeAddress.city.trim().length < 2 ||
      storeAddress.state.trim().length < 2 ||
      storeAddress.pincode.trim().length < 4
    ) {
      setError("Please complete all required store address fields.");
      return;
    }

    const parsedServicePincodes = Array.from(
      new Set(
        servicePincodesText
          .split(/[,\s]+/)
          .map((p) => p.trim())
          .filter((p) => /^\d{4,12}$/.test(p))
      )
    );

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        sectorId,
        description: description.trim(),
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
        servicePincodes: parsedServicePincodes,
        gstNumber: gstNumber.trim().toUpperCase(),
        panNumber: panNumber.trim().toUpperCase(),
        tradeLicenseNumber: tradeLicenseNumber.trim(),
        isGstRegistered,
        defaultTaxRate: Number(defaultTaxRate) || 0,
        invoicePrefix: invoicePrefix.trim().toUpperCase() || "INV",
        quotePrefix: quotePrefix.trim().toUpperCase() || "QTN",
      };

      if (hasGpsPin) {
        payload.latitude = storeAddress.latitude;
        payload.longitude = storeAddress.longitude;
      }

      const res = await fetch("/api/v1/business", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        const firstErr = json.errors
          ? Object.values(json.errors as Record<string, string[]>).flat()[0]
          : null;
        setError(firstErr || json.message || "Could not register business.");
        return;
      }

      const createdId = json.data?.business?.id;
      router.push(createdId ? `/business/${createdId}` : "/business");
      router.refresh();
    } catch {
      setError("Network error while registering business.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      {/* Header */}
      <div className="border-b border-zinc-300 pb-5">
        <Link
          href="/business"
          className="inline-flex items-center gap-1.5 border border-zinc-300 bg-white px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700 transition-colors hover:border-[#09090b] hover:bg-[#f7ffe6] hover:text-[#09090b]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to My Businesses
        </Link>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <span className="border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            NEW WORKSPACE
          </span>
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            FREE STOREFRONT INCLUDED
          </span>
        </div>

        <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
          Register Your Business &amp; Store Location
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Pin your exact store GPS location and auto-fill every service &amp;
          delivery PIN code within a 100 km radius.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 border border-red-600 bg-red-50 p-4 text-xs font-semibold text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Section 1: Business Profile */}
        <div className="space-y-5 border border-[#09090b] bg-white p-6">
          <div className="flex items-center gap-3 border-b border-zinc-200 pb-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
              <Building2 className="h-4 w-4" />
            </span>
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#486500]">
                STEP 01
              </p>
              <h2 className="text-sm font-extrabold text-zinc-950">
                Business Profile &amp; Contact
              </h2>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                Business / Store Name *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Apex Cooling & Spare Parts"
                className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
            </div>

            <div>
              <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                Primary Sector *
              </label>
              {loadingSectors ? (
                <div className="flex items-center gap-2 border border-zinc-300 bg-[#f5f6f2] px-3.5 py-2.5 text-xs text-zinc-600">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#09090b]" />
                  Loading sectors...
                </div>
              ) : (
                <AnimatedDropdown
                  options={sectorOptions}
                  value={sectorId}
                  onChange={setSectorId}
                  placeholder="Select industry sector"
                />
              )}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
              About Your Business
            </label>
            <textarea
              rows={3}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe your specialties, product catalog, and service guarantees..."
              className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                Business Email *
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="store@example.com"
                  className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                Business Phone *
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="tel"
                  required
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="10-digit phone"
                  className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                External Website (Optional)
              </label>
              <div className="relative">
                <Globe className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="url"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://..."
                  className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Section 2: GPS Store Location & 100 km Service Pincodes */}
        <div className="space-y-5 border border-[#09090b] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
                <MapPin className="h-4 w-4" />
              </span>
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#486500]">
                  STEP 02
                </p>
                <h2 className="text-sm font-extrabold text-zinc-950">
                  Exact Store Pickup Location (GPS) &amp; 100 km Service
                  Pincodes
                </h2>
              </div>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 border px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase tracking-wider ${
                hasGpsPin
                  ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                  : "border-amber-600 bg-amber-50 text-amber-900"
              }`}
            >
              {hasGpsPin ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Store GPS Locked
                </>
              ) : (
                "Pin GPS to Auto-Fill 100 km"
              )}
            </span>
          </div>

          <AddressLocationPicker
            value={storeAddress}
            onChange={setStoreAddress}
            title="Store Pickup Address & Live GPS Pin"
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

        {/* Section 3: KYC & Billing Configuration */}
        <div className="space-y-5 border border-[#09090b] bg-white p-6">
          <div className="flex items-center gap-3 border-b border-zinc-200 pb-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#486500]">
                STEP 03
              </p>
              <h2 className="text-sm font-extrabold text-zinc-950">
                KYC Verification &amp; Tax Billing Config
              </h2>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                PAN Number
              </label>
              <input
                type="text"
                maxLength={10}
                value={panNumber}
                onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                placeholder="10-char PAN"
                className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-sm uppercase text-zinc-950 placeholder:font-sans placeholder:normal-case focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
            </div>

            <div>
              <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                GSTIN (Optional)
              </label>
              <input
                type="text"
                maxLength={15}
                value={gstNumber}
                onChange={(e) => {
                  const next = e.target.value.toUpperCase();
                  setGstNumber(next);
                  if (next.trim().length >= 15) setIsGstRegistered(true);
                }}
                placeholder="15-char GSTIN"
                className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-sm uppercase text-zinc-950 placeholder:font-sans placeholder:normal-case focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
            </div>

            <div>
              <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                Trade License No. (Optional)
              </label>
              <input
                type="text"
                maxLength={50}
                value={tradeLicenseNumber}
                onChange={(e) => setTradeLicenseNumber(e.target.value)}
                placeholder="License reference"
                className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
            </div>
          </div>

          <div className="grid gap-4 border border-[#09090b] bg-[#f5f6f2] p-4 sm:grid-cols-4">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-bold text-zinc-950 sm:col-span-4">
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
                minLength={2}
                maxLength={10}
                value={invoicePrefix}
                onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase())}
                className="w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-sm uppercase text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
            </div>

            <div>
              <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                Quote Prefix
              </label>
              <input
                type="text"
                minLength={2}
                maxLength={10}
                value={quotePrefix}
                onChange={(e) => setQuotePrefix(e.target.value.toUpperCase())}
                className="w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-sm uppercase text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
            </div>

            <div className="flex items-end">
              <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-[#364c00]">
                <FileText className="h-3.5 w-3.5 text-[#486500]" />
                Starts at #1001
              </p>
            </div>
          </div>
        </div>

        {/* Submit Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-2 border-[#09090b] bg-white p-5 shadow-[5px_5px_0px_#09090b]">
          <p className="font-mono text-[11px] font-semibold text-zinc-700">
            {hasGpsPin
              ? `GPS READY: (${storeAddress.latitude!.toFixed(4)}, ${storeAddress.longitude!.toFixed(4)})`
              : "NO GPS PIN LOCKED — ADDRESS WILL BE AUTO-GEOCODED ON SUBMIT"}
          </p>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-55 disabled:shadow-none"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                Register Business &amp; Submit KYC
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
