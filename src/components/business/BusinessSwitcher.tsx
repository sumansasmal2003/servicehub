"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Building2, Check, ChevronsUpDown, Plus } from "lucide-react";

export interface SwitcherBusinessItem {
  id: string;
  name: string;
  sectorName: string;
  kycStatus: "pending" | "approved" | "rejected";
  isActive?: boolean;
  suspensionReason?: string;
  suspendedAt?: string | null;
}

interface BusinessSwitcherProps {
  businesses: SwitcherBusinessItem[];
  activeBusinessId: string | null;
}

export function BusinessSwitcher({
  businesses,
  activeBusinessId,
}: BusinessSwitcherProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const active = businesses.find((b) => b.id === activeBusinessId) ?? null;

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className={`flex w-full items-center justify-between gap-2 border px-3 py-2.5 text-left transition-colors ${
          open
            ? "border-[#b3fc00] bg-zinc-900"
            : "border-zinc-800 bg-zinc-950 hover:border-[#b3fc00]"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center bg-[#b3fc00] text-[#09090b]">
            <Building2 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-extrabold text-white">
              {active ? active.name : "All Businesses"}
            </p>
            <p className="truncate font-mono text-[10px] uppercase tracking-wider text-zinc-400">
              {active
                ? active.sectorName
                : `${businesses.length} venture${
                    businesses.length === 1 ? "" : "s"
                  }`}
            </p>
          </div>
        </div>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-[#b3fc00]" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className="absolute left-0 right-0 z-50 mt-1.5 border border-[#b3fc00] bg-[#09090b] p-1.5 shadow-[4px_4px_0px_#b3fc00]"
          >
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                router.push("/business");
              }}
              className={`flex w-full items-center justify-between px-2.5 py-2 text-left text-xs font-bold transition-colors ${
                !activeBusinessId
                  ? "bg-[#b3fc00] font-extrabold text-[#09090b]"
                  : "text-zinc-300 hover:bg-zinc-900 hover:text-white"
              }`}
            >
              <span>All Businesses Overview</span>
              {!activeBusinessId && (
                <Check className="h-3.5 w-3.5 stroke-[3] text-[#09090b]" />
              )}
            </button>

            {businesses.length > 0 && (
              <div className="my-1.5 border-t border-zinc-800 pt-1.5">
                <p className="px-2.5 pb-1 font-mono text-[9px] font-bold uppercase tracking-[0.18em] text-zinc-500">
                  Switch Workspace
                </p>
                <div className="max-h-52 space-y-1 overflow-y-auto">
                  {businesses.map((biz) => {
                    const isSelected = biz.id === activeBusinessId;
                    return (
                      <button
                        key={biz.id}
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          router.push(`/business/${biz.id}`);
                        }}
                        className={`flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left transition-colors ${
                          isSelected
                            ? "bg-[#b3fc00] text-[#09090b]"
                            : "text-zinc-300 hover:bg-zinc-900 hover:text-white"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-extrabold">
                            {biz.name}
                          </p>
                          <p
                            className={`truncate font-mono text-[10px] uppercase ${
                              isSelected ? "text-[#121900]/80" : "text-zinc-400"
                            }`}
                          >
                            {biz.sectorName} ·{" "}
                            <span
                              className={
                                isSelected
                                  ? "font-extrabold text-[#09090b]"
                                  : biz.kycStatus === "approved"
                                  ? "text-[#b3fc00]"
                                  : biz.kycStatus === "rejected"
                                  ? "text-red-400"
                                  : "text-amber-400"
                              }
                            >
                              {biz.kycStatus}
                            </span>
                          </p>
                          {biz.isActive === false && (
                            <span className="mt-1 inline-block bg-red-600 px-1.5 py-0.5 font-mono text-[9px] font-extrabold uppercase text-white">
                              Suspended
                            </span>
                          )}
                        </div>
                        {isSelected && (
                          <Check className="h-3.5 w-3.5 shrink-0 stroke-[3] text-[#09090b]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-1.5 border-t border-zinc-800 pt-1.5">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  router.push("/business/new");
                }}
                className="flex w-full items-center gap-2 border border-zinc-800 bg-zinc-950 px-2.5 py-2 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#b3fc00] transition-colors hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b]"
              >
                <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                Register New Business
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
