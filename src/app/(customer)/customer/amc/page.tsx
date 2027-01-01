"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Download,
  Loader2,
  Repeat,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";
import { CustomRazorpayModal } from "@/components/payments/CustomRazorpayModal";
import { RazorpayPayButton } from "@/components/payments/RazorpayPayButton";

interface MarketplaceAmcPlan {
  id: string;
  title: string;
  description: string;
  serviceTitle: string;
  sectorName: string;
  durationMonths: number;
  totalVisits: number;
  intervalDays: number;
  price: number;
  taxRate: number;
  grandTotal: number;
  partsDiscountPercent: number;
  prioritySupport: boolean;
  inclusions: string[];
  totalSubscribers: number;
  business: {
    id: string;
    name: string;
    city: string;
    state: string;
    ratingAvg: number;
  };
}

interface CustomerAmcSub {
  id: string;
  subscriptionNumber: string;
  planSnapshot: {
    title: string;
    serviceTitle: string;
    durationMonths: number;
    totalVisits: number;
    partsDiscountPercent: number;
    inclusions: string[];
  };
  business: { name: string; contactPhone: string; city: string };
  address: { line1: string; city: string; state: string; pincode: string };
  preferredSlot: string;
  pricing: { grandTotal: number };
  paymentStatus: string;
  status: string;
  startDate: string;
  endDate: string;
  visitsTotal: number;
  visitsCompleted: number;
  visitsRemaining: number;
  invoiceId: string | null;
  visits: Array<{
    visitNumber: number;
    scheduledDate: string;
    scheduledSlot: string;
    status: "upcoming" | "booking_created" | "completed" | "skipped";
    bookingId: string | null;
    bookingNumber: string;
  }>;
}

const TIME_SLOTS: DropdownOption[] = [
  { value: "09:00 AM - 11:00 AM", label: "09:00 AM - 11:00 AM" },
  { value: "10:00 AM - 12:00 PM", label: "10:00 AM - 12:00 PM" },
  { value: "12:00 PM - 02:00 PM", label: "12:00 PM - 02:00 PM" },
  { value: "02:00 PM - 04:00 PM", label: "02:00 PM - 04:00 PM" },
  { value: "04:00 PM - 06:00 PM", label: "04:00 PM - 06:00 PM" },
];

export default function CustomerAmcPage() {
  const [tab, setTab] = useState<"mine" | "browse">("mine");
  const [q, setQ] = useState("");
  const [subscriptions, setSubscriptions] = useState<CustomerAmcSub[]>([]);
  const [plans, setPlans] = useState<MarketplaceAmcPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Subscribe Modal State
  const [selectedPlan, setSelectedPlan] = useState<MarketplaceAmcPlan | null>(
    null
  );
  const [startDate, setStartDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [preferredSlot, setPreferredSlot] = useState("10:00 AM - 12:00 PM");
  const [phone, setPhone] = useState("");
  const [line1, setLine1] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [pincode, setPincode] = useState("");
  const [notes, setNotes] = useState("");
  const [subscribing, setSubscribing] = useState(false);

  // Payment Popup for newly created subscription
  const [paySubId, setPaySubId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [subsRes, plansRes, meRes] = await Promise.all([
        fetch("/api/v1/customer/amc", { cache: "no-store" }),
        fetch(`/api/v1/marketplace/amc?q=${encodeURIComponent(q.trim())}`, {
          cache: "no-store",
        }),
        fetch("/api/v1/auth/me", { cache: "no-store" }),
      ]);
      const [subsJson, plansJson, meJson] = await Promise.all([
        subsRes.json(),
        plansRes.json(),
        meRes.json(),
      ]);

      if (subsRes.ok && subsJson.success) {
        setSubscriptions(subsJson.data.subscriptions || []);
      }
      if (plansRes.ok && plansJson.success) {
        setPlans(plansJson.data.plans || []);
      }
      if (meRes.ok && meJson.success && meJson.data?.user?.phone) {
        setPhone((prev) => prev || meJson.data.user.phone);
      }
    } catch {
      setError("Network error while loading AMC plans.");
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    const timer = setTimeout(loadData, 200);
    return () => clearTimeout(timer);
  }, [loadData]);

  async function handleSubscribeSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedPlan) return;
    setSubscribing(true);
    setError("");
    setNotice("");

    try {
      const res = await fetch("/api/v1/customer/amc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId: selectedPlan.id,
          startDate,
          preferredSlot,
          customerPhone: phone.trim(),
          customerNotes: notes.trim(),
          address: {
            line1: line1.trim(),
            line2: "",
            city: city.trim(),
            state: stateName.trim(),
            pincode: pincode.trim(),
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not create AMC subscription.");
        return;
      }

      setSelectedPlan(null);
      setPaySubId(json.data.subscriptionId);
      setTab("mine");
    } catch {
      setError("Network error while subscribing to AMC plan.");
    } finally {
      setSubscribing(false);
    }
  }

  async function handleBookVisitNow(subId: string, visitNumber: number) {
    setBusyKey(`${subId}-${visitNumber}`);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/customer/amc/${subId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "book_visit_now", visitNumber }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not schedule visit.");
        return;
      }
      setNotice(json.data.message);
      await loadData();
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            ANNUAL MAINTENANCE CONTRACTS
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            AMC &amp; Recurring Care Plans
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Lock in year-round preventive maintenance with automatic scheduled
            bookings and zero per-visit charges.
          </p>
        </div>

        <div className="inline-flex border border-[#09090b] bg-white p-0.5">
          <button
            type="button"
            onClick={() => setTab("mine")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 font-mono text-xs font-extrabold uppercase tracking-wider ${
              tab === "mine"
                ? "bg-[#b3fc00] text-[#09090b]"
                : "text-zinc-600 hover:text-zinc-950"
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
            My Plans ({subscriptions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("browse")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 font-mono text-xs font-extrabold uppercase tracking-wider ${
              tab === "browse"
                ? "bg-[#b3fc00] text-[#09090b]"
                : "text-zinc-600 hover:text-zinc-950"
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Browse AMC Plans ({plans.length})
          </button>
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

      {loading ? (
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading AMC plans...
        </div>
      ) : tab === "mine" ? (
        subscriptions.length === 0 ? (
          <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
            <Repeat className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
            <p className="text-sm font-extrabold text-zinc-950">
              No active AMC plans yet
            </p>
            <p className="mt-1 text-xs text-zinc-600">
              Subscribe to an Annual Maintenance Contract to automate seasonal
              servicing and save on spare parts.
            </p>
            <button
              type="button"
              onClick={() => setTab("browse")}
              className="mt-5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 font-mono text-xs font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
            >
              Browse Available AMC Plans
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {subscriptions.map((sub) => {
              const pct = Math.round(
                (sub.visitsCompleted / Math.max(1, sub.visitsTotal)) * 100
              );
              const nextUpcoming = sub.visits.find(
                (v) => v.status === "upcoming"
              );

              return (
                <div
                  key={sub.id}
                  className="border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b] sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-xs font-extrabold text-zinc-950">
                          {sub.subscriptionNumber}
                        </span>
                        <span
                          className={`border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                            sub.status === "active"
                              ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                              : sub.status === "completed"
                              ? "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
                              : "border-amber-600 bg-amber-50 text-amber-900"
                          }`}
                        >
                          {sub.status.replace(/_/g, " ")}
                        </span>
                      </div>
                      <h3 className="mt-2 text-lg font-extrabold text-zinc-950">
                        {sub.planSnapshot.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-zinc-600">
                        Provider:{" "}
                        <strong className="text-zinc-950">
                          {sub.business.name}
                        </strong>{" "}
                        · Valid{" "}
                        <span className="font-mono font-bold text-zinc-900">
                          {sub.startDate} → {sub.endDate}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {sub.status === "pending_payment" && (
                        <RazorpayPayButton
                          targetType="amc_subscription"
                          targetId={sub.id}
                          label={`Pay ₹${sub.pricing.grandTotal.toLocaleString("en-IN")} to Activate`}
                          onSuccess={(info) => {
                            setNotice(info.message);
                            loadData();
                          }}
                          onError={(msg) => setError(msg)}
                        />
                      )}
                      {sub.invoiceId && (
                        <a
                          href={`/api/v1/documents/invoice/${sub.invoiceId}/pdf`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-2 font-mono text-[11px] font-bold uppercase text-zinc-950 hover:bg-[#f7ffe6]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Invoice PDF
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Progress */}
                  <div className="mt-4 space-y-1.5">
                    <div className="flex justify-between font-mono text-[10px] font-extrabold uppercase">
                      <span>
                        Visits Used: {sub.visitsCompleted} / {sub.visitsTotal}
                      </span>
                      <span className="text-[#364c00]">
                        {sub.visitsRemaining} Remaining
                      </span>
                    </div>
                    <div className="h-2.5 border border-[#09090b] bg-[#f5f6f2]">
                      <div
                        className="h-full bg-[#b3fc00]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {/* Visit Timeline */}
                  <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {sub.visits.map((v) => (
                      <div
                        key={v.visitNumber}
                        className={`border p-3 text-xs ${
                          v.status === "completed"
                            ? "border-[#09090b] bg-[#f7ffe6]"
                            : v.status === "booking_created"
                            ? "border-[#09090b] bg-[#09090b] text-white"
                            : "border-zinc-300 bg-[#f5f6f2]"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] font-extrabold uppercase">
                            Visit #{v.visitNumber}
                          </span>
                          <span
                            className={`font-mono text-[9px] font-extrabold uppercase ${
                              v.status === "booking_created"
                                ? "text-[#b3fc00]"
                                : v.status === "completed"
                                ? "text-[#364c00]"
                                : "text-zinc-500"
                            }`}
                          >
                            {v.status.replace(/_/g, " ")}
                          </span>
                        </div>
                        <p className="mt-1 flex items-center gap-1 font-mono text-[11px] font-bold">
                          <Calendar className="h-3 w-3" />
                          {v.scheduledDate}
                        </p>
                        {v.bookingNumber && (
                          <Link
                            href="/customer/bookings"
                            className="mt-1.5 inline-block font-mono text-[10px] font-extrabold text-[#b3fc00] underline"
                          >
                            Track {v.bookingNumber} →
                          </Link>
                        )}
                      </div>
                    ))}
                  </div>

                  {sub.status === "active" && nextUpcoming && (
                    <div className="mt-4 flex justify-end border-t border-zinc-200 pt-3.5">
                      <button
                        type="button"
                        disabled={
                          busyKey === `${sub.id}-${nextUpcoming.visitNumber}`
                        }
                        onClick={() =>
                          handleBookVisitNow(sub.id, nextUpcoming.visitNumber)
                        }
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                      >
                        {busyKey === `${sub.id}-${nextUpcoming.visitNumber}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CalendarClock className="h-3.5 w-3.5" />
                        )}
                        Book Visit #{nextUpcoming.visitNumber} Now (₹0)
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="space-y-4">
          <div className="border border-[#09090b] bg-white p-4">
            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search AC AMC, RO purifier care, provider..."
                className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
            </div>
          </div>

          {plans.length === 0 ? (
            <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center text-xs font-bold text-zinc-600">
              No AMC plans match your search yet.
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {plans.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-col justify-between border border-[#09090b] bg-white p-5 transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[5px_5px_0px_#09090b]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#121900]">
                        {p.sectorName}
                      </span>
                      <span className="border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#b3fc00]">
                        {p.totalVisits} VISITS / {p.durationMonths}M
                      </span>
                    </div>

                    <h3 className="mt-3 text-base font-extrabold text-zinc-950">
                      {p.title}
                    </h3>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-600">
                      <Building2 className="h-3.5 w-3.5 text-[#486500]" />
                      {p.business.name} · {p.business.city}
                    </p>

                    {p.description && (
                      <p className="mt-2 text-xs text-zinc-600">
                        {p.description}
                      </p>
                    )}

                    {p.inclusions.length > 0 && (
                      <ul className="mt-3 space-y-1 text-xs text-zinc-700">
                        {p.inclusions.slice(0, 4).map((inc, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#486500]" />
                            <span>{inc}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {p.partsDiscountPercent > 0 && (
                      <p className="mt-3 inline-block border border-[#09090b] bg-[#f7ffe6] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-[#121900]">
                        +{p.partsDiscountPercent}% Off Spare Parts
                      </p>
                    )}
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-zinc-200 pt-4">
                    <div>
                      <p className="font-mono text-xl font-extrabold text-zinc-950">
                        ₹{p.grandTotal.toLocaleString("en-IN")}
                      </p>
                      <p className="font-mono text-[10px] text-zinc-500">
                        ~₹
                        {Math.round(p.grandTotal / p.totalVisits).toLocaleString(
                          "en-IN"
                        )}
                        /visit incl. GST
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setError("");
                        setSelectedPlan(p);
                      }}
                      className="border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                    >
                      Subscribe →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Subscribe Details Modal */}
      <AnimatePresence>
        {selectedPlan && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedPlan(null)}
              className="fixed inset-0 bg-zinc-950/75"
            />
            <motion.form
              initial={{ opacity: 0, scale: 0.98, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 10 }}
              onSubmit={handleSubscribeSubmit}
              className="relative z-10 w-full max-w-lg overflow-hidden border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#b3fc00]"
            >
              <div className="flex items-start justify-between gap-3 border-b-2 border-[#b3fc00] bg-[#09090b] px-6 py-4 text-white">
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#b3fc00]">
                    ACTIVATE AMC PLAN · ₹
                    {selectedPlan.grandTotal.toLocaleString("en-IN")}
                  </p>
                  <h2 className="mt-1 text-base font-extrabold">
                    {selectedPlan.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPlan(null)}
                  className="border border-zinc-700 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-[#b3fc00] hover:text-[#09090b]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-4 p-6">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                      First Visit Date *
                    </label>
                    <input
                      type="date"
                      required
                      min={new Date().toISOString().slice(0, 10)}
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                      Preferred Time Slot *
                    </label>
                    <AnimatedDropdown
                      options={TIME_SLOTS}
                      value={preferredSlot}
                      onChange={setPreferredSlot}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                    Contact Mobile *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit phone number"
                    className="w-full border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                    Service Address *
                  </label>
                  <input
                    type="text"
                    required
                    value={line1}
                    onChange={(e) => setLine1(e.target.value)}
                    placeholder="Flat / House No., Street, Landmark"
                    className="w-full border border-zinc-300 px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="City *"
                    className="border border-zinc-300 px-3 py-2 text-xs focus:border-[#09090b] focus:outline-none"
                  />
                  <input
                    type="text"
                    required
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    placeholder="State *"
                    className="border border-zinc-300 px-3 py-2 text-xs focus:border-[#09090b] focus:outline-none"
                  />
                  <input
                    type="text"
                    required
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                    placeholder="Pincode *"
                    className="border border-zinc-300 px-3 py-2 font-mono text-xs focus:border-[#09090b] focus:outline-none"
                  />
                </div>

                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Appliance brand / model / notes (optional)"
                  className="w-full border border-zinc-300 px-3 py-2 text-xs focus:border-[#09090b] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-zinc-200 bg-[#f5f6f2] px-6 py-4">
                <button
                  type="button"
                  onClick={() => setSelectedPlan(null)}
                  className="border border-[#09090b] bg-white px-4 py-2 font-mono text-xs font-bold uppercase text-zinc-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={subscribing}
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-5 py-2 font-mono text-xs font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                >
                  {subscribing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Continue to Pay ₹
                  {selectedPlan.grandTotal.toLocaleString("en-IN")}
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Branded Custom Razorpay Checkout Popup */}
      <CustomRazorpayModal
        open={Boolean(paySubId)}
        targetType="amc_subscription"
        targetId={paySubId || undefined}
        onClose={() => {
          setPaySubId(null);
          loadData();
        }}
        onSuccess={(info) => {
          setNotice(info.message);
          loadData();
        }}
        onError={(msg) => setError(msg)}
      />
    </div>
  );
}
