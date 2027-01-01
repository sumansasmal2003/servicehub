"use client";

import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Loader2,
  Pause,
  Play,
  Plus,
  Power,
  RefreshCw,
  Repeat,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

interface BusinessServiceOption {
  id: string;
  title: string;
  basePrice: number;
  pricingType: string;
}

interface BusinessAmcPlan {
  id: string;
  serviceId: string;
  serviceTitle: string;
  title: string;
  description: string;
  durationMonths: number;
  totalVisits: number;
  intervalDays: number;
  price: number;
  taxRate: number;
  grandTotal: number;
  partsDiscountPercent: number;
  prioritySupport: boolean;
  inclusions: string[];
  isActive: boolean;
  totalSubscribers: number;
}

interface BusinessAmcSub {
  id: string;
  subscriptionNumber: string;
  planTitle: string;
  serviceTitle: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  address: { line1: string; city: string; pincode: string };
  preferredSlot: string;
  grandTotal: number;
  paymentStatus: string;
  status: string;
  startDate: string;
  endDate: string;
  visitsTotal: number;
  visitsCompleted: number;
  visitsRemaining: number;
  visits: Array<{
    visitNumber: number;
    scheduledDate: string;
    scheduledSlot: string;
    status: "upcoming" | "booking_created" | "completed" | "skipped";
    bookingId: string | null;
    bookingNumber: string;
  }>;
}

const SUB_STATUS_OPTIONS: DropdownOption[] = [
  { value: "all", label: "All Contracts" },
  { value: "active", label: "Active" },
  { value: "pending_payment", label: "Awaiting Payment" },
  { value: "paused", label: "Paused" },
  { value: "completed", label: "Completed" },
];

function BusinessAmcContent() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;

  const [tab, setTab] = useState<"contracts" | "plans">("contracts");
  const [statusFilter, setStatusFilter] = useState("all");

  const [services, setServices] = useState<BusinessServiceOption[]>([]);
  const [plans, setPlans] = useState<BusinessAmcPlan[]>([]);
  const [subscriptions, setSubscriptions] = useState<BusinessAmcSub[]>([]);
  const [summary, setSummary] = useState({
    totalContracts: 0,
    activeContracts: 0,
    totalRevenue: 0,
    remainingVisitsTotal: 0,
  });

  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Create Plan Form
  const [serviceId, setServiceId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [durationMonths, setDurationMonths] = useState("12");
  const [totalVisits, setTotalVisits] = useState("4");
  const [price, setPrice] = useState("2499");
  const [taxRate, setTaxRate] = useState("18");
  const [partsDiscount, setPartsDiscount] = useState("10");
  const [inclusionsInput, setInclusionsInput] = useState(
    "Jet pump servicing, Gas pressure check, Filter & coil deep clean, Priority breakdown visit"
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [plansRes, subsRes] = await Promise.all([
        fetch(`/api/v1/business/${businessId}/amc/plans`, {
          cache: "no-store",
        }),
        fetch(
          `/api/v1/business/${businessId}/amc/subscriptions?status=${statusFilter}`,
          { cache: "no-store" }
        ),
      ]);
      const [plansJson, subsJson] = await Promise.all([
        plansRes.json(),
        subsRes.json(),
      ]);

      if (!plansRes.ok || !plansJson.success) {
        setError(plansJson.message || "Failed to load AMC plans.");
        return;
      }

      const svcList: BusinessServiceOption[] = plansJson.data.services || [];
      setServices(svcList);
      setPlans(plansJson.data.plans || []);
      if (svcList.length > 0) {
        setServiceId((prev) => prev || svcList[0].id);
      }

      if (subsRes.ok && subsJson.success) {
        setSummary(subsJson.data.summary);
        setSubscriptions(subsJson.data.subscriptions || []);
      }
    } catch {
      setError("Network error while loading AMC console.");
    } finally {
      setLoading(false);
    }
  }, [businessId, statusFilter]);

  useEffect(() => {
    if (businessId) loadAll();
  }, [businessId, loadAll]);

  const serviceDropdownOptions: DropdownOption[] = services.map((s) => ({
    value: s.id,
    label: s.title,
    badge: `₹${s.basePrice}`,
  }));

  async function handleCreatePlan(e: FormEvent) {
    e.preventDefault();
    if (!serviceId) {
      setError(
        "Create at least one active Service first before adding an AMC plan."
      );
      return;
    }
    setBusyKey("create-plan");
    setError("");
    setNotice("");
    try {
      const inclusions = inclusionsInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await fetch(`/api/v1/business/${businessId}/amc/plans`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceId,
          title,
          description,
          durationMonths: Number(durationMonths),
          totalVisits: Number(totalVisits),
          price: Number(price),
          taxRate: Number(taxRate),
          partsDiscountPercent: Number(partsDiscount),
          prioritySupport: true,
          inclusions,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not create AMC plan.");
        return;
      }
      setNotice(json.data.message);
      setTitle("");
      setDescription("");
      await loadAll();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleTogglePlan(plan: BusinessAmcPlan) {
    setBusyKey(`plan-${plan.id}`);
    setError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/amc/plans/${plan.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: !plan.isActive }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update plan.");
        return;
      }
      setNotice(json.data.message);
      await loadAll();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeletePlan(plan: BusinessAmcPlan) {
    setBusyKey(`del-${plan.id}`);
    setError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/amc/plans/${plan.id}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not delete plan.");
        return;
      }
      setNotice(json.data.message);
      await loadAll();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSubscriptionAction(
    key: string,
    payload: Record<string, unknown>
  ) {
    setBusyKey(key);
    setError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/amc/subscriptions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Action failed.");
        return;
      }
      setNotice(json.data.message);
      await loadAll();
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
            RECURRING MAINTENANCE
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            AMC &amp; Recurring Service Plans
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Sell prepaid Annual Maintenance Contracts that auto-generate
            scheduled bookings, notify customers, and track remaining visits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busyKey === "scheduler"}
            onClick={() =>
              handleSubscriptionAction("scheduler", {
                action: "run_scheduler",
                leadDays: 5,
              })
            }
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
          >
            {busyKey === "scheduler" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CalendarClock className="h-3.5 w-3.5" />
            )}
            Run Auto-Scheduler
          </button>

          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-zinc-950 hover:bg-[#f7ffe6]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white shadow-[4px_4px_0px_#b3fc00]">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            AMC Contract Revenue
          </p>
          <p className="mt-3 font-mono text-3xl font-extrabold text-[#b3fc00]">
            ₹{summary.totalRevenue.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 font-mono text-[10px] text-zinc-400">
            Prepaid contracts collected
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Active Contracts
          </p>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {summary.activeContracts}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {summary.totalContracts} total subscriptions
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Remaining Visits Due
          </p>
          <p className="mt-3 font-mono text-3xl font-extrabold text-[#364c00]">
            {summary.remainingVisitsTotal}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Across active subscribers
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Published AMC Plans
          </p>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {plans.filter((p) => p.isActive).length}{" "}
            <span className="text-sm font-semibold text-zinc-500">
              / {plans.length}
            </span>
          </p>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="inline-flex border border-[#09090b] bg-white p-0.5">
        <button
          type="button"
          onClick={() => setTab("contracts")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 font-mono text-xs font-extrabold uppercase tracking-wider ${
            tab === "contracts"
              ? "bg-[#b3fc00] text-[#09090b]"
              : "text-zinc-600 hover:text-zinc-950"
          }`}
        >
          <Repeat className="h-3.5 w-3.5" />
          Customer Contracts ({subscriptions.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("plans")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 font-mono text-xs font-extrabold uppercase tracking-wider ${
            tab === "plans"
              ? "bg-[#b3fc00] text-[#09090b]"
              : "text-zinc-600 hover:text-zinc-950"
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          AMC Plans Builder ({plans.length})
        </button>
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
          Loading AMC workspace...
        </div>
      ) : tab === "contracts" ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between border border-[#09090b] bg-white p-4">
            <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
              Active &amp; Past Contracts
            </h2>
            <div className="w-52">
              <AnimatedDropdown
                options={SUB_STATUS_OPTIONS}
                value={statusFilter}
                onChange={setStatusFilter}
              />
            </div>
          </div>

          {subscriptions.length === 0 ? (
            <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
              <Repeat className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
              <p className="text-sm font-extrabold text-zinc-950">
                No AMC contracts yet
              </p>
              <p className="mt-1 text-xs text-zinc-600">
                Publish an AMC plan under the Plans Builder tab so customers can
                subscribe online.
              </p>
            </div>
          ) : (
            subscriptions.map((sub) => {
              const pct = Math.round(
                (sub.visitsCompleted / Math.max(1, sub.visitsTotal)) * 100
              );
              const nextUpcoming = sub.visits.find(
                (v) => v.status === "upcoming"
              );

              return (
                <div
                  key={sub.id}
                  className="border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[11px] font-extrabold text-zinc-950">
                          {sub.subscriptionNumber}
                        </span>
                        <span
                          className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                            sub.status === "active"
                              ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                              : sub.status === "completed"
                              ? "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
                              : "border-amber-600 bg-amber-50 text-amber-900"
                          }`}
                        >
                          {sub.status.replace(/_/g, " ")}
                        </span>
                        <span className="border border-zinc-300 bg-white px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-zinc-700">
                          {sub.paymentStatus}
                        </span>
                      </div>
                      <h3 className="mt-2 text-base font-extrabold text-zinc-950">
                        {sub.planTitle}
                      </h3>
                      <p className="mt-0.5 text-xs text-zinc-600">
                        Customer:{" "}
                        <strong className="text-zinc-950">
                          {sub.customerName}
                        </strong>{" "}
                        ({sub.customerPhone}) · {sub.address.line1},{" "}
                        {sub.address.city} ({sub.address.pincode})
                      </p>
                    </div>

                    <div className="text-right font-mono">
                      <p className="text-lg font-extrabold text-zinc-950">
                        ₹{sub.grandTotal.toLocaleString("en-IN")}
                      </p>
                      <p className="text-[10px] font-bold text-zinc-500">
                        {sub.startDate} → {sub.endDate}
                      </p>
                    </div>
                  </div>

                  {/* Visit Progress Bar */}
                  <div className="mt-4 space-y-1.5">
                    <div className="flex justify-between font-mono text-[10px] font-extrabold uppercase">
                      <span>
                        Visits Completed: {sub.visitsCompleted} /{" "}
                        {sub.visitsTotal}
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

                  {/* Visit Chips */}
                  <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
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
                        <p className="mt-1 font-mono text-[11px] font-bold">
                          {v.scheduledDate}
                        </p>
                        {v.bookingNumber && (
                          <Link
                            href={`/business/${businessId}/bookings`}
                            className="mt-1 inline-block font-mono text-[10px] font-bold text-[#b3fc00] underline"
                          >
                            {v.bookingNumber} →
                          </Link>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Controls */}
                  {sub.status === "active" || sub.status === "paused" ? (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-3.5">
                      <div>
                        {sub.status === "active" && nextUpcoming && (
                          <button
                            type="button"
                            disabled={
                              busyKey ===
                              `spawn-${sub.id}-${nextUpcoming.visitNumber}`
                            }
                            onClick={() =>
                              handleSubscriptionAction(
                                `spawn-${sub.id}-${nextUpcoming.visitNumber}`,
                                {
                                  action: "spawn_visit",
                                  subscriptionId: sub.id,
                                  visitNumber: nextUpcoming.visitNumber,
                                }
                              )
                            }
                            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                          >
                            <CalendarClock className="h-3.5 w-3.5" />
                            Generate Visit #{nextUpcoming.visitNumber} Booking
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={busyKey === `toggle-${sub.id}`}
                        onClick={() =>
                          handleSubscriptionAction(`toggle-${sub.id}`, {
                            action: "set_status",
                            subscriptionId: sub.id,
                            status: sub.status === "active" ? "paused" : "active",
                          })
                        }
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-zinc-900 hover:bg-[#f7ffe6]"
                      >
                        {sub.status === "active" ? (
                          <>
                            <Pause className="h-3 w-3" />
                            Pause Contract
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3" />
                            Resume Contract
                          </>
                        )}
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Create AMC Plan Form */}
          <form
            onSubmit={handleCreatePlan}
            className="border border-[#09090b] bg-white p-6"
          >
            <div className="mb-5 flex items-center gap-2.5 border-b border-zinc-200 pb-3.5">
              <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
                <Plus className="h-4 w-4 stroke-[2.5]" />
              </span>
              <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                Create New AMC Plan
              </h2>
            </div>

            {services.length === 0 ? (
              <p className="border border-amber-600 bg-amber-50 p-4 text-xs font-semibold text-amber-950">
                Add at least one active service in your{" "}
                <Link
                  href={`/business/${businessId}/services`}
                  className="underline"
                >
                  Services Catalog
                </Link>{" "}
                first so recurring visits can link to it.
              </p>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      Linked Service *
                    </label>
                    <AnimatedDropdown
                      options={serviceDropdownOptions}
                      value={serviceId}
                      onChange={setServiceId}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      AMC Plan Title *
                    </label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g., Split AC Annual Care (4 Quarterly Visits)"
                      className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      Duration (Months) *
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      required
                      value={durationMonths}
                      onChange={(e) => setDurationMonths(e.target.value)}
                      className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-bold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      Total Visits Included *
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={52}
                      required
                      value={totalVisits}
                      onChange={(e) => setTotalVisits(e.target.value)}
                      className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-bold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      Plan Price Excl. Tax (₹) *
                    </label>
                    <input
                      type="number"
                      min={1}
                      step="any"
                      required
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                      className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-bold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      GST Rate (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={28}
                      value={taxRate}
                      onChange={(e) => setTaxRate(e.target.value)}
                      className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-bold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      Spare Parts Discount (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={partsDiscount}
                      onChange={(e) => setPartsDiscount(e.target.value)}
                      className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-bold text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      Short Description
                    </label>
                    <input
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Ideal for 1.5T–2T home & office units"
                      className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>

                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      Included Checklist Items (comma separated)
                    </label>
                    <input
                      type="text"
                      value={inclusionsInput}
                      onChange={(e) => setInclusionsInput(e.target.value)}
                      className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>
                </div>

                <div className="mt-5 flex justify-end border-t border-zinc-200 pt-4">
                  <button
                    type="submit"
                    disabled={busyKey === "create-plan"}
                    className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-5 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                  >
                    {busyKey === "create-plan" && (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    )}
                    Publish AMC Plan
                  </button>
                </div>
              </>
            )}
          </form>

          {/* Plans Grid */}
          <div className="grid gap-5 md:grid-cols-2">
            {plans.map((p) => (
              <div
                key={p.id}
                className="flex flex-col justify-between border border-[#09090b] bg-white p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span
                        className={`inline-block border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                          p.isActive
                            ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                            : "border-zinc-400 bg-zinc-200 text-zinc-700"
                        }`}
                      >
                        {p.isActive ? "Live" : "Paused"}
                      </span>
                      <h3 className="mt-2 text-base font-extrabold text-zinc-950">
                        {p.title}
                      </h3>
                      <p className="mt-0.5 font-mono text-[11px] text-zinc-600">
                        {p.serviceTitle} · {p.totalVisits} visits /{" "}
                        {p.durationMonths} months (every ~{p.intervalDays}d)
                      </p>
                    </div>
                    <div className="text-right font-mono">
                      <p className="text-lg font-extrabold text-zinc-950">
                        ₹{p.grandTotal.toLocaleString("en-IN")}
                      </p>
                      <p className="text-[10px] text-zinc-500">
                        incl. {p.taxRate}% GST
                      </p>
                    </div>
                  </div>

                  {p.inclusions.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {p.inclusions.map((inc, idx) => (
                        <span
                          key={idx}
                          className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 text-[11px] font-medium text-zinc-800"
                        >
                          {inc}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-zinc-200 pt-3.5">
                  <span className="font-mono text-[11px] font-bold text-zinc-600">
                    {p.totalSubscribers} subscriber
                    {p.totalSubscribers === 1 ? "" : "s"}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyKey === `plan-${p.id}`}
                      onClick={() => handleTogglePlan(p)}
                      className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-zinc-900 hover:bg-[#f7ffe6]"
                    >
                      <Power className="h-3 w-3" />
                      {p.isActive ? "Pause" : "Activate"}
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === `del-${p.id}`}
                      onClick={() => handleDeletePlan(p)}
                      className="inline-flex items-center gap-1 border border-red-600 bg-white px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function BusinessAmcPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading AMC workspace...
        </div>
      }
    >
      <BusinessAmcContent />
    </Suspense>
  );
}
