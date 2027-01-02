"use client";

import { useEffect, useRef, type ReactNode } from "react";

const impressionQueue = new Set<string>();
const sentInPageView = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let listenersBound = false;

function flushImpressions(useBeacon = false) {
  if (impressionQueue.size === 0) return;

  const events = Array.from(impressionQueue).map((campaignId) => ({
    campaignId,
    eventType: "impression" as const,
  }));
  impressionQueue.clear();

  const body = JSON.stringify({ events });
  const endpoint = "/api/v1/marketplace/sponsored/events";

  if (
    useBeacon &&
    typeof navigator !== "undefined" &&
    typeof navigator.sendBeacon === "function"
  ) {
    const blob = new Blob([body], { type: "application/json" });
    navigator.sendBeacon(endpoint, blob);
    return;
  }

  fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => {});
}

function scheduleFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushImpressions(false);
  }, 2000);
}

function bindUnloadFlushOnce() {
  if (listenersBound || typeof window === "undefined") return;
  listenersBound = true;
  window.addEventListener("pagehide", () => flushImpressions(true));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushImpressions(true);
    }
  });
}

export function trackSponsoredClick(campaignId?: string | null) {
  if (!campaignId || typeof window === "undefined") return;
  fetch("/api/v1/marketplace/sponsored/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ campaignId, eventType: "click" }),
    keepalive: true,
  }).catch(() => {});
}

interface SponsoredTrackerCardProps {
  campaignId?: string | null;
  className?: string;
  children: ReactNode;
}

export function SponsoredTrackerCard({
  campaignId,
  className = "",
  children,
}: SponsoredTrackerCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!campaignId || sentInPageView.has(campaignId)) return;
    const node = cardRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;

    bindUnloadFlushOnce();

    let dwellTimer: ReturnType<typeof setTimeout> | null = null;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;

        if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
          if (!dwellTimer && !sentInPageView.has(campaignId)) {
            dwellTimer = setTimeout(() => {
              sentInPageView.add(campaignId);
              impressionQueue.add(campaignId);
              scheduleFlush();
              observer.disconnect();
            }, 1000);
          }
        } else if (dwellTimer) {
          clearTimeout(dwellTimer);
          dwellTimer = null;
        }
      },
      { threshold: [0.5] }
    );

    observer.observe(node);

    return () => {
      if (dwellTimer) clearTimeout(dwellTimer);
      observer.disconnect();
    };
  }, [campaignId]);

  return (
    <div ref={cardRef} className={className}>
      {children}
    </div>
  );
}
