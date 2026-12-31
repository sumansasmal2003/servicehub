"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Loader2,
  Mail,
  MailCheck,
  RefreshCw,
  User,
} from "lucide-react";
import { AuthSplitLayout } from "@/components/auth/AuthSplitLayout";

type VerifyPortal = "customer" | "business";

function VerifyOtpForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get("email") || "";
  const initialPortal: VerifyPortal =
    searchParams.get("portal") === "business" ? "business" : "customer";

  const [portal, setPortal] = useState<VerifyPortal>(initialPortal);
  const [email, setEmail] = useState(initialEmail);
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  async function handleVerify(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);

    try {
      const res = await fetch("/api/v1/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          portal,
          otp: otp.trim(),
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Verification failed.");
        return;
      }

      router.push(json.data.redirectTo || "/");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (!email.trim() || cooldown > 0 || resending) return;
    setError("");
    setNotice("");
    setResending(true);

    try {
      const res = await fetch("/api/v1/auth/resend-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          portal,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not resend OTP.");
        return;
      }

      setNotice("A fresh 6-digit code has been sent to your inbox.");
      setCooldown(60);
    } catch {
      setError("Network error while resending code.");
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthSplitLayout mode="register" activePortal={portal}>
      <div>
        <div className="mb-4 flex h-11 w-11 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
          <MailCheck className="h-5 w-5" />
        </div>
        <span className="inline-block border border-[#09090b] bg-[#09090b] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#b3fc00]">
          OTP VERIFICATION
        </span>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-zinc-950">
          Verify your email
        </h1>
        <p className="mt-2 text-sm text-zinc-600">
          Enter the 6-digit verification code sent to your email address to
          activate your portal access.
        </p>
      </div>

      {error && (
        <div className="mt-5 flex items-start gap-2.5 border border-red-600 bg-red-50 p-3.5 text-xs font-semibold text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="mt-5 flex items-start gap-2.5 border border-[#09090b] bg-[#f7ffe6] p-3.5 text-xs font-semibold text-[#121900]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#486500]" />
          <span>{notice}</span>
        </div>
      )}

      <form onSubmit={handleVerify} className="mt-6 space-y-5">
        {/* Account Portal Switcher */}
        <div>
          <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
            Account Portal
          </label>
          <div className="grid grid-cols-2 border border-[#09090b] bg-[#f5f6f2] p-1">
            {(
              [
                { key: "customer", label: "Customer", icon: User },
                { key: "business", label: "Business", icon: Building2 },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = portal === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setPortal(item.key);
                    setError("");
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-extrabold uppercase tracking-wider transition-colors ${
                    active
                      ? "border border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                      : "border border-transparent text-zinc-600 hover:text-zinc-950"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Email Address */}
        <div>
          <label
            htmlFor="verify-email"
            className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700"
          >
            Email Address
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              id="verify-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full border border-zinc-300 bg-white py-3 pl-10 pr-4 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>
        </div>

        {/* 6-Digit OTP */}
        <div>
          <label
            htmlFor="otp"
            className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700"
          >
            6-Digit OTP
          </label>
          <input
            id="otp"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            required
            autoFocus
            value={otp}
            onChange={(e) =>
              setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
            }
            placeholder="• • • • • •"
            className="w-full border border-[#09090b] bg-[#f7ffe6] px-4 py-3.5 text-center font-mono text-xl font-extrabold tracking-[0.45em] text-zinc-950 placeholder:tracking-widest placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />
        </div>

        <button
          type="submit"
          disabled={loading || otp.length !== 6}
          className="flex w-full items-center justify-center gap-2 border border-[#09090b] bg-[#b3fc00] px-5 py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-55 disabled:shadow-none"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Verifying...
            </>
          ) : (
            <>
              Verify &amp; Continue
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <div className="mt-5 flex items-center justify-between border border-zinc-300 bg-[#f5f6f2] px-4 py-3 text-xs text-zinc-700">
        <span>Didn&apos;t receive the code?</span>
        <button
          type="button"
          onClick={handleResend}
          disabled={resending || cooldown > 0 || !email.trim()}
          className="inline-flex items-center gap-1.5 font-extrabold text-[#364c00] hover:text-[#09090b] disabled:cursor-not-allowed disabled:text-zinc-400"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${resending ? "animate-spin" : ""}`}
          />
          {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend OTP"}
        </button>
      </div>

      <p className="mt-6 border-t border-zinc-200 pt-5 text-center text-xs font-medium text-zinc-600">
        Already verified?{" "}
        <Link
          href="/login"
          className="font-extrabold text-[#364c00] underline decoration-[#b3fc00] decoration-2 underline-offset-4 hover:text-[#09090b]"
        >
          Sign in to your portal
        </Link>
      </p>
    </AuthSplitLayout>
  );
}

export default function VerifyOtpPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f5f6f2] font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading verification...
        </div>
      }
    >
      <VerifyOtpForm />
    </Suspense>
  );
}
