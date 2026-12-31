"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  MessageSquareReply,
  Send,
  Star,
  Wrench,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";
import { StarRating } from "@/components/reviews/StarRating";

interface BusinessReviewItem {
  id: string;
  sourceType: "booking" | "order";
  sourceNumber: string;
  customerName: string;
  technicianName: string | null;
  businessRating: number;
  technicianRating: number | null;
  tags: string[];
  comment: string;
  businessReply: string;
  repliedAt: string | null;
  createdAt: string;
}

const FILTER_OPTIONS: DropdownOption[] = [
  { value: "all", label: "All Reviews" },
  { value: "unanswered", label: "Needs Reply" },
  { value: "booking", label: "Service Bookings" },
  { value: "order", label: "Product Orders" },
];

export default function BusinessReviewsPage() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;

  const [filter, setFilter] = useState("all");
  const [summary, setSummary] = useState({
    ratingAvg: 0,
    ratingCount: 0,
    unansweredCount: 0,
    breakdown: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } as Record<number, number>,
  });
  const [reviews, setReviews] = useState<BusinessReviewItem[]>([]);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/reviews?filter=${filter}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load reviews.");
        return;
      }
      setSummary(json.data.summary);
      setReviews(json.data.reviews);
    } catch {
      setError("Network error while loading reviews.");
    } finally {
      setLoading(false);
    }
  }, [businessId, filter]);

  useEffect(() => {
    if (businessId) loadReviews();
  }, [businessId, loadReviews]);

  async function submitReply(reviewId: string) {
    const reply = (replyDrafts[reviewId] || "").trim();
    if (reply.length < 2) return;

    setBusyId(reviewId);
    setError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/reviews/${reviewId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reply }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not post reply.");
        return;
      }
      setNotice(json.data.message);
      setReplyDrafts((prev) => ({ ...prev, [reviewId]: "" }));
      await loadReviews();
    } catch {
      setError("Network error while publishing reply.");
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
            VERIFIED FEEDBACK
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Reviews &amp; Customer Ratings
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Monitor verified service and order ratings, track technician scores,
            and reply directly to customers.
          </p>
        </div>

        <div className="w-52">
          <AnimatedDropdown
            options={FILTER_OPTIONS}
            value={filter}
            onChange={setFilter}
          />
        </div>
      </div>

      {/* Rating Overview Matrix */}
      <div className="grid border-2 border-[#09090b] bg-white shadow-[5px_5px_0px_#09090b] md:grid-cols-3">
        <div className="flex flex-col justify-center border-b-2 border-[#09090b] bg-[#09090b] p-6 text-white md:border-b-0 md:border-r-2">
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#b3fc00]">
            OVERALL RATING
          </p>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-4xl font-extrabold text-[#b3fc00]">
              {summary.ratingAvg.toFixed(1)}
            </span>
            <span className="font-mono text-sm text-zinc-400">/ 5.0</span>
          </div>
          <div className="mt-3">
            <StarRating
              value={Math.round(summary.ratingAvg)}
              readOnly
              size="md"
            />
          </div>
          <p className="mt-3 text-xs text-zinc-400">
            Based on{" "}
            <strong className="font-mono text-white">
              {summary.ratingCount}
            </strong>{" "}
            verified review{summary.ratingCount === 1 ? "" : "s"} ·{" "}
            <strong className="font-mono text-[#b3fc00]">
              {summary.unansweredCount} awaiting reply
            </strong>
          </p>
        </div>

        <div className="flex flex-col justify-center space-y-2.5 p-6 md:col-span-2">
          {[5, 4, 3, 2, 1].map((star) => {
            const count = summary.breakdown[star] || 0;
            const pct =
              summary.ratingCount > 0
                ? Math.round((count / summary.ratingCount) * 100)
                : 0;
            return (
              <div
                key={star}
                className="flex items-center gap-3 font-mono text-xs"
              >
                <span className="w-10 font-extrabold text-zinc-900">
                  {star} ★
                </span>
                <div className="h-3 flex-1 border border-[#09090b] bg-[#f5f6f2]">
                  <div
                    className="h-full bg-[#b3fc00]"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-20 text-right font-bold text-zinc-700">
                  {count} ({pct}%)
                </span>
              </div>
            );
          })}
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
        <div className="flex items-center justify-center py-16 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading customer reviews...
        </div>
      ) : reviews.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
          <Star className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
          <p className="text-sm font-bold text-zinc-800">
            No reviews in this view yet.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {reviews.map((rev) => {
            const isBusy = busyId === rev.id;
            const draft = replyDrafts[rev.id] ?? "";

            return (
              <div
                key={rev.id}
                className="border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-zinc-950">
                        {rev.customerName}
                      </span>
                      <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-800">
                        {rev.sourceNumber}
                      </span>
                      <span className="border border-[#09090b] bg-[#09090b] px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[#b3fc00]">
                        {rev.sourceType}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <StarRating value={rev.businessRating} readOnly size="sm" />
                      {rev.technicianName && rev.technicianRating && (
                        <span className="inline-flex items-center gap-1 border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#121900]">
                          <Wrench className="h-3 w-3 text-[#486500]" />
                          {rev.technicianName}: {rev.technicianRating}★
                        </span>
                      )}
                    </div>
                  </div>

                  <span className="font-mono text-[11px] font-semibold text-zinc-500">
                    {new Date(rev.createdAt).toLocaleDateString("en-IN")}
                  </span>
                </div>

                {rev.tags.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {rev.tags.map((tag) => (
                      <span
                        key={tag}
                        className="border border-zinc-300 bg-[#f5f6f2] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-zinc-700"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                {rev.comment && (
                  <p className="mt-3 text-sm leading-relaxed text-zinc-800">
                    {rev.comment}
                  </p>
                )}

                {rev.businessReply ? (
                  <div className="mt-4 border-l-4 border-[#09090b] bg-[#f7ffe6] p-3.5 text-xs">
                    <p className="flex items-center gap-1.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#364c00]">
                      <MessageSquareReply className="h-3.5 w-3.5" />
                      Your Published Reply
                    </p>
                    <p className="mt-1.5 text-zinc-900">{rev.businessReply}</p>
                  </div>
                ) : (
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-zinc-200 pt-3.5">
                    <input
                      type="text"
                      value={draft}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({
                          ...prev,
                          [rev.id]: e.target.value,
                        }))
                      }
                      placeholder="Write a public thank-you or follow-up reply..."
                      className="min-w-[220px] flex-1 border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                    <button
                      type="button"
                      disabled={isBusy || draft.trim().length < 2}
                      onClick={() => submitReply(rev.id)}
                      className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-45"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      Reply
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
