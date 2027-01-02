"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Search,
  ShieldCheck,
  Star,
  X,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";
import {
  PromoCodeBox,
  type PromoAppliedState,
} from "@/components/promos/PromoCodeBox";
import {
  SponsoredTrackerCard,
  trackSponsoredClick,
} from "@/components/marketplace/SponsoredTrackerCard";

interface MarketplaceService {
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
  totalBookings: number;
  sector: { id: string; name: string } | null;
  isSponsored?: boolean;
  sponsoredCampaignId?: string | null;
  business: {
    id: string;
    name: string;
    city: string;
    state: string;
    servicePincodes: string[];
    ratingAvg: number;
    ratingCount: number;
    isGstRegistered: boolean;
    defaultTaxRate: number;
    partnerBadgeLabel?: string;
  } | null;
}

const PRICING_FILTERS: DropdownOption[] = [
  { value: "all", label: "All Pricing Types" },
  { value: "fixed", label: "Fixed Price" },
  { value: "hourly", label: "Hourly Rate" },
  { value: "quote", label: "Quote / Inspection" },
];

const TIME_SLOTS = [
  "09:00 AM - 11:00 AM",
  "11:00 AM - 01:00 PM",
  "02:00 PM - 04:00 PM",
  "04:00 PM - 06:00 PM",
  "06:00 PM - 08:00 PM",
];

const EMPTY_PROMO: PromoAppliedState = {
  couponCode: "",
  couponDiscount: 0,
  applyReferralCredits: false,
  referralCreditUsed: 0,
  totalDiscount: 0,
  finalPayable: 0,
};

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function getTomorrowDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

export default function CustomerMarketplacePage() {
  const router = useRouter();

  const [sectorOptions, setSectorOptions] = useState<DropdownOption[]>([
    { value: "all", label: "All Sectors" },
  ]);
  const [services, setServices] = useState<MarketplaceService[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [sectorId, setSectorId] = useState("all");
  const [pincode, setPincode] = useState("");
  const [pricingType, setPricingType] = useState("all");
  const [warrantyOnly, setWarrantyOnly] = useState(false);

  // Booking Modal State
  const [selectedService, setSelectedService] =
    useState<MarketplaceService | null>(null);
  const [scheduledDate, setScheduledDate] = useState(getTomorrowDate());
  const [scheduledSlot, setScheduledSlot] = useState(TIME_SLOTS[0]);
  const [customerPhone, setCustomerPhone] = useState("");
  const [line1, setLine1] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [bookingPincode, setBookingPincode] = useState("");
  const [customerNotes, setCustomerNotes] = useState("");
  const [bookingPromo, setBookingPromo] =
    useState<PromoAppliedState>(EMPTY_PROMO);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState("");

  useEffect(() => {
    async function loadMeta() {
      const [secRes, meRes] = await Promise.all([
        fetch("/api/v1/sectors"),
        fetch("/api/v1/auth/me", { cache: "no-store" }),
      ]);
      const [secJson, meJson] = await Promise.all([
        secRes.json(),
        meRes.json(),
      ]);

      if (secRes.ok && secJson.success) {
        const opts: DropdownOption[] = [
          { value: "all", label: "All Sectors" },
          ...secJson.data.sectors.map((s: { id: string; name: string }) => ({
            value: s.id,
            label: s.name,
          })),
        ];
        setSectorOptions(opts);
      }

      if (meRes.ok && meJson.success && meJson.data.user?.phone) {
        setCustomerPhone(meJson.data.user.phone);
      }
    }
    loadMeta();
  }, []);

  const fetchServices = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      if (sectorId !== "all") params.set("sectorId", sectorId);
      if (pincode.trim()) params.set("pincode", pincode.trim());
      if (pricingType !== "all") params.set("pricingType", pricingType);
      if (warrantyOnly) params.set("warrantyOnly", "true");

      const res = await fetch(
        `/api/v1/marketplace/services?${params.toString()}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (res.ok && json.success) {
        setServices(json.data.services);
      }
    } finally {
      setLoading(false);
    }
  }, [searchQuery, sectorId, pincode, pricingType, warrantyOnly]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchServices();
    }, 250);
    return () => clearTimeout(timer);
  }, [fetchServices]);

  // Derived pricing & promo totals for the currently open booking modal
  const isQuoteService = selectedService?.pricingType === "quote";
  const serviceSubtotal = isQuoteService
    ? 0
    : round2(Number(selectedService?.basePrice || 0));
  const estimatedTaxRate = selectedService?.business?.isGstRegistered
    ? Number(selectedService.business.defaultTaxRate ?? 18)
    : 0;
  const estimatedTax = round2((serviceSubtotal * estimatedTaxRate) / 100);
  const bookingGrossTotal = round2(serviceSubtotal + estimatedTax);
  const bookingFinalPayable = round2(
    Math.max(
      0,
      bookingGrossTotal -
        bookingPromo.couponDiscount -
        bookingPromo.referralCreditUsed
    )
  );

  const bookingBusinessIds = useMemo(
    () =>
      selectedService?.business?.id ? [selectedService.business.id] : [],
    [selectedService?.business?.id]
  );

  function openBookingModal(svc: MarketplaceService) {
    if (svc.isSponsored && svc.sponsoredCampaignId) {
      trackSponsoredClick(svc.sponsoredCampaignId);
    }
    setSelectedService(svc);
    setBookingError("");
    setBookingPromo(EMPTY_PROMO);
    if (svc.business) {
      setCity(svc.business.city || "");
      setStateName(svc.business.state || "");
      setBookingPincode(
        pincode.trim() || svc.business.servicePincodes[0] || ""
      );
    }
  }

  function closeBookingModal() {
    if (bookingBusy) return;
    setSelectedService(null);
    setBookingPromo(EMPTY_PROMO);
    setBookingError("");
  }

  async function handleConfirmBooking(e: FormEvent) {
    e.preventDefault();
    if (!selectedService || bookingBusy) return;

    setBookingError("");
    setBookingBusy(true);
    try {
      const res = await fetch("/api/v1/customer/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceId: selectedService.id,
          scheduledDate,
          scheduledSlot,
          customerPhone: customerPhone.trim(),
          customerNotes: customerNotes.trim(),
          address: {
            line1: line1.trim(),
            line2: "",
            city: city.trim(),
            state: stateName.trim(),
            pincode: bookingPincode.trim(),
          },
          couponCode: isQuoteService ? "" : bookingPromo.couponCode,
          applyReferralCredits: isQuoteService
            ? false
            : bookingPromo.applyReferralCredits,
        }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        const firstErr = json.errors
          ? Object.values(json.errors as Record<string, string[]>).flat()[0]
          : null;
        setBookingError(
          firstErr || json.message || "Could not complete booking."
        );
        return;
      }

      setSelectedService(null);
      setBookingPromo(EMPTY_PROMO);
      setCustomerNotes("");
      router.push(
        `/customer/bookings?created=${encodeURIComponent(
          json.data.booking.bookingNumber
        )}`
      );
    } catch {
      setBookingError("Network error while submitting booking.");
    } finally {
      setBookingBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            SERVICE MARKETPLACE
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Explore Verified Services
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Search KYC-verified businesses across AC, Painting, Electrical,
            Plumbing, and more.
          </p>
        </div>

        <div className="border border-[#09090b] bg-white px-4 py-2 text-right">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Available Listings
          </p>
          <p className="font-mono text-lg font-extrabold text-zinc-950">
            {services.length}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="space-y-3 border border-[#09090b] bg-white p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search AC, painting, wiring..."
              className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <AnimatedDropdown
            options={sectorOptions}
            value={sectorId}
            onChange={setSectorId}
          />

          <div className="relative">
            <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#486500]" />
            <input
              type="text"
              value={pincode}
              onChange={(e) => setPincode(e.target.value.replace(/\s+/g, ""))}
              placeholder="Filter by pincode (e.g. 721301)"
              className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 font-mono text-xs text-zinc-950 placeholder:font-sans placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <AnimatedDropdown
            options={PRICING_FILTERS}
            value={pricingType}
            onChange={setPricingType}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-3">
          <button
            type="button"
            onClick={() => setWarrantyOnly((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 border px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase tracking-wider transition-colors ${
              warrantyOnly
                ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                : "border-zinc-300 bg-[#f5f6f2] text-zinc-700 hover:border-[#09090b] hover:bg-[#f7ffe6] hover:text-[#09090b]"
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {warrantyOnly
              ? "Showing Warranty-Backed Services Only"
              : "Filter: Warranty Included (₹0 Re-Visit)"}
          </button>

          {warrantyOnly && (
            <button
              type="button"
              onClick={() => setWarrantyOnly(false)}
              className="font-mono text-[10px] font-bold uppercase text-zinc-500 underline hover:text-zinc-950"
            >
              Clear Warranty Filter
            </button>
          )}
        </div>
      </div>

      {/* Service Results */}
      {loading ? (
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Searching verified providers...
        </div>
      ) : services.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
          <Search className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
          <p className="text-sm font-extrabold text-zinc-950">
            No matching verified services found
          </p>
          <p className="mt-1 text-xs text-zinc-600">
            Try clearing your pincode, sector, or warranty filter. Only services
            from Admin-approved businesses appear here.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {services.map((svc) => (
            <SponsoredTrackerCard
              key={svc.id}
              campaignId={svc.isSponsored ? svc.sponsoredCampaignId : null}
              className={`flex flex-col justify-between bg-white transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 ${
                svc.isSponsored
                  ? "border-2 border-[#09090b] shadow-[4px_4px_0px_#b3fc00] hover:shadow-[6px_6px_0px_#b3fc00]"
                  : "border border-[#09090b] hover:shadow-[5px_5px_0px_#09090b]"
              }`}
            >
              <div className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {svc.isSponsored && (
                      <span className="border border-[#09090b] bg-[#b3fc00] px-2 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider text-[#09090b]">
                        SPONSORED
                      </span>
                    )}
                    <span className="border border-[#09090b] bg-[#f7ffe6] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#121900]">
                      {svc.sector?.name || "Service"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {svc.business?.partnerBadgeLabel && (
                      <span className="border border-[#09090b] bg-[#b3fc00] px-2 py-0.5 font-mono text-[9px] font-black uppercase text-[#09090b]">
                        {svc.business.partnerBadgeLabel}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-[#b3fc00]">
                      <CheckCircle2 className="h-3 w-3" />
                      KYC Verified
                    </span>
                  </div>
                </div>

                <h3 className="mt-3.5 text-base font-extrabold text-zinc-950">
                  {svc.title}
                </h3>

                {svc.business && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                    <p className="flex items-center gap-1.5 font-semibold text-zinc-700">
                      <Building2 className="h-3.5 w-3.5 text-[#486500]" />
                      {svc.business.name} · {svc.business.city}
                    </p>
                    {(svc.business.ratingCount ?? 0) > 0 && (
                      <span className="inline-flex items-center gap-1 border border-amber-600 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-amber-900">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                        {svc.business.ratingAvg.toFixed(1)} (
                        {svc.business.ratingCount})
                      </span>
                    )}
                  </div>
                )}

                {svc.description && (
                  <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-zinc-600">
                    {svc.description}
                  </p>
                )}

                <div className="mt-3.5 flex flex-wrap gap-2 border border-zinc-200 bg-[#f5f6f2] px-3 py-2 font-mono text-[11px] font-semibold text-zinc-700">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-[#486500]" />
                    {svc.durationMins} mins
                  </span>
                  {svc.warrantyDays > 0 && (
                    <span className="inline-flex items-center gap-1 border border-[#09090b] bg-[#f7ffe6] px-1.5 py-0.5 text-[10px] font-extrabold text-[#121900]">
                      <ShieldCheck className="h-3 w-3 text-[#486500]" />
                      {svc.warrantyDays}-Day Warranty
                    </span>
                  )}
                </div>

                {svc.inclusions.length > 0 && (
                  <ul className="mt-3.5 space-y-1.5 border-t border-zinc-200 pt-3 text-xs text-zinc-700">
                    {svc.inclusions.slice(0, 3).map((inc, idx) => (
                      <li
                        key={`${svc.id}-inc-${idx}`}
                        className="flex items-start gap-1.5"
                      >
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#486500]" />
                        <span className="truncate">{inc}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-zinc-200 bg-[#f5f6f2] px-5 py-3.5">
                <div>
                  <p className="font-mono text-lg font-extrabold text-zinc-950">
                    {svc.pricingType === "quote"
                      ? "QUOTE"
                      : `₹${svc.basePrice.toLocaleString("en-IN")}`}
                  </p>
                  <p className="font-mono text-[10px] font-bold uppercase text-zinc-500">
                    {svc.pricingType === "hourly"
                      ? "per hour"
                      : svc.pricingType === "fixed"
                      ? "fixed price"
                      : "inspection"}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => openBookingModal(svc)}
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
                >
                  <Calendar className="h-3.5 w-3.5" />
                  Book Now
                </button>
              </div>
            </SponsoredTrackerCard>
          ))}
        </div>
      )}

      {/* Architectural Booking Modal */}
      <AnimatePresence>
        {selectedService && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeBookingModal}
              className="fixed inset-0 bg-zinc-950/75"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.98, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 10 }}
              transition={{ duration: 0.16 }}
              className="relative z-10 flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#b3fc00]"
            >
              {/* Obsidian Modal Header */}
              <div className="flex items-start justify-between gap-3 border-b-2 border-[#b3fc00] bg-[#09090b] px-6 py-4 text-white">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="bg-[#b3fc00] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b]">
                      {selectedService.business?.name}
                    </span>
                    {selectedService.business?.partnerBadgeLabel && (
                      <span className="border border-[#b3fc00] px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-[#b3fc00]">
                        {selectedService.business.partnerBadgeLabel}
                      </span>
                    )}
                    {selectedService.business &&
                      selectedService.business.ratingCount > 0 && (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[#b3fc00]">
                          <Star className="h-3 w-3 fill-[#b3fc00] text-[#b3fc00]" />
                          {selectedService.business.ratingAvg.toFixed(1)} (
                          {selectedService.business.ratingCount})
                        </span>
                      )}
                  </div>
                  <h2 className="mt-2 text-lg font-extrabold text-white">
                    Book: {selectedService.title}
                  </h2>
                  <p className="mt-0.5 font-mono text-[11px] text-zinc-400">
                    {isQuoteService
                      ? "Inspection / custom quotation (approved before work begins)"
                      : `Base Price: ₹${selectedService.basePrice.toLocaleString(
                          "en-IN"
                        )}${
                          selectedService.business?.isGstRegistered
                            ? ` + ${selectedService.business.defaultTaxRate}% GST`
                            : ""
                        }`}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={bookingBusy}
                  onClick={closeBookingModal}
                  className="border border-zinc-700 bg-zinc-900 p-2 text-zinc-300 hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b] disabled:opacity-40"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6">
                {/* Automatic Service Warranty Protection Callout */}
                {selectedService.warrantyDays > 0 && (
                  <div className="mb-4 flex items-start gap-2.5 border-2 border-[#09090b] bg-[#f7ffe6] p-3 text-xs text-[#121900]">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#486500]" />
                    <div>
                      <p className="font-mono text-[11px] font-extrabold uppercase">
                        {selectedService.warrantyDays}-Day Service Warranty
                        Included Automatically
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-700">
                        Starts automatically upon Completion OTP sign-off.
                        Covers 1-click ₹0 priority re-visits if the same issue
                        recurs within {selectedService.warrantyDays} days.
                      </p>
                    </div>
                  </div>
                )}

                {bookingError && (
                  <div className="mb-4 flex items-start gap-2 border border-red-600 bg-red-50 p-3 text-xs font-semibold text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{bookingError}</span>
                  </div>
                )}

                <form
                  id="customer-service-booking-form"
                  onSubmit={handleConfirmBooking}
                  className="space-y-4"
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                        Preferred Date *
                      </label>
                      <input
                        type="date"
                        required
                        min={new Date().toISOString().slice(0, 10)}
                        value={scheduledDate}
                        onChange={(e) => setScheduledDate(e.target.value)}
                        className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                        Contact Phone *
                      </label>
                      <input
                        type="tel"
                        required
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                    </div>
                  </div>

                  {/* Time Slot Buttons */}
                  <div>
                    <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      Select Time Slot *
                    </label>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {TIME_SLOTS.map((slot) => {
                        const active = scheduledSlot === slot;
                        return (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => setScheduledSlot(slot)}
                            className={`border px-2.5 py-2 font-mono text-[11px] font-bold transition-colors ${
                              active
                                ? "border-[#09090b] bg-[#b3fc00] font-extrabold text-[#09090b]"
                                : "border-zinc-300 bg-white text-zinc-700 hover:border-[#09090b] hover:bg-[#f7ffe6]"
                            }`}
                          >
                            {slot}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      Service Address *
                    </label>
                    <input
                      type="text"
                      required
                      value={line1}
                      onChange={(e) => setLine1(e.target.value)}
                      placeholder="House/Flat No., Street, Landmark"
                      className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                        City *
                      </label>
                      <input
                        type="text"
                        required
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                        State *
                      </label>
                      <input
                        type="text"
                        required
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        className="w-full border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                        Pincode *
                      </label>
                      <input
                        type="text"
                        required
                        value={bookingPincode}
                        onChange={(e) => setBookingPincode(e.target.value)}
                        className="w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                    </div>
                  </div>

                  {selectedService.business &&
                    selectedService.business.servicePincodes.length > 0 && (
                      <p className="border border-zinc-200 bg-[#f5f6f2] px-3 py-2 font-mono text-[11px] text-zinc-600">
                        Provider pincodes:{" "}
                        <strong className="text-zinc-900">
                          {selectedService.business.servicePincodes
                            .slice(0, 12)
                            .join(", ")}
                          {selectedService.business.servicePincodes.length > 12
                            ? ` +${
                                selectedService.business.servicePincodes
                                  .length - 12
                              } more`
                            : ""}
                        </strong>
                      </p>
                    )}

                  <div>
                    <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      Special Instructions (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={customerNotes}
                      onChange={(e) => setCustomerNotes(e.target.value)}
                      placeholder="e.g., Split AC outdoor unit is on 2nd-floor balcony..."
                      className="w-full border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>

                  {/* Promo Codes, Referral Credits & Live Estimate */}
                  {!isQuoteService && bookingGrossTotal > 0 ? (
                    <div className="space-y-3 border-t border-zinc-200 pt-4">
                      <PromoCodeBox
                        key={selectedService.id}
                        targetType="services"
                        businessIds={bookingBusinessIds}
                        subtotal={serviceSubtotal}
                        grossTotal={bookingGrossTotal}
                        onChange={setBookingPromo}
                      />

                      <div className="space-y-1.5 border border-[#09090b] bg-[#09090b] p-4 font-mono text-xs text-white">
                        <div className="flex justify-between text-zinc-400">
                          <span>
                            Service Charge
                            {selectedService.pricingType === "hourly"
                              ? " (Est. 1st hr)"
                              : ""}
                          </span>
                          <span>
                            ₹
                            {serviceSubtotal.toLocaleString("en-IN", {
                              minimumFractionDigits: 2,
                            })}
                          </span>
                        </div>

                        {estimatedTax > 0 && (
                          <div className="flex justify-between text-zinc-400">
                            <span>GST ({estimatedTaxRate}%)</span>
                            <span>
                              ₹
                              {estimatedTax.toLocaleString("en-IN", {
                                minimumFractionDigits: 2,
                              })}
                            </span>
                          </div>
                        )}

                        {bookingPromo.couponDiscount > 0 && (
                          <div className="flex justify-between font-bold text-[#b3fc00]">
                            <span>Promo ({bookingPromo.couponCode})</span>
                            <span>
                              -₹
                              {bookingPromo.couponDiscount.toLocaleString(
                                "en-IN",
                                { minimumFractionDigits: 2 }
                              )}
                            </span>
                          </div>
                        )}

                        {bookingPromo.referralCreditUsed > 0 && (
                          <div className="flex justify-between font-bold text-[#b3fc00]">
                            <span>Referral Credits</span>
                            <span>
                              -₹
                              {bookingPromo.referralCreditUsed.toLocaleString(
                                "en-IN",
                                { minimumFractionDigits: 2 }
                              )}
                            </span>
                          </div>
                        )}

                        <div className="flex justify-between border-t border-zinc-800 pt-2 text-sm font-extrabold text-[#b3fc00]">
                          <span>ESTIMATED PAYABLE</span>
                          <span>
                            ₹
                            {bookingFinalPayable.toLocaleString("en-IN", {
                              minimumFractionDigits: 2,
                            })}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="border border-zinc-300 bg-[#f5f6f2] px-3 py-2.5 text-[11px] text-zinc-600">
                      Quote-based inspection — promo codes and referral credits
                      apply once the provider sends your final quotation or
                      invoice.
                    </p>
                  )}
                </form>
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-zinc-200 bg-[#f5f6f2] px-6 py-4">
                <button
                  type="button"
                  disabled={bookingBusy}
                  onClick={closeBookingModal}
                  className="border border-[#09090b] bg-white px-4 py-2 text-xs font-bold uppercase tracking-wider text-zinc-900 hover:bg-zinc-100 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="customer-service-booking-form"
                  disabled={bookingBusy}
                  className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-5 py-2 text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                >
                  {bookingBusy && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  {isQuoteService
                    ? "Confirm Inspection"
                    : bookingFinalPayable === 0
                    ? "Confirm Free Booking (₹0)"
                    : `Confirm Booking · ₹${bookingFinalPayable.toLocaleString(
                        "en-IN"
                      )}`}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
