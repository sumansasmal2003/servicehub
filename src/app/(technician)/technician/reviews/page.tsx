"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Award,
  Building2,
  Loader2,
  MessageSquareQuote,
  Sparkles,
  Star,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";
import { StarRating } from "@/components/reviews/StarRating";

interface TechReviewItem {
  id: string;
  sourceNumber: string;
  customerName: string;
  businessName: string;
  technicianRating: number;
  businessRating: number;
  tags: string[];
  comment: string;
  createdAt: string;
}

interface TechReviewsSummary {
  avgRating: number;
  totalCount: number;
  fiveStarCount: number;
  breakdown: Record<number, number>;
  topTags: Array<{ tag: string; count: number }>;
}

const RATING_FILTER_OPTIONS: DropdownOption[] = [
  { value: "all", label: "All Star Ratings" },
  { value: "5", label: "5 Stars Only" },
  { value: "4", label: "4 Stars Only" },
  { value: "3", label: "3 Stars Only" },
  { value: "2", label: "2 Stars Only" },
  { value: "1", label: "1 Star Only" },
];

export default function TechnicianReviewsPage() {
  const [ratingFilter, setRatingFilter] = useState("all");
  const [summary, setSummary] = useState<TechReviewsSummary>({
    avgRating: 0,
    totalCount: 0,
    fiveStarCount: 0,
    breakdown: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
    topTags: [],
  });
  const [reviews, setReviews] = useState<TechReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `/api/v1/technician/reviews?rating=${ratingFilter}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load your ratings and reviews.");
        return;
      }

      const rawSummary = json.data?.summary ?? {};
      const list: TechReviewItem[] = Array.isArray(json.data?.reviews)
        ? json.data.reviews
        : [];

      const computedBreakdown: Record<number, number> = {
        5: 0,
        4: 0,
        3: 0,
        2: 0,
        1: 0,
      };
      let computedFiveStar = 0;

      for (const item of list) {
        const star = Math.min(
          5,
          Math.max(1, Math.round(item.technicianRating || 0))
        );
        if (item.technicianRating) {
          computedBreakdown[star] = (computedBreakdown[star] || 0) + 1;
          if (star === 5) computedFiveStar++;
        }
      }

      setSummary({
        avgRating: Number(rawSummary.avgRating ?? 0),
        totalCount: Number(rawSummary.totalCount ?? list.length),
        fiveStarCount:
          typeof rawSummary.fiveStarCount === "number"
            ? rawSummary.fiveStarCount
            : computedFiveStar,
        breakdown: rawSummary.breakdown ?? computedBreakdown,
        topTags: Array.isArray(rawSummary.topTags) ? rawSummary.topTags : [],
      });
      setReviews(list);
    } catch {
      setError("Network error while loading your ratings.");
    } finally {
      setLoading(false);
    }
  }, [ratingFilter]);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  const fiveStarPct =
    summary.totalCount > 0
      ? Math.round((summary.fiveStarCount / summary.totalCount) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            PERFORMANCE SCORE
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            My Ratings &amp; Customer Feedback
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Track verified customer ratings from completed jobs across all
            affiliated businesses.
          </p>
        </div>

        <div className="w-56">
          <AnimatedDropdown
            options={RATING_FILTER_OPTIONS}
            value={ratingFilter}
            onChange={setRatingFilter}
          />
        </div>
      </div>

      {/* Architectural Overview Matrix */}
      <div className="grid border-2 border-[#09090b] bg-white shadow-[5px_5px_0px_#09090b] lg:grid-cols-12">
        {/* Left: Obsidian Score Panel */}
        <div className="flex flex-col justify-center border-b-2 border-[#09090b] bg-[#09090b] p-6 text-white lg:col-span-4 lg:border-b-0 lg:border-r-2">
          <span className="inline-flex w-fit items-center gap-1.5 bg-[#b3fc00] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#09090b]">
            <Award className="h-3.5 w-3.5" />
            Technician Score
          </span>

          <div className="mt-4 flex items-baseline gap-2">
            <span className="font-mono text-5xl font-extrabold tracking-tight text-[#b3fc00]">
              {summary.avgRating.toFixed(1)}
            </span>
            <span className="font-mono text-sm font-semibold text-zinc-400">
              / 5.0
            </span>
          </div>

          <div className="mt-3">
            <StarRating
              value={Math.round(summary.avgRating)}
              readOnly
              size="md"
            />
          </div>

          <p className="mt-3 text-xs text-zinc-400">
            Based on{" "}
            <strong className="font-mono text-white">
              {summary.totalCount}
            </strong>{" "}
            verified job review{summary.totalCount === 1 ? "" : "s"}
            {summary.totalCount > 0 && (
              <>
                {" "}
                ·{" "}
                <strong className="font-mono text-[#b3fc00]">
                  {fiveStarPct}% five-star
                </strong>
              </>
            )}
          </p>
        </div>

        {/* Center: Distribution Bars */}
        <div className="flex flex-col justify-center space-y-2 p-6 lg:col-span-5">
          {[5, 4, 3, 2, 1].map((star) => {
            const count = summary.breakdown[star] || 0;
            const pct =
              summary.totalCount > 0
                ? Math.round((count / summary.totalCount) * 100)
                : 0;
            const isFiltered = ratingFilter === String(star);

            return (
              <button
                key={star}
                type="button"
                onClick={() =>
                  setRatingFilter(isFiltered ? "all" : String(star))
                }
                className={`flex w-full items-center gap-3 border px-2.5 py-1.5 font-mono text-xs transition-colors ${
                  isFiltered
                    ? "border-[#09090b] bg-[#f7ffe6]"
                    : "border-transparent hover:border-zinc-300 hover:bg-[#f5f6f2]"
                }`}
              >
                <span className="w-10 text-left font-extrabold text-zinc-900">
                  {star} ★
                </span>
                <div className="h-3 flex-1 border border-[#09090b] bg-[#f5f6f2]">
                  <div
                    className="h-full bg-[#b3fc00] transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-20 text-right font-bold text-zinc-700">
                  {count} ({pct}%)
                </span>
              </button>
            );
          })}
        </div>

        {/* Right: Top Highlight Tags */}
        <div className="flex flex-col justify-center border-t border-zinc-200 bg-[#f5f6f2] p-6 lg:col-span-3 lg:border-l lg:border-t-0">
          <p className="flex items-center gap-1.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-700">
            <Sparkles className="h-3.5 w-3.5 text-[#486500]" />
            Top Strengths
          </p>
          {summary.topTags.length === 0 ? (
            <p className="mt-2.5 text-xs leading-relaxed text-zinc-500">
              Customer praise tags like &ldquo;Punctual&rdquo; and &ldquo;Clean
              Work&rdquo; will appear here as reviews come in.
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {summary.topTags.map((t) => (
                <span
                  key={t.tag}
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-zinc-950"
                >
                  {t.tag}
                  <span className="bg-[#b3fc00] px-1.5 py-0.5 text-[10px] font-black text-[#09090b]">
                    {t.count}
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 border border-red-600 bg-red-50 p-3.5 text-xs font-semibold text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Review Cards List */}
      {loading ? (
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading customer feedback...
        </div>
      ) : reviews.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-14 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
            <Star className="h-6 w-6" />
          </div>
          <p className="mt-4 text-sm font-extrabold text-zinc-950">
            {ratingFilter === "all"
              ? "No customer reviews yet"
              : `No ${ratingFilter}-star reviews found`}
          </p>
          <p className="mt-1 text-xs text-zinc-600">
            {ratingFilter === "all"
              ? "Once customers complete and rate your service visits, their feedback will show up here."
              : "Switch back to All Star Ratings to view all feedback."}
          </p>
          {ratingFilter !== "all" && (
            <button
              type="button"
              onClick={() => setRatingFilter("all")}
              className="mt-4 border border-[#09090b] bg-white px-4 py-2 font-mono text-xs font-bold uppercase text-zinc-900 hover:bg-[#f7ffe6]"
            >
              Show All Ratings
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {reviews.map((rev) => (
            <div
              key={rev.id}
              className="border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b] sm:p-6"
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
                    <span className="inline-flex items-center gap-1 border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-bold text-[#121900]">
                      <Building2 className="h-3 w-3 text-[#486500]" />
                      {rev.businessName}
                    </span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-3">
                    <div className="inline-flex items-center gap-2">
                      <StarRating
                        value={rev.technicianRating}
                        readOnly
                        size="sm"
                      />
                      <span className="font-mono text-xs font-extrabold text-zinc-950">
                        {rev.technicianRating}.0 / 5
                      </span>
                    </div>

                    <span className="font-mono text-[11px] font-semibold text-zinc-500">
                      Business rated {rev.businessRating}★
                    </span>
                  </div>
                </div>

                <span className="font-mono text-[11px] font-semibold text-zinc-500">
                  {new Date(rev.createdAt).toLocaleDateString("en-IN")}
                </span>
              </div>

              {rev.tags.length > 0 && (
                <div className="mt-3.5 flex flex-wrap gap-1.5">
                  {rev.tags.map((tag) => (
                    <span
                      key={`${rev.id}-${tag}`}
                      className="border border-zinc-300 bg-[#f5f6f2] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-zinc-800"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              {rev.comment ? (
                <div className="mt-4 flex items-start gap-2.5 border-l-4 border-[#09090b] bg-[#f5f6f2] p-3.5">
                  <MessageSquareQuote className="mt-0.5 h-4 w-4 shrink-0 text-[#486500]" />
                  <p className="text-sm leading-relaxed text-zinc-800">
                    {rev.comment}
                  </p>
                </div>
              ) : (
                <p className="mt-3 text-xs italic text-zinc-500">
                  Customer left a star rating without a written comment.
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
