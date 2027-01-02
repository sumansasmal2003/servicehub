"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  Bike,
  Building2,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  ShoppingBag,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { PortalType } from "@/lib/portal";

interface SwitchablePortalOption {
  userId: string;
  portal: PortalType;
  portalLabel: string;
  role: string;
  name: string;
  redirectTo: string;
  isCurrent: boolean;
  requiresPassword: boolean;
}

interface CredentialPortalChoice {
  userId: string;
  portal: PortalType;
  portalLabel: string;
  role: string;
  name: string;
  redirectTo: string;
}

const PORTAL_META: Record<
  PortalType,
  { icon: LucideIcon; shortLabel: string; roleTag: string }
> = {
  customer: {
    icon: ShoppingBag,
    shortLabel: "Customer",
    roleTag: "Buyer & Bookings",
  },
  business: {
    icon: Building2,
    shortLabel: "Business",
    roleTag: "Owner Workspace",
  },
  technician: {
    icon: Wrench,
    shortLabel: "Technician",
    roleTag: "Field Execution",
  },
  delivery: {
    icon: Bike,
    shortLabel: "Delivery",
    roleTag: "Fleet Rider",
  },
  admin: {
    icon: ShieldCheck,
    shortLabel: "Admin",
    roleTag: "Platform Control",
  },
};

export function PortalSwitcher() {
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [portals, setPortals] = useState<SwitchablePortalOption[]>([]);
  const [currentPortal, setCurrentPortal] = useState<PortalType | null>(null);
  const [email, setEmail] = useState("");

  // Switching / error state
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  // Mode 1: Same-email sibling portal password step-up
  const [passwordPromptFor, setPasswordPromptFor] =
    useState<SwitchablePortalOption | null>(null);
  const [verifyPasswordInput, setVerifyPasswordInput] = useState("");
  const [showVerifyPassword, setShowVerifyPassword] = useState(false);

  // Mode 2: Direct credential sign-in (any email + password without logout)
  const [showCredentialForm, setShowCredentialForm] = useState(false);
  const [credEmail, setCredEmail] = useState("");
  const [credPassword, setCredPassword] = useState("");
  const [showCredPassword, setShowCredPassword] = useState(false);
  const [credBusy, setCredBusy] = useState(false);
  const [credSelection, setCredSelection] = useState<{
    email: string;
    selectionToken: string;
    portals: CredentialPortalChoice[];
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);

  const isAnyBusy = Boolean(switchingId) || credBusy;

  useEffect(() => {
    let cancelled = false;
    async function loadPortals() {
      try {
        const res = await fetch("/api/v1/auth/switch-portal", {
          cache: "no-store",
        });
        const json = await res.json();
        if (cancelled || !res.ok || !json.success) return;
        setPortals(Array.isArray(json.data.portals) ? json.data.portals : []);
        setCurrentPortal(json.data.currentPortal ?? null);
        setEmail(json.data.email || "");
      } catch {
        // Silent fail — do not disrupt navbar if network blips
      } finally {
        if (!cancelled) setLoaded(true);
      }
    }
    loadPortals();
    return () => {
      cancelled = true;
    };
  }, []);

  function resetSubViews() {
    setPasswordPromptFor(null);
    setVerifyPasswordInput("");
    setShowVerifyPassword(false);
    setShowCredentialForm(false);
    setCredEmail("");
    setCredPassword("");
    setShowCredPassword(false);
    setCredSelection(null);
    setError("");
  }

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (isAnyBusy) return;
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        resetSubViews();
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape" && !isAnyBusy) {
        setOpen(false);
        resetSubViews();
      }
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [open, isAnyBusy]);

  if (!loaded || !currentPortal) return null;

  const activeMeta = PORTAL_META[currentPortal];
  const ActiveIcon = activeMeta?.icon ?? ArrowLeftRight;

  async function executeSameEmailSwitch(
    option: SwitchablePortalOption,
    suppliedPassword = ""
  ) {
    if (isAnyBusy || option.isCurrent) return;
    setError("");
    setSwitchingId(option.userId);

    try {
      const res = await fetch("/api/v1/auth/switch-portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "same_email",
          targetUserId: option.userId,
          password: suppliedPassword || undefined,
        }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        if (json.details?.requiresPassword || res.status === 403) {
          setPasswordPromptFor(option);
          setShowCredentialForm(false);
        }
        setError(json.message || "Could not switch portal.");
        setSwitchingId(null);
        return;
      }

      window.location.assign(json.data.redirectTo || option.redirectTo);
    } catch {
      setError("Network error while switching portal.");
      setSwitchingId(null);
    }
  }

  function handleOptionClick(option: SwitchablePortalOption) {
    if (option.isCurrent || isAnyBusy) return;
    setError("");
    setShowCredentialForm(false);
    setCredSelection(null);

    if (option.requiresPassword) {
      setPasswordPromptFor(option);
      setVerifyPasswordInput("");
      return;
    }
    executeSameEmailSwitch(option);
  }

  function handleVerifyPasswordSubmit(e: FormEvent) {
    e.preventDefault();
    if (!passwordPromptFor || !verifyPasswordInput.trim()) return;
    executeSameEmailSwitch(passwordPromptFor, verifyPasswordInput);
  }

  async function handleCredentialLoginSubmit(e: FormEvent) {
    e.preventDefault();
    if (isAnyBusy || !credEmail.trim() || !credPassword) return;

    setError("");
    setCredBusy(true);
    try {
      const res = await fetch("/api/v1/auth/switch-portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "credentials",
          email: credEmail.trim(),
          password: credPassword,
        }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setError(json.message || "Invalid email or password.");
        setCredBusy(false);
        return;
      }

      if (json.data?.requiresPortalSelection && json.data?.selectionToken) {
        setCredSelection({
          email: json.data.email || credEmail.trim().toLowerCase(),
          selectionToken: json.data.selectionToken,
          portals: json.data.portals || [],
        });
        setCredPassword("");
        setCredBusy(false);
        return;
      }

      window.location.assign(json.data.redirectTo || "/");
    } catch {
      setError("Network error while signing in.");
      setCredBusy(false);
    }
  }

  async function handleSelectCredentialPortal(choice: CredentialPortalChoice) {
    if (!credSelection || isAnyBusy) return;
    setError("");
    setSwitchingId(choice.userId);

    try {
      const res = await fetch("/api/v1/auth/select-portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          selectionToken: credSelection.selectionToken,
          userId: choice.userId,
        }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setError(
          json.message || "Selection expired. Please re-enter credentials."
        );
        setSwitchingId(null);
        return;
      }

      window.location.assign(json.data.redirectTo || choice.redirectTo);
    } catch {
      setError("Network error while opening selected portal.");
      setSwitchingId(null);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          if (open) {
            setOpen(false);
            resetSubViews();
          } else {
            setOpen(true);
            setError("");
          }
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Switch Portal or Account"
        className={`inline-flex h-9 items-center gap-2 border px-2.5 font-mono text-[11px] font-extrabold uppercase tracking-wider transition-all sm:px-3 ${
          open
            ? "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
            : "border-[#09090b] bg-white text-[#09090b] hover:bg-[#b3fc00]"
        }`}
      >
        <ActiveIcon className="h-3.5 w-3.5 shrink-0" />
        <span className="hidden md:inline">
          {activeMeta?.shortLabel ?? "Portal"}
        </span>
        <span
          className={`inline-flex items-center gap-0.5 px-1 py-0.5 text-[9px] font-black ${
            open ? "bg-[#b3fc00] text-[#09090b]" : "bg-[#09090b] text-[#b3fc00]"
          }`}
        >
          <ArrowLeftRight className="h-2.5 w-2.5" />
          {portals.length > 1 ? portals.length : ""}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            role="menu"
            className="absolute right-0 z-50 mt-2 max-h-[82vh] w-80 overflow-y-auto border-2 border-[#09090b] bg-white shadow-[6px_6px_0px_#09090b] sm:w-[340px]"
          >
            {/* Obsidian Header */}
            <div className="border-b-2 border-[#b3fc00] bg-[#09090b] px-4 py-3 text-white">
              <p className="font-mono text-[9px] font-extrabold uppercase tracking-[0.18em] text-[#b3fc00]">
                {credSelection
                  ? "SELECT DESTINATION PORTAL"
                  : showCredentialForm
                  ? "DIRECT PORTAL SIGN-IN"
                  : "SWITCH PORTAL / ACCOUNT"}
              </p>
              <p className="mt-0.5 truncate font-mono text-[11px] text-zinc-300">
                {credSelection ? credSelection.email : email}
              </p>
            </div>

            {error && (
              <div className="flex items-start gap-2 border-b border-red-200 bg-red-50 px-3.5 py-2.5 text-[11px] font-semibold text-red-700">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* VIEW A: Multi-portal picker after entering new credentials */}
            {credSelection ? (
              <div className="p-2">
                <p className="px-2 pb-2 text-[11px] text-zinc-600">
                  Credentials verified. Choose which portal to open:
                </p>
                <div className="divide-y divide-zinc-200 border border-zinc-200">
                  {credSelection.portals.map((choice) => {
                    const meta = PORTAL_META[choice.portal];
                    const Icon = meta?.icon ?? ArrowLeftRight;
                    const isBusy = switchingId === choice.userId;
                    return (
                      <button
                        key={choice.userId}
                        type="button"
                        disabled={isAnyBusy}
                        onClick={() => handleSelectCredentialPortal(choice)}
                        className="flex w-full items-center justify-between gap-3 bg-white px-3 py-2.5 text-left hover:bg-[#f7ffe6] disabled:opacity-55"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Icon className="h-3.5 w-3.5" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-extrabold text-zinc-950">
                              {choice.portalLabel}
                            </p>
                            <p className="truncate font-mono text-[10px] text-zinc-500">
                              {choice.name} ·{" "}
                              {meta?.roleTag || choice.role.replace(/_/g, " ")}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] font-extrabold uppercase text-[#364c00]">
                          Open →
                        </span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={isAnyBusy}
                  onClick={() => {
                    setCredSelection(null);
                    setError("");
                  }}
                  className="mt-2.5 inline-flex items-center gap-1 px-2 py-1 font-mono text-[10px] font-bold uppercase text-zinc-600 hover:text-zinc-950"
                >
                  <ArrowLeft className="h-3 w-3" />
                  Back
                </button>
              </div>
            ) : showCredentialForm ? (
              /* VIEW B: Direct Credential Login Form (no logout needed) */
              <form
                onSubmit={handleCredentialLoginSubmit}
                className="space-y-3 p-4 text-xs"
              >
                <p className="text-[11px] leading-relaxed text-zinc-600">
                  Sign in with any account email &amp; password to switch
                  immediately. Your current session stays active if sign-in
                  fails.
                </p>

                <div>
                  <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                    Account Email *
                  </label>
                  <input
                    type="email"
                    required
                    autoFocus
                    value={credEmail}
                    onChange={(e) => setCredEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full border border-[#09090b] bg-white px-3 py-2 text-xs text-zinc-950 focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] font-bold uppercase text-zinc-700">
                    Password *
                  </label>
                  <div className="relative">
                    <input
                      type={showCredPassword ? "text" : "password"}
                      required
                      value={credPassword}
                      onChange={(e) => setCredPassword(e.target.value)}
                      placeholder="Enter account password"
                      className="w-full border border-[#09090b] bg-white py-2 pl-3 pr-9 text-xs text-zinc-950 focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCredPassword((p) => !p)}
                      aria-label={
                        showCredPassword ? "Hide password" : "Show password"
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-950"
                    >
                      {showCredPassword ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isAnyBusy}
                    onClick={() => {
                      setShowCredentialForm(false);
                      setError("");
                    }}
                    className="inline-flex items-center gap-1 border border-zinc-300 bg-white px-3 py-2 font-mono text-[10px] font-bold uppercase text-zinc-700 hover:border-[#09090b]"
                  >
                    <ArrowLeft className="h-3 w-3" />
                    Back
                  </button>

                  <button
                    type="submit"
                    disabled={isAnyBusy || !credEmail.trim() || !credPassword}
                    className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-50"
                  >
                    {credBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <KeyRound className="h-3.5 w-3.5" />
                    )}
                    Sign In &amp; Switch
                  </button>
                </div>
              </form>
            ) : (
              /* VIEW C: Same-Email Portal List + Direct Credential Login Trigger */
              <>
                <div className="divide-y divide-zinc-200 p-1.5">
                  {portals.map((opt) => {
                    const meta = PORTAL_META[opt.portal];
                    const Icon = meta?.icon ?? ArrowLeftRight;
                    const isBusy = switchingId === opt.userId;

                    return (
                      <button
                        key={opt.userId}
                        type="button"
                        role="menuitem"
                        disabled={isAnyBusy || opt.isCurrent}
                        onClick={() => handleOptionClick(opt)}
                        className={`flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors ${
                          opt.isCurrent
                            ? "cursor-default bg-[#f7ffe6]"
                            : "hover:bg-[#f5f6f2] disabled:opacity-55"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center border ${
                              opt.isCurrent
                                ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                                : "border-zinc-300 bg-white text-zinc-800"
                            }`}
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Icon className="h-3.5 w-3.5" />
                            )}
                          </span>

                          <div className="min-w-0">
                            <p className="truncate text-xs font-extrabold text-zinc-950">
                              {opt.portalLabel}
                            </p>
                            <p className="truncate font-mono text-[10px] text-zinc-500">
                              {meta?.roleTag || opt.role.replace(/_/g, " ")}
                            </p>
                          </div>
                        </div>

                        {opt.isCurrent ? (
                          <span className="inline-flex shrink-0 items-center gap-1 border border-[#09090b] bg-[#09090b] px-1.5 py-0.5 font-mono text-[9px] font-extrabold uppercase text-[#b3fc00]">
                            <Check className="h-2.5 w-2.5" />
                            Active
                          </span>
                        ) : opt.requiresPassword ? (
                          <span className="inline-flex shrink-0 items-center gap-1 border border-zinc-300 bg-[#f5f6f2] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-zinc-700">
                            <Lock className="h-2.5 w-2.5" />
                            Verify
                          </span>
                        ) : (
                          <span className="shrink-0 font-mono text-[10px] font-extrabold uppercase text-[#364c00]">
                            Switch →
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Inline Password Step-Up for Unlinked Same-Email Portal */}
                {passwordPromptFor && (
                  <form
                    onSubmit={handleVerifyPasswordSubmit}
                    className="space-y-2.5 border-t-2 border-[#09090b] bg-[#f5f6f2] p-3.5"
                  >
                    <p className="font-mono text-[10px] font-extrabold uppercase text-zinc-800">
                      Password for {passwordPromptFor.portalLabel}
                    </p>
                    <div className="relative">
                      <input
                        type={showVerifyPassword ? "text" : "password"}
                        required
                        autoFocus
                        value={verifyPasswordInput}
                        onChange={(e) => setVerifyPasswordInput(e.target.value)}
                        placeholder="Enter portal password"
                        className="w-full border border-[#09090b] bg-white py-2 pl-3 pr-9 text-xs text-zinc-950 focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowVerifyPassword((p) => !p)}
                        aria-label={
                          showVerifyPassword ? "Hide password" : "Show password"
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-950"
                      >
                        {showVerifyPassword ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={isAnyBusy}
                        onClick={() => {
                          setPasswordPromptFor(null);
                          setVerifyPasswordInput("");
                          setError("");
                        }}
                        className="border border-[#09090b] bg-white px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase text-zinc-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isAnyBusy || !verifyPasswordInput}
                        className="inline-flex items-center gap-1 border border-[#09090b] bg-[#b3fc00] px-3 py-1.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-50"
                      >
                        {switchingId && (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        )}
                        Verify &amp; Switch
                      </button>
                    </div>
                  </form>
                )}

                {/* Direct Credential Login Footer Button */}
                <div className="border-t border-zinc-200 bg-[#f5f6f2] p-2.5">
                  <button
                    type="button"
                    disabled={isAnyBusy}
                    onClick={() => {
                      setPasswordPromptFor(null);
                      setVerifyPasswordInput("");
                      setError("");
                      setCredEmail("");
                      setCredPassword("");
                      setShowCredentialForm(true);
                    }}
                    className="flex w-full items-center justify-center gap-1.5 border border-[#09090b] bg-white px-3 py-2 font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-950 transition-colors hover:bg-[#09090b] hover:text-[#b3fc00] disabled:opacity-50"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Sign in with other credentials
                  </button>
                </div>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
