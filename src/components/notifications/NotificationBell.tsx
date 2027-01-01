"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Ban,
  Bell,
  Briefcase,
  CheckCheck,
  FileText,
  Info,
  Loader2,
  Package,
  ReceiptText,
  ShieldCheck,
  Star,
  Trash2,
  Truck,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { PushNotificationToggle } from "@/components/notifications/PushNotificationToggle";

type CategoryKey =
  | "booking"
  | "quotation"
  | "invoice"
  | "order"
  | "delivery"
  | "review"
  | "payout"
  | "kyc"
  | "moderation"
  | "system";

interface NotificationItem {
  id: string;
  category: CategoryKey;
  title: string;
  message: string;
  href: string;
  isRead: boolean;
  createdAt: string;
}

const CATEGORY_META: Record<
  CategoryKey,
  { icon: LucideIcon; wrapClass: string }
> = {
  booking: {
    icon: Briefcase,
    wrapClass: "border-[#09090b] bg-[#b3fc00] text-[#09090b]",
  },
  quotation: {
    icon: FileText,
    wrapClass: "border-[#09090b] bg-[#f7ffe6] text-[#121900]",
  },
  invoice: {
    icon: ReceiptText,
    wrapClass: "border-[#09090b] bg-[#09090b] text-[#b3fc00]",
  },
  order: {
    icon: Package,
    wrapClass: "border-[#09090b] bg-[#f7ffe6] text-[#364c00]",
  },
  delivery: {
    icon: Truck,
    wrapClass: "border-[#09090b] bg-[#09090b] text-[#b3fc00]",
  },
  review: {
    icon: Star,
    wrapClass: "border-amber-600 bg-amber-50 text-amber-800",
  },
  payout: {
    icon: Wallet,
    wrapClass: "border-[#09090b] bg-[#b3fc00] text-[#09090b]",
  },
  kyc: {
    icon: ShieldCheck,
    wrapClass: "border-[#09090b] bg-[#09090b] text-[#b3fc00]",
  },
  moderation: {
    icon: Ban,
    wrapClass: "border-red-600 bg-red-50 text-red-700",
  },
  system: {
    icon: Info,
    wrapClass: "border-zinc-400 bg-[#f5f6f2] text-zinc-800",
  },
};

function formatRelativeTime(isoDate: string, nowMs: number): string {
  if (!nowMs) return "";
  const createdMs = new Date(isoDate).getTime();
  if (!Number.isFinite(createdMs)) return "";

  const diffSec = Math.max(0, Math.floor((nowMs - createdMs) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(createdMs).toLocaleDateString("en-IN");
}

export function NotificationBell() {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [nowMs, setNowMs] = useState(0);

  const fetchNotifications = useCallback(
    async (opts?: { silent?: boolean; overrideFilter?: "all" | "unread" }) => {
      const activeFilter = opts?.overrideFilter ?? filter;
      if (!opts?.silent) setLoading(true);

      try {
        const res = await fetch(
          `/api/v1/notifications?filter=${activeFilter}&limit=30`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const json = await res.json();
        if (json.success && json.data) {
          setUnreadCount(json.data.unreadCount ?? 0);
          setNotifications(json.data.notifications ?? []);
          setNowMs(Date.now());
        }
      } catch {
        // Silent fail on transient background poll
      } finally {
        if (!opts?.silent) setLoading(false);
      }
    },
    [filter]
  );

  // Initial load + visibility-aware polling (every 25s) + focus refresh
  useEffect(() => {
    setNowMs(Date.now());
    fetchNotifications({ silent: true });

    const pollInterval = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchNotifications({ silent: true });
      }
    }, 25000);

    const clockInterval = setInterval(() => {
      setNowMs(Date.now());
    }, 60000);

    function handleFocus() {
      fetchNotifications({ silent: true });
    }

    window.addEventListener("focus", handleFocus);
    return () => {
      clearInterval(pollInterval);
      clearInterval(clockInterval);
      window.removeEventListener("focus", handleFocus);
    };
  }, [fetchNotifications]);

  // Refetch immediately whenever popover opens
  useEffect(() => {
    if (open) {
      fetchNotifications({ silent: notifications.length > 0 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Outside click and Escape key handling
  useEffect(() => {
    if (!open) return;

    function handleMouseDown(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  async function handleMarkAllRead() {
    if (unreadCount === 0 || actionBusy) return;
    setActionBusy(true);
    try {
      const res = await fetch("/api/v1/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_all_read" }),
      });
      if (res.ok) {
        setUnreadCount(0);
        setNotifications((prev) =>
          filter === "unread" ? [] : prev.map((n) => ({ ...n, isRead: true }))
        );
      }
    } finally {
      setActionBusy(false);
    }
  }

  async function handleClearRead() {
    if (actionBusy) return;
    setActionBusy(true);
    try {
      const res = await fetch("/api/v1/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear_read" }),
      });
      if (res.ok) {
        setNotifications((prev) => prev.filter((n) => !n.isRead));
      }
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDeleteOne(id: string) {
    const target = notifications.find((n) => n.id === id);
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    if (target && !target.isRead) {
      setUnreadCount((c) => Math.max(0, c - 1));
    }

    try {
      const res = await fetch(`/api/v1/notifications/${id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (res.ok && json.success && typeof json.data?.unreadCount === "number") {
        setUnreadCount(json.data.unreadCount);
      }
    } catch {
      fetchNotifications({ silent: true });
    }
  }

  async function handleItemClick(item: NotificationItem) {
    if (!item.isRead) {
      setNotifications((prev) =>
        filter === "unread"
          ? prev.filter((n) => n.id !== item.id)
          : prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));

      fetch("/api/v1/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "mark_read",
          notificationId: item.id,
        }),
      }).catch(() => {});
    }

    if (item.href && item.href.startsWith("/") && !item.href.startsWith("//")) {
      setOpen(false);
      router.push(item.href);
    }
  }

  const hasReadItems = notifications.some((n) => n.isRead);

  return (
    <div ref={containerRef} className="relative">
      {/* Bell Trigger */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notifications${
          unreadCount > 0 ? ` (${unreadCount} unread)` : ""
        }`}
        aria-expanded={open}
        className={`relative inline-flex h-10 w-10 items-center justify-center border transition-all ${
          open
            ? "border-[#09090b] bg-[#b3fc00] text-[#09090b] shadow-[3px_3px_0px_#09090b]"
            : "border-[#09090b] bg-white text-zinc-900 hover:bg-[#f7ffe6] hover:shadow-[2px_2px_0px_#09090b]"
        }`}
      >
        <Bell className="h-[18px] w-[18px]" />
        {unreadCount > 0 && (
          <motion.span
            key={unreadCount}
            initial={{ scale: 0.7 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 520, damping: 24 }}
            className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center border border-[#09090b] bg-[#09090b] px-1 font-mono text-[10px] font-black text-[#b3fc00]"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </motion.span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <>
            {/* Mobile Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
              className="fixed inset-0 z-40 bg-zinc-950/50 sm:hidden"
            />

            {/* Popover Panel */}
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.14, ease: "easeOut" }}
              className="fixed inset-x-3 top-[68px] z-50 flex max-h-[calc(100vh-88px)] flex-col overflow-hidden border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#09090b] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2.5 sm:max-h-[560px] sm:w-[420px]"
            >
              {/* Obsidian Header */}
              <div className="shrink-0 border-b-2 border-[#b3fc00] bg-[#09090b] px-4 pb-3.5 pt-4 text-white">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="font-mono text-xs font-extrabold uppercase tracking-[0.16em] text-white">
                      Notifications
                    </h3>
                    {unreadCount > 0 && (
                      <span className="bg-[#b3fc00] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b]">
                        {unreadCount} new
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={handleMarkAllRead}
                        className="inline-flex items-center gap-1 border border-zinc-700 bg-zinc-900 px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-[#b3fc00] transition-colors hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b] disabled:opacity-50"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        Mark all
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      aria-label="Close notifications"
                      className="border border-zinc-700 bg-zinc-900 p-1 text-zinc-300 transition-colors hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Segmented Filter */}
                <div className="mt-3 grid grid-cols-2 border border-zinc-800 bg-zinc-950 p-0.5">
                  {(["all", "unread"] as const).map((tabKey) => {
                    const active = filter === tabKey;
                    return (
                      <button
                        key={tabKey}
                        type="button"
                        onClick={() => {
                          setFilter(tabKey);
                          fetchNotifications({ overrideFilter: tabKey });
                        }}
                        className={`flex items-center justify-center gap-1.5 py-1.5 font-mono text-[10px] font-extrabold uppercase tracking-wider transition-colors ${
                          active
                            ? "bg-[#b3fc00] text-[#09090b]"
                            : "text-zinc-400 hover:text-white"
                        }`}
                      >
                        <span>
                          {tabKey === "all" ? "All Updates" : "Unread Only"}
                        </span>
                        {tabKey === "unread" && unreadCount > 0 && (
                          <span
                            className={`px-1.5 py-0.2 font-mono text-[9px] font-black ${
                              active
                                ? "bg-[#09090b] text-[#b3fc00]"
                                : "bg-zinc-800 text-zinc-200"
                            }`}
                          >
                            {unreadCount > 99 ? "99+" : unreadCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Integrated Web Push Utility Strip */}
              <div className="shrink-0">
                <PushNotificationToggle compact />
              </div>

              {/* Scrollable Notification Feed */}
              <div className="min-h-0 flex-1 divide-y divide-zinc-200 overflow-y-auto">
                {loading && notifications.length === 0 ? (
                  <div className="flex items-center justify-center py-14 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
                    Loading updates...
                  </div>
                ) : notifications.length === 0 ? (
                  <div className="px-6 py-12 text-center">
                    <div className="mx-auto flex h-11 w-11 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-zinc-800 shadow-[3px_3px_0px_#09090b]">
                      <Bell className="h-5 w-5" />
                    </div>
                    <p className="mt-4 text-sm font-extrabold text-zinc-950">
                      {filter === "unread"
                        ? "You're all caught up"
                        : "No notifications yet"}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-600">
                      {filter === "unread"
                        ? "All recent alerts have been read."
                        : "Booking offers, deliveries, payments, and AMC alerts will appear here."}
                    </p>
                  </div>
                ) : (
                  notifications.map((item) => {
                    const meta =
                      CATEGORY_META[item.category] ?? CATEGORY_META.system;
                    const Icon = meta.icon;

                    return (
                      <div
                        key={item.id}
                        className={`group relative flex items-start gap-3 border-l-[3px] px-4 py-3.5 transition-colors ${
                          item.isRead
                            ? "border-l-transparent bg-white hover:bg-[#f5f6f2]"
                            : "border-l-[#b3fc00] bg-[#f7ffe6] hover:bg-[#f0fecc]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleItemClick(item)}
                          className="flex min-w-0 flex-1 items-start gap-3 text-left"
                        >
                          <div
                            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center border ${meta.wrapClass}`}
                          >
                            <Icon className="h-4 w-4" />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <p
                                className={`text-xs leading-snug ${
                                  item.isRead
                                    ? "font-bold text-zinc-800"
                                    : "font-extrabold text-zinc-950"
                                }`}
                              >
                                {item.title}
                              </p>
                              {!item.isRead && (
                                <span
                                  aria-label="Unread"
                                  className="mt-1 h-2 w-2 shrink-0 border border-[#09090b] bg-[#b3fc00]"
                                />
                              )}
                            </div>
                            <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-zinc-700">
                              {item.message}
                            </p>
                            <div className="mt-1.5 flex items-center gap-2 font-mono text-[10px] font-semibold uppercase text-zinc-500">
                              <span>{item.category}</span>
                              <span className="text-zinc-300">·</span>
                              <span>
                                {formatRelativeTime(item.createdAt, nowMs)}
                              </span>
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteOne(item.id);
                          }}
                          aria-label="Remove notification"
                          className="mt-0.5 shrink-0 border border-transparent p-1 text-zinc-400 opacity-100 transition-colors hover:border-red-600 hover:bg-red-50 hover:text-red-600 sm:opacity-0 sm:group-hover:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Persistent Footer */}
              <div className="flex shrink-0 items-center justify-between border-t border-[#09090b] bg-[#f5f6f2] px-4 py-2.5">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-600">
                  <span className="h-2 w-2 border border-[#09090b] bg-[#b3fc00]" />
                  Live updates active
                </span>

                {hasReadItems && filter === "all" && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={handleClearRead}
                    className="inline-flex items-center gap-1 border border-transparent px-1.5 py-0.5 font-mono text-[10px] font-extrabold uppercase text-zinc-700 transition-colors hover:border-red-600 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear read
                  </button>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
