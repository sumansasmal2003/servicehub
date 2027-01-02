"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Briefcase,
  Calendar,
  CheckCircle2,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
  Play,
} from "lucide-react";
import { AnimatedDropdown } from "@/components/ui/AnimatedDropdown";
import { BookingChatBox } from "@/components/bookings/BookingChatBox";
import { BookingQuoteBuilderModal } from "@/components/billing/BookingQuoteBuilderModal";

interface TechJob {
  id: string;
  bookingNumber: string;
  serviceSnapshot: { title: string; pricingType: string; durationMins: number };
  scheduledDate: string;
  scheduledSlot: string;
  status: string;
  offerStatus: string;
  estimatedPayout: number;
  totalJobAmount: number;
  technicianNotes: string;
  customerNotes: string;
  startGate: {
    canStart: boolean;
    reason: string;
    quoteNumber: string | null;
    quoteStatus: string | null;
  };
  business: { name: string; contactPhone: string };
  customer: { name: string; phone: string };
  address: { line1: string; city: string; state: string; pincode: string };
}

const TAB_OPTIONS = [
  { value: "active", label: "Active Assigned Jobs" },
  { value: "offers", label: "Pending Offers" },
  { value: "completed", label: "Completed History" },
  { value: "all", label: "All Jobs" },
];

export default function TechnicianJobsPage() {
  const [tab, setTab] = useState("active");
  const [jobs, setJobs] = useState<TechJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openChatId, setOpenChatId] = useState<string | null>(null);
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [notesInputs, setNotesInputs] = useState<Record<string, string>>({});
  const [quoteJob, setQuoteJob] = useState<{
    id: string;
    bookingNumber: string;
    serviceTitle: string;
  } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadJobs = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/v1/technician/jobs?tab=${tab}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load jobs.");
        return;
      }
      setJobs(json.data.jobs);
    } catch {
      setError("Network error while loading jobs.");
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  async function runProgress(
    bookingId: string,
    action: "mark_en_route" | "start_job" | "complete_job"
  ) {
    setBusyId(bookingId);
    setError("");
    setNotice("");

    try {
      const res = await fetch(
        `/api/v1/technician/jobs/${bookingId}/progress`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            otp: otpInputs[bookingId] || "",
            technicianNotes: notesInputs[bookingId] || "",
          }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update job status.");
        return;
      }

      setNotice(json.data.message);
      setOtpInputs((prev) => ({ ...prev, [bookingId]: "" }));
      await loadJobs();
    } catch {
      setError("Network error while updating job.");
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
            FIELD EXECUTION
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            My Jobs &amp; Field Execution
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Navigate to sites, issue on-site inspection quotations, verify
            arrival and sign-off with customer OTPs, and communicate directly.
          </p>
        </div>

        <div className="w-60">
          <AnimatedDropdown
            options={TAB_OPTIONS}
            value={tab}
            onChange={setTab}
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
          Loading jobs...
        </div>
      ) : jobs.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
          <Briefcase className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
          <p className="text-sm font-extrabold text-zinc-950">
            No jobs in this view.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {jobs.map((job) => {
            const isBusy = busyId === job.id;
            const chatOpen = openChatId === job.id;
            const canChat = job.offerStatus === "accepted";
            const otpVal = otpInputs[job.id] || "";
            const notesVal = notesInputs[job.id] || "";
            const startAllowed = job.startGate?.canStart ?? true;
            const quoteFinalized =
              job.startGate?.quoteStatus === "approved" ||
              job.startGate?.quoteStatus === "converted";
            const canIssueOnSiteQuote =
              job.offerStatus === "accepted" &&
              job.status !== "completed" &&
              job.status !== "cancelled" &&
              !quoteFinalized;

            return (
              <div
                key={job.id}
                className="border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b] sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-xs font-extrabold text-zinc-950">
                        {job.bookingNumber}
                      </span>
                      <span
                        className={`border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                          job.status === "completed"
                            ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                            : "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
                        }`}
                      >
                        {job.status.replace(/_/g, " ")}
                      </span>
                      {job.startGate?.quoteNumber && (
                        <span
                          className={`border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                            startAllowed
                              ? "border-[#09090b] bg-[#f7ffe6] text-[#121900]"
                              : "border-amber-600 bg-amber-50 text-amber-900"
                          }`}
                        >
                          {job.startGate.quoteNumber}:{" "}
                          {(job.startGate.quoteStatus || "").replace(/_/g, " ")}
                        </span>
                      )}
                      <span className="font-mono text-[11px] font-semibold text-zinc-500">
                        via {job.business.name}
                      </span>
                    </div>
                    <h3 className="mt-2 text-lg font-extrabold text-zinc-950">
                      {job.serviceSnapshot.title}
                    </h3>
                  </div>

                  <div className="border border-[#09090b] bg-[#09090b] px-4 py-2 text-right text-white">
                    <p className="font-mono text-[9px] font-bold uppercase tracking-wider text-zinc-400">
                      Your Payout
                    </p>
                    <p className="font-mono text-lg font-extrabold text-[#b3fc00]">
                      ₹{job.estimatedPayout.toLocaleString("en-IN")}
                    </p>
                  </div>
                </div>

                {/* Customer & Location Details */}
                <div className="mt-4 grid gap-3 border border-zinc-300 bg-[#f5f6f2] p-4 text-xs sm:grid-cols-3">
                  <div>
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                      Customer
                    </p>
                    <p className="mt-1 font-extrabold text-zinc-950">
                      {job.customer.name}
                    </p>
                    {job.customer.phone && (
                      <a
                        href={`tel:${job.customer.phone}`}
                        className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[#364c00] hover:text-[#09090b]"
                      >
                        <Phone className="h-3 w-3" />
                        {job.customer.phone}
                      </a>
                    )}
                  </div>

                  <div>
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                      Scheduled Slot
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 font-bold text-zinc-950">
                      <Calendar className="h-3.5 w-3.5 text-[#486500]" />
                      {job.scheduledDate} · {job.scheduledSlot}
                    </p>
                  </div>

                  <div>
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                      Location
                    </p>
                    <p className="mt-1 flex items-start gap-1.5 text-zinc-800">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#486500]" />
                      <span>
                        {job.address.line1}, {job.address.city} (
                        <strong className="font-mono text-zinc-950">
                          {job.address.pincode}
                        </strong>
                        )
                      </span>
                    </p>
                  </div>
                </div>

                {job.customerNotes && (
                  <p className="mt-3 text-xs text-zinc-700">
                    <strong className="font-mono text-[11px] uppercase text-zinc-950">
                      Customer Instructions:
                    </strong>{" "}
                    {job.customerNotes}
                  </p>
                )}

                {/* Execution Controls (Start Gate Aware) */}
                {(job.status === "assigned" || job.status === "en_route") && (
                  <div
                    className={`mt-4 border-2 p-4 ${
                      startAllowed
                        ? "border-[#09090b] bg-[#f7ffe6]"
                        : "border-amber-600 bg-amber-50"
                    }`}
                  >
                    {!startAllowed ? (
                      <div className="space-y-3">
                        <div className="flex items-start gap-2.5 text-xs text-amber-950">
                          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                          <div>
                            <p className="font-extrabold uppercase">
                              Service Start Locked — Awaiting Quotation Approval
                            </p>
                            <p className="mt-1 leading-relaxed text-amber-900">
                              {job.startGate.reason}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          {job.status === "assigned" && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                runProgress(job.id, "mark_en_route")
                              }
                              className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-zinc-950 hover:bg-[#b3fc00]"
                            >
                              <Navigation className="h-3.5 w-3.5" />
                              Mark En Route (Site Inspection)
                            </button>
                          )}

                          {canIssueOnSiteQuote && (
                            <button
                              type="button"
                              onClick={() =>
                                setQuoteJob({
                                  id: job.id,
                                  bookingNumber: job.bookingNumber,
                                  serviceTitle: job.serviceSnapshot.title,
                                })
                              }
                              className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                            >
                              <FileSpreadsheet className="h-3.5 w-3.5" />
                              {job.startGate?.quoteNumber
                                ? "Revise On-Site Quote"
                                : "Build On-Site Quote"}
                            </button>
                          )}

                          <span className="inline-flex items-center gap-1.5 border border-zinc-400 bg-zinc-200 px-3 py-2 font-mono text-[10px] font-bold uppercase text-zinc-700">
                            <Lock className="h-3.5 w-3.5" />
                            Start OTP unlocks after customer approves quotation
                          </span>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="flex items-center gap-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#121900]">
                          <KeyRound className="h-4 w-4 text-[#486500]" />
                          Arrival &amp; Start Job Verification
                        </p>
                        <div className="mt-3 flex flex-wrap items-center gap-2.5">
                          {job.status === "assigned" && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                runProgress(job.id, "mark_en_route")
                              }
                              className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2 font-mono text-[11px] font-bold uppercase text-zinc-950 hover:bg-zinc-100"
                            >
                              <Navigation className="h-3.5 w-3.5 text-[#486500]" />
                              Mark En Route
                            </button>
                          )}

                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={4}
                            value={otpVal}
                            onChange={(e) =>
                              setOtpInputs((prev) => ({
                                ...prev,
                                [job.id]: e.target.value
                                  .replace(/\D/g, "")
                                  .slice(0, 4),
                              }))
                            }
                            placeholder="4-digit Start OTP"
                            className="w-44 border border-[#09090b] bg-white px-3 py-2 text-center font-mono text-sm font-extrabold tracking-[0.3em] text-zinc-950 placeholder:font-sans placeholder:font-normal placeholder:tracking-normal focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                          />

                          <button
                            type="button"
                            disabled={isBusy || otpVal.length !== 4}
                            onClick={() => runProgress(job.id, "start_job")}
                            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-45"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )}
                            Verify Start OTP &amp; Begin Work
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {job.status === "in_progress" && (
                  <div className="mt-4 space-y-3 border-2 border-[#09090b] bg-[#09090b] p-4 text-white">
                    <p className="flex items-center gap-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#b3fc00]">
                      <CheckCircle2 className="h-4 w-4" />
                      Complete Work &amp; Collect Completion OTP
                    </p>
                    <textarea
                      rows={2}
                      value={notesVal}
                      onChange={(e) =>
                        setNotesInputs((prev) => ({
                          ...prev,
                          [job.id]: e.target.value,
                        }))
                      }
                      placeholder="Optional work summary (e.g., cleaned indoor filter & outdoor coil, verified cooling at 16°C)..."
                      className="w-full border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#b3fc00] focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center gap-2.5">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={otpVal}
                        onChange={(e) =>
                          setOtpInputs((prev) => ({
                            ...prev,
                            [job.id]: e.target.value
                              .replace(/\D/g, "")
                              .slice(0, 4),
                          }))
                        }
                        placeholder="4-digit Complete OTP"
                        className="w-48 border border-[#b3fc00] bg-zinc-950 px-3 py-2 text-center font-mono text-sm font-extrabold tracking-[0.3em] text-[#b3fc00] placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-zinc-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={isBusy || otpVal.length !== 4}
                        onClick={() => runProgress(job.id, "complete_job")}
                        className="inline-flex items-center gap-1.5 border border-[#b3fc00] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-45"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Verify &amp; Complete Job
                      </button>
                    </div>
                  </div>
                )}

                {job.status === "completed" && job.technicianNotes && (
                  <p className="mt-3 text-xs text-zinc-700">
                    <strong className="font-mono text-[11px] uppercase text-zinc-950">
                      Completion Notes:
                    </strong>{" "}
                    {job.technicianNotes}
                  </p>
                )}

                {/* Chat & Mid-Inspection Quote Actions */}
                {canChat && (
                  <div className="mt-4 border-t border-zinc-200 pt-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setOpenChatId(chatOpen ? null : job.id)}
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2 font-mono text-[11px] font-bold uppercase text-zinc-950 hover:bg-[#f7ffe6]"
                      >
                        <MessageSquare className="h-3.5 w-3.5 text-[#486500]" />
                        {chatOpen ? "Hide Customer Chat" : "Chat with Customer"}
                      </button>

                      {canIssueOnSiteQuote && startAllowed && (
                        <button
                          type="button"
                          onClick={() =>
                            setQuoteJob({
                              id: job.id,
                              bookingNumber: job.bookingNumber,
                              serviceTitle: job.serviceSnapshot.title,
                            })
                          }
                          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#f7ffe6] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#b3fc00]"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5 text-[#486500]" />
                          {job.startGate?.quoteNumber
                            ? "Revise Inspection Quote"
                            : "Issue Spare Parts Quote"}
                        </button>
                      )}
                    </div>

                    {chatOpen && (
                      <div className="mt-3">
                        <BookingChatBox
                          bookingId={job.id}
                          title={`Customer Chat · ${job.bookingNumber}`}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {quoteJob && (
        <BookingQuoteBuilderModal
          open={Boolean(quoteJob)}
          portal="technician"
          bookingId={quoteJob.id}
          bookingNumber={quoteJob.bookingNumber}
          serviceTitle={quoteJob.serviceTitle}
          onClose={() => setQuoteJob(null)}
          onIssued={(msg) => {
            setNotice(msg);
            setError("");
            loadJobs();
          }}
        />
      )}
    </div>
  );
}
