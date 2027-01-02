"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  CreditCard,
  KeyRound,
  Loader2,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  Star,
  Wrench,
  XCircle,
} from "lucide-react";
import { AnimatedDropdown } from "@/components/ui/AnimatedDropdown";
import { BookingChatBox } from "@/components/bookings/BookingChatBox";
import {
  ReviewModal,
  type ReviewTarget,
} from "@/components/reviews/ReviewModal";
import { RazorpayPayButton } from "@/components/payments/RazorpayPayButton";
import {
  BookingQuoteApprovalCard,
  type CustomerBookingQuotation,
} from "@/components/bookings/BookingQuoteApprovalCard";
import { CustomRazorpayModal } from "@/components/payments/CustomRazorpayModal";
import { WarrantyBadge } from "@/components/warranty/WarrantyBadge";
import {
  WarrantyClaimModal,
  type WarrantyClaimTarget,
} from "@/components/warranty/WarrantyClaimModal";
import type { WarrantyStatus } from "@/lib/warranty-utils";

interface CustomerBooking {
  id: string;
  bookingNumber: string;
  serviceSnapshot: { title: string; pricingType?: string; warrantyDays: number };
  scheduledDate: string;
  scheduledSlot: string;
  address: { line1: string; city: string; state: string; pincode: string };
  couponCode?: string;
  pricing: {
    serviceAmount: number;
    taxAmount: number;
    couponDiscount?: number;
    referralCreditUsed?: number;
    totalAmount: number;
  };
  status: string;
  paymentStatus?: "unpaid" | "partial" | "paid" | "refunded";
  startOtp: string;
  completionOtp: string;
  technicianNotes: string;
  cancellationReason: string;
  business: { id: string; name: string; contactPhone: string } | null;
  technician: { name: string; phone: string } | null;
  linkedQuotation?: CustomerBookingQuotation | null;
  isWarrantyRevisit?: boolean;
  warranty?: WarrantyStatus | null;
  warrantyClaim?: {
    id: string;
    claimNumber: string;
    status: string;
    revisitBookingNumber?: string;
  } | null;
}

const FILTER_OPTIONS = [
  { value: "all", label: "All Bookings" },
  { value: "active", label: "Active Bookings" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

const STEPS = [
  { key: "pending", label: "Placed" },
  { key: "assigned", label: "Tech Assigned" },
  { key: "en_route", label: "En Route" },
  { key: "in_progress", label: "In Progress" },
  { key: "completed", label: "Completed" },
];

function getStepIndex(status: string): number {
  switch (status) {
    case "pending":
    case "confirmed":
    case "offer_sent":
      return 0;
    case "assigned":
      return 1;
    case "en_route":
      return 2;
    case "in_progress":
      return 3;
    case "completed":
      return 4;
    default:
      return -1;
  }
}

function getBookingPaymentBadge(paymentStatus?: string): {
  label: string;
  className: string;
} {
  if (paymentStatus === "paid") {
    return {
      label: "Paid Online",
      className: "border-[#09090b] bg-[#f7ffe6] text-[#121900]",
    };
  }
  if (paymentStatus === "partial") {
    return {
      label: "Advance Paid",
      className: "border-[#09090b] bg-[#f7ffe6] text-[#364c00]",
    };
  }
  if (paymentStatus === "refunded") {
    return {
      label: "Refunded",
      className: "border-zinc-400 bg-zinc-200 text-zinc-700",
    };
  }
  return {
    label: "Unpaid",
    className: "border-amber-600 bg-amber-50 text-amber-900",
  };
}

function CustomerBookingsContent() {
  const searchParams = useSearchParams();
  const createdBanner = searchParams.get("created");

  const [filter, setFilter] = useState("all");
  const [bookings, setBookings] = useState<CustomerBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [openChatId, setOpenChatId] = useState<string | null>(null);
  const [openPayId, setOpenPayId] = useState<string | null>(null);
  const [payAmounts, setPayAmounts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(
    createdBanner ? `Booking ${createdBanner} confirmed! Track it below.` : ""
  );
  const [reviewsBySource, setReviewsBySource] = useState<
    Record<
      string,
      {
        businessRating: number;
        technicianRating: number | null;
        businessReply: string;
      }
    >
  >({});
  const [reviewTarget, setReviewTarget] = useState<ReviewTarget | null>(null);
  const [razorpayQuoteTarget, setRazorpayQuoteTarget] = useState<{
    bookingId: string;
    amount: number;
    quoteNumber: string;
  } | null>(null);
  const [warrantyTarget, setWarrantyTarget] =
    useState<WarrantyClaimTarget | null>(null);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [res, revRes] = await Promise.all([
        fetch(`/api/v1/customer/bookings?status=${filter}`, {
          cache: "no-store",
        }),
        fetch("/api/v1/customer/reviews", { cache: "no-store" }),
      ]);
      const [json, revJson] = await Promise.all([res.json(), revRes.json()]);
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load bookings.");
        return;
      }
      setBookings(json.data.bookings);
      if (revRes.ok && revJson.success) {
        const map: Record<
          string,
          {
            businessRating: number;
            technicianRating: number | null;
            businessReply: string;
          }
        > = {};
        for (const r of revJson.data.reviews) {
          if (r.sourceType === "booking") map[r.sourceId] = r;
        }
        setReviewsBySource(map);
      }
    } catch {
      setError("Network error while loading bookings.");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  function togglePaymentPanel(booking: CustomerBooking) {
    if (openPayId === booking.id) {
      setOpenPayId(null);
      return;
    }
    setOpenPayId(booking.id);
    setPayAmounts((prev) => ({
      ...prev,
      [booking.id]:
        prev[booking.id] ?? String(booking.pricing.totalAmount || ""),
    }));
  }

  async function handleCancel(bookingId: string) {
    setBusyId(bookingId);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/v1/customer/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "cancel",
          reason: "Cancelled by customer from portal.",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not cancel booking.");
        return;
      }
      setNotice("Booking cancelled.");
      await loadBookings();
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
            SERVICE TRACKER
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            My Service Bookings
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Track live service progress, approve inspection quotes, claim ₹0
            warranty re-visits, share Start/Completion OTPs, and chat directly.
          </p>
        </div>

        <div className="w-56">
          <AnimatedDropdown
            options={FILTER_OPTIONS}
            value={filter}
            onChange={setFilter}
          />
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
          Loading your bookings...
        </div>
      ) : bookings.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
          <Calendar className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
          <p className="text-sm font-extrabold text-zinc-950">
            No bookings yet
          </p>
          <p className="mt-1 text-xs text-zinc-600">
            Explore verified services to schedule your first appointment.
          </p>
          <Link
            href="/customer"
            className="mt-5 inline-flex items-center border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300]"
          >
            Browse Services
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {bookings.map((b) => {
            const stepIdx = getStepIndex(b.status);
            const isCancelled = b.status === "cancelled";
            const canCancel =
              !isCancelled &&
              b.status !== "in_progress" &&
              b.status !== "completed";
            const canPayOnline =
              !isCancelled &&
              !b.isWarrantyRevisit &&
              b.pricing.totalAmount > 0 &&
              b.paymentStatus !== "paid" &&
              b.paymentStatus !== "refunded";
            const chatOpen = openChatId === b.id;
            const payOpen = openPayId === b.id;
            const payBadge = getBookingPaymentBadge(b.paymentStatus);

            const total = b.pricing.totalAmount;
            const advance25 = Math.max(1, Math.round(total * 0.25));
            const advance50 = Math.max(1, Math.round(total * 0.5));
            const rawPayInput = payAmounts[b.id] ?? String(total);
            const parsedPayAmount = Number(rawPayInput);
            const isValidPayAmount =
              Number.isFinite(parsedPayAmount) &&
              parsedPayAmount >= 1 &&
              parsedPayAmount <= total;
            const isPayingFull = isValidPayAmount && parsedPayAmount >= total;

            return (
              <div
                key={b.id}
                className="border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b] sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-xs font-extrabold text-zinc-950">
                        {b.bookingNumber}
                      </span>
                      <span
                        className={`border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                          isCancelled
                            ? "border-red-600 bg-red-50 text-red-700"
                            : b.status === "completed"
                            ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                            : "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
                        }`}
                      >
                        {b.status.replace(/_/g, " ")}
                      </span>
                      {b.isWarrantyRevisit && (
                        <span className="inline-flex items-center gap-1 border border-[#09090b] bg-[#b3fc00] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b]">
                          <ShieldCheck className="h-3 w-3" />
                          ₹0 Warranty Re-Visit · Priority SLA
                        </span>
                      )}
                      {!isCancelled && !b.isWarrantyRevisit && total > 0 && (
                        <span
                          className={`border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${payBadge.className}`}
                        >
                          {payBadge.label}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 text-lg font-extrabold text-zinc-950">
                      {b.serviceSnapshot.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-zinc-600">
                      Provider:{" "}
                      <strong className="text-zinc-950">
                        {b.business?.name}
                      </strong>{" "}
                      (
                      <span className="font-mono">
                        {b.business?.contactPhone}
                      </span>
                      )
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="font-mono text-xl font-extrabold text-zinc-950">
                      {b.isWarrantyRevisit
                        ? "₹0"
                        : total > 0
                        ? `₹${total.toLocaleString("en-IN")}`
                        : "QUOTE"}
                    </p>
                    {b.isWarrantyRevisit ? (
                      <p className="font-mono text-[10px] font-bold uppercase text-[#364c00]">
                        Warranty Covered
                      </p>
                    ) : (
                      b.pricing.taxAmount > 0 && (
                        <p className="font-mono text-[10px] text-zinc-500">
                          incl. ₹{b.pricing.taxAmount} tax
                        </p>
                      )
                    )}
                  </div>
                </div>

                {/* Sharp Architectural Progress Stepper */}
                {!isCancelled && (
                  <div className="mt-5 grid grid-cols-5 gap-1.5">
                    {STEPS.map((step, idx) => {
                      const done = idx <= stepIdx;
                      const current =
                        idx === stepIdx && b.status !== "completed";
                      return (
                        <div key={step.key} className="flex flex-col gap-1.5">
                          <div
                            className={`h-2 border border-[#09090b] ${
                              done
                                ? current
                                  ? "bg-[#b3fc00]"
                                  : "bg-[#09090b]"
                                : "border-zinc-300 bg-zinc-100"
                            }`}
                          />
                          <span
                            className={`font-mono text-[9px] font-extrabold uppercase tracking-wider sm:text-[10px] ${
                              done ? "text-zinc-950" : "text-zinc-400"
                            }`}
                          >
                            {step.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Details + Security OTP Panel */}
                <div className="mt-5 grid gap-3 border border-zinc-300 bg-[#f5f6f2] p-4 text-xs sm:grid-cols-3">
                  <div>
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                      Schedule &amp; Location
                    </p>
                    <p className="mt-1.5 flex items-center gap-1.5 font-bold text-zinc-950">
                      <Calendar className="h-3.5 w-3.5 text-[#486500]" />
                      {b.scheduledDate} · {b.scheduledSlot}
                    </p>
                    <p className="mt-1 flex items-start gap-1.5 text-zinc-700">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#486500]" />
                      <span>
                        {b.address.line1}, {b.address.city} ({b.address.pincode}
                        )
                      </span>
                    </p>
                  </div>

                  <div>
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                      Assigned Technician
                    </p>
                    {b.technician ? (
                      <>
                        <p className="mt-1.5 flex items-center gap-1.5 font-extrabold text-zinc-950">
                          <Wrench className="h-3.5 w-3.5 text-[#486500]" />
                          {b.technician.name}
                        </p>
                        <p className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-zinc-700">
                          <Phone className="h-3.5 w-3.5 text-[#486500]" />
                          {b.technician.phone}
                        </p>
                      </>
                    ) : (
                      <p className="mt-1.5 text-zinc-600">
                        Waiting for technician assignment...
                      </p>
                    )}
                  </div>

                  {/* Obsidian Security OTP Box */}
                  {!isCancelled && b.status !== "completed" && (
                    <div className="border-2 border-[#09090b] bg-[#09090b] p-3 text-white">
                      <p className="flex items-center gap-1.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#b3fc00]">
                        <KeyRound className="h-3.5 w-3.5" />
                        Verification OTPs
                      </p>
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <div>
                          <span className="block font-mono text-[9px] uppercase text-zinc-400">
                            Start OTP
                          </span>
                          <span className="font-mono text-base font-black tracking-[0.22em] text-[#b3fc00]">
                            {b.startOtp}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="block font-mono text-[9px] uppercase text-zinc-400">
                            Complete OTP
                          </span>
                          <span className="font-mono text-base font-black tracking-[0.22em] text-white">
                            {b.completionOtp}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* On-Site Inspection Quotation & 1-Tap Approval */}
                {!isCancelled && b.linkedQuotation && (
                  <BookingQuoteApprovalCard
                    bookingId={b.id}
                    businessId={b.business?.id || ""}
                    paymentStatus={b.paymentStatus}
                    quotation={b.linkedQuotation}
                    onUpdated={(msg) => {
                      setNotice(msg);
                      setError("");
                      loadBookings();
                    }}
                    onError={(msg) => setError(msg)}
                    onLaunchPayment={(payload) =>
                      setRazorpayQuoteTarget(payload)
                    }
                  />
                )}

                {b.technicianNotes && (
                  <p className="mt-3 text-xs text-zinc-700">
                    <strong className="font-mono text-[11px] uppercase text-zinc-950">
                      Technician Summary:
                    </strong>{" "}
                    {b.technicianNotes}
                  </p>
                )}

                {isCancelled && b.cancellationReason && (
                  <p className="mt-3 border border-red-600 bg-red-50 px-3 py-2 text-xs text-red-700">
                    <strong>Cancellation Reason:</strong> {b.cancellationReason}
                  </p>
                )}

                {/* Active Service Warranty Countdown & 1-Click ₹0 Re-Visit Claim */}
                {b.status === "completed" &&
                  !b.isWarrantyRevisit &&
                  b.warranty?.hasWarranty && (
                    <WarrantyBadge
                      warranty={b.warranty}
                      existingClaim={b.warrantyClaim}
                      claimLabel="1-Click ₹0 Re-Visit Claim"
                      onClaimClick={() =>
                        setWarrantyTarget({
                          sourceType: "booking",
                          sourceId: b.id,
                          sourceReference: b.bookingNumber,
                          itemTitle: b.serviceSnapshot.title,
                          periodLabel: b.warranty!.periodLabel,
                          remainingDays: b.warranty!.remainingDays,
                        })
                      }
                    />
                  )}

                {/* Actions */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setOpenChatId(chatOpen ? null : b.id)}
                      className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2 font-mono text-[11px] font-bold uppercase text-zinc-950 hover:bg-[#f7ffe6]"
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-[#486500]" />
                      {chatOpen ? "Hide Chat" : "Chat with Provider / Tech"}
                    </button>

                    {canPayOnline && (
                      <button
                        type="button"
                        onClick={() => togglePaymentPanel(b)}
                        className={`inline-flex items-center gap-1.5 border border-[#09090b] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase transition-colors ${
                          payOpen
                            ? "bg-[#09090b] text-[#b3fc00]"
                            : "bg-[#b3fc00] text-[#09090b] hover:bg-[#a1e300]"
                        }`}
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        {payOpen
                          ? "Close Payment"
                          : b.paymentStatus === "partial"
                          ? "Pay Balance / More"
                          : "Pay Online / Advance"}
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {b.status === "completed" &&
                      !b.isWarrantyRevisit &&
                      (reviewsBySource[b.id] ? (
                        <span className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#f7ffe6] px-3 py-1.5 font-mono text-[11px] font-extrabold text-[#121900]">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                          Rated {reviewsBySource[b.id].businessRating}★
                          {reviewsBySource[b.id].technicianRating
                            ? ` · Tech ${reviewsBySource[b.id].technicianRating}★`
                            : ""}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setReviewTarget({
                              sourceType: "booking",
                              sourceId: b.id,
                              sourceNumber: b.bookingNumber,
                              title: b.serviceSnapshot.title,
                              businessName:
                                b.business?.name || "Service Provider",
                              technicianName: b.technician?.name || null,
                            })
                          }
                          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                        >
                          <Star className="h-3.5 w-3.5" />
                          Rate Service &amp; Tech
                        </button>
                      ))}

                    {canCancel && (
                      <button
                        type="button"
                        disabled={busyId === b.id}
                        onClick={() => handleCancel(b.id)}
                        className="inline-flex items-center gap-1.5 border border-red-600 bg-white px-3.5 py-2 font-mono text-[11px] font-bold uppercase text-red-600 hover:bg-red-50 disabled:opacity-55"
                      >
                        {busyId === b.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" />
                        )}
                        Cancel Booking
                      </button>
                    )}
                  </div>
                </div>

                {/* Online Advance / Full Payment Panel */}
                {payOpen && canPayOnline && (
                  <div className="mt-4 space-y-3 border-2 border-[#09090b] bg-[#f7ffe6] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#121900]">
                          Online Booking Payment (Razorpay)
                        </p>
                        <p className="mt-0.5 text-xs text-zinc-700">
                          Pay an advance now to confirm priority dispatch, or
                          settle the full ₹{total.toLocaleString("en-IN")}{" "}
                          upfront.
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { label: "25% Advance", amt: advance25 },
                          { label: "50% Advance", amt: advance50 },
                          { label: "Full Amount", amt: total },
                        ].map((preset) => {
                          const selected = Number(rawPayInput) === preset.amt;
                          return (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() =>
                                setPayAmounts((prev) => ({
                                  ...prev,
                                  [b.id]: String(preset.amt),
                                }))
                              }
                              className={`border px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase transition-colors ${
                                selected
                                  ? "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
                                  : "border-[#09090b] bg-white text-zinc-900 hover:bg-[#b3fc00]"
                              }`}
                            >
                              {preset.label} (₹
                              {preset.amt.toLocaleString("en-IN")})
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-end gap-3">
                      <div className="w-44">
                        <label className="mb-1 block font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-700">
                          Payable Amount (₹)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={total}
                          step="any"
                          value={rawPayInput}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) =>
                            setPayAmounts((prev) => ({
                              ...prev,
                              [b.id]: e.target.value,
                            }))
                          }
                          className="w-full border border-[#09090b] bg-white px-3 py-2 font-mono text-sm font-extrabold text-zinc-950 focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                        />
                      </div>

                      <RazorpayPayButton
                        targetType="booking"
                        targetId={b.id}
                        customAmount={
                          isValidPayAmount ? parsedPayAmount : total
                        }
                        disabled={!isValidPayAmount}
                        label={
                          isValidPayAmount
                            ? isPayingFull
                              ? `Pay Full ₹${parsedPayAmount.toLocaleString("en-IN")}`
                              : `Pay Advance ₹${parsedPayAmount.toLocaleString("en-IN")}`
                            : "Enter Valid Amount"
                        }
                        className="py-2.5"
                        onSuccess={(info) => {
                          setNotice(info.message);
                          setError("");
                          setOpenPayId(null);
                          loadBookings();
                        }}
                        onError={(msg) => setError(msg)}
                      />
                    </div>

                    {b.paymentStatus === "partial" && (
                      <p className="font-mono text-[10px] font-semibold text-[#364c00]">
                        An advance payment is already recorded for this booking.
                        You can also settle the final invoice balance from{" "}
                        <Link
                          href="/customer/billing"
                          className="underline hover:text-[#09090b]"
                        >
                          Quotations &amp; Invoices
                        </Link>
                        .
                      </p>
                    )}
                  </div>
                )}

                {chatOpen && (
                  <div className="mt-4">
                    <BookingChatBox
                      bookingId={b.id}
                      title={`Chat · ${b.bookingNumber}`}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ReviewModal
        target={reviewTarget}
        onClose={() => setReviewTarget(null)}
        onSubmitted={(msg) => {
          setNotice(msg);
          loadBookings();
        }}
      />

      <WarrantyClaimModal
        target={warrantyTarget}
        onClose={() => setWarrantyTarget(null)}
        onSubmitted={(msg) => {
          setNotice(msg);
          setError("");
          loadBookings();
        }}
      />

      <CustomRazorpayModal
        open={Boolean(razorpayQuoteTarget)}
        targetType="booking"
        targetId={razorpayQuoteTarget?.bookingId}
        customAmount={razorpayQuoteTarget?.amount}
        onClose={() => setRazorpayQuoteTarget(null)}
        onSuccess={(info) => {
          setNotice(info.message);
          setError("");
          loadBookings();
        }}
        onError={(msg) => setError(msg)}
      />
    </div>
  );
}

export default function CustomerBookingsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading bookings...
        </div>
      }
    >
      <CustomerBookingsContent />
    </Suspense>
  );
}
