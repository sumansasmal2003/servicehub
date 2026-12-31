"use client";

import { useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Loader2, Star, X } from "lucide-react";
import { StarRating } from "./StarRating";

export interface ReviewTarget {
  sourceType: "booking" | "order";
  sourceId: string;
  sourceNumber: string;
  title: string;
  businessName: string;
  technicianName?: string | null;
}

interface ReviewModalProps {
  target: ReviewTarget | null;
  onClose: () => void;
  onSubmitted: (message: string) => void;
}

const SERVICE_TAGS = [
  "Punctual",
  "Clean Work",
  "Fair Pricing",
  "Polite Staff",
  "Quick Resolution",
];

const ORDER_TAGS = [
  "Genuine Product",
  "Fast Delivery",
  "Safe Packaging",
  "Great Value",
  "Helpful Seller",
];

export function ReviewModal({
  target,
  onClose,
  onSubmitted,
}: ReviewModalProps) {
  const [businessRating, setBusinessRating] = useState(5);
  const [technicianRating, setTechnicianRating] = useState(5);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function toggleTag(tag: string) {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!target) return;

    setSaving(true);
    setError("");

    try {
      const res = await fetch("/api/v1/customer/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceType: target.sourceType,
          sourceId: target.sourceId,
          businessRating,
          technicianRating:
            target.sourceType === "booking" && target.technicianName
              ? technicianRating
              : null,
          tags: selectedTags,
          comment,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not submit review.");
        return;
      }

      setSelectedTags([]);
      setComment("");
      setBusinessRating(5);
      setTechnicianRating(5);
      onSubmitted(json.data.message);
      onClose();
    } catch {
      setError("Network error while submitting review.");
    } finally {
      setSaving(false);
    }
  }

  const tagOptions =
    target?.sourceType === "booking" ? SERVICE_TAGS : ORDER_TAGS;

  return (
    <AnimatePresence>
      {target && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-zinc-950/75"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 10 }}
            transition={{ duration: 0.16 }}
            className="relative z-10 w-full max-w-lg overflow-hidden border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#b3fc00]"
          >
            {/* Obsidian Header */}
            <div className="flex items-start justify-between gap-3 border-b-2 border-[#b3fc00] bg-[#09090b] px-6 py-4 text-white">
              <div>
                <span className="inline-block bg-[#b3fc00] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#09090b]">
                  {target.sourceNumber}
                </span>
                <h2 className="mt-2 text-lg font-extrabold text-white">
                  Rate Your Experience
                </h2>
                <p className="mt-0.5 text-xs text-zinc-400">{target.title}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close review modal"
                className="border border-zinc-700 bg-zinc-900 p-1.5 text-zinc-300 hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5 p-6">
              {error && (
                <div className="flex items-start gap-2 border border-red-600 bg-red-50 p-3 text-xs font-semibold text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Business Rating */}
              <div className="border border-[#09090b] bg-[#f5f6f2] p-4">
                <p className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-700">
                  {target.sourceType === "booking"
                    ? `Rate Service Provider (${target.businessName})`
                    : `Rate Seller (${target.businessName})`}
                </p>
                <div className="mt-2.5 flex items-center justify-between">
                  <StarRating
                    value={businessRating}
                    onChange={setBusinessRating}
                    size="lg"
                  />
                  <span className="border border-[#09090b] bg-white px-2.5 py-1 font-mono text-xs font-extrabold text-zinc-950">
                    {businessRating}.0 / 5
                  </span>
                </div>
              </div>

              {/* Dual Rating: Technician Rating (for service bookings) */}
              {target.sourceType === "booking" && target.technicianName && (
                <div className="border border-[#09090b] bg-[#f7ffe6] p-4">
                  <p className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#121900]">
                    Rate Technician ({target.technicianName})
                  </p>
                  <div className="mt-2.5 flex items-center justify-between">
                    <StarRating
                      value={technicianRating}
                      onChange={setTechnicianRating}
                      size="lg"
                    />
                    <span className="border border-[#09090b] bg-[#b3fc00] px-2.5 py-1 font-mono text-xs font-extrabold text-[#09090b]">
                      {technicianRating}.0 / 5
                    </span>
                  </div>
                </div>
              )}

              {/* Quick Highlight Tags */}
              <div>
                <p className="mb-2 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  What stood out? (Optional)
                </p>
                <div className="flex flex-wrap gap-2">
                  {tagOptions.map((tag) => {
                    const active = selectedTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        className={`border px-3 py-1 font-mono text-[10px] font-bold uppercase transition-colors ${
                          active
                            ? "border-[#09090b] bg-[#b3fc00] font-extrabold text-[#09090b]"
                            : "border-zinc-300 bg-white text-zinc-700 hover:border-[#09090b] hover:bg-[#f7ffe6]"
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Comment */}
              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                  Written Feedback (Optional)
                </label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Share details that help other customers and the service team..."
                  className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>

              <div className="flex justify-end gap-2.5 border-t border-zinc-200 pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="border border-[#09090b] bg-white px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-zinc-900 hover:bg-[#f5f6f2]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-5 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-55 disabled:shadow-none"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Star className="h-3.5 w-3.5" />
                  )}
                  Publish Review
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
