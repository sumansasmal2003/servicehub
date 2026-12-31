"use client";

import { useState } from "react";
import { Star } from "lucide-react";

interface StarRatingProps {
  value: number;
  onChange?: (rating: number) => void;
  size?: "sm" | "md" | "lg";
  readOnly?: boolean;
}

const SIZE_MAP = {
  sm: "h-3.5 w-3.5",
  md: "h-5 w-5",
  lg: "h-7 w-7",
};

export function StarRating({
  value,
  onChange,
  size = "md",
  readOnly = false,
}: StarRatingProps) {
  const [hovered, setHovered] = useState(0);
  const display = hovered || value;

  return (
    <div
      className="inline-flex items-center gap-1"
      onMouseLeave={() => setHovered(0)}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= display;
        if (readOnly) {
          return (
            <Star
              key={star}
              className={`${SIZE_MAP[size]} ${
                filled
                  ? "fill-amber-400 text-amber-500"
                  : "fill-zinc-200/40 text-zinc-400"
              }`}
            />
          );
        }
        return (
          <button
            key={star}
            type="button"
            onMouseEnter={() => setHovered(star)}
            onClick={() => onChange?.(star)}
            aria-label={`Rate ${star} out of 5`}
            className="border border-transparent p-0.5 transition-transform hover:scale-110 focus:border-[#09090b] focus:bg-[#f7ffe6] focus:outline-none"
          >
            <Star
              className={`${SIZE_MAP[size]} ${
                filled
                  ? "fill-amber-400 text-amber-500"
                  : "fill-zinc-200/40 text-zinc-400"
              }`}
            />
          </button>
        );
      })}
    </div>
  );
}
