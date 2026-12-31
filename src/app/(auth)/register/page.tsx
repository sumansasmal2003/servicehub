"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  Bike,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  User,
  Wrench,
} from "lucide-react";
import { AuthSplitLayout } from "@/components/auth/AuthSplitLayout";

type RegisterRole = "customer" | "business_owner";

function getPasswordStrength(pw: string): {
  score: number;
  label: string;
  barClass: string;
} {
  if (!pw) return { score: 0, label: "", barClass: "bg-zinc-200" };
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;

  if (score <= 1) return { score: 1, label: "Weak", barClass: "bg-red-600" };
  if (score === 2) return { score: 2, label: "Fair", barClass: "bg-amber-500" };
  if (score === 3) return { score: 3, label: "Good", barClass: "bg-[#8fca00]" };
  return { score: 4, label: "Strong", barClass: "bg-[#09090b]" };
}

function RegisterFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const roleParam = searchParams.get("role");
  const portalParam = searchParams.get("portal");

  const [role, setRole] = useState<RegisterRole>(() =>
    roleParam === "business_owner" || portalParam === "business"
      ? "business_owner"
      : "customer"
  );

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [verifyStep, setVerifyStep] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (roleParam === "business_owner" || portalParam === "business") {
      setRole("business_owner");
    } else if (roleParam === "customer" || portalParam === "customer") {
      setRole("customer");
    }
  }, [roleParam, portalParam]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const activePortal = role === "business_owner" ? "business" : "customer";
  const strength = getPasswordStrength(password);

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");

    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const res = await fetch("/api/v1/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: normalizedEmail,
          phone: phone.trim(),
          password,
          role,
          portal: activePortal,
        }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        const firstFieldErr = json.errors
          ? Object.values(json.errors as Record<string, string[]>).flat()[0]
          : null;
        setError(firstFieldErr || json.message || "Could not create account.");
        return;
      }

      const payload = json?.data ?? {};
      const userObj = payload.user ?? json?.user;
      const messageText = String(
        payload.message || json?.message || ""
      ).toLowerCase();
      const statusText = String(
        payload.status || userObj?.status || json?.status || ""
      ).toLowerCase();
      const nextStep = String(
        payload.nextStep || json?.nextStep || ""
      ).toLowerCase();
      const redirectTo =
        typeof payload.redirectTo === "string"
          ? payload.redirectTo
          : typeof json?.redirectTo === "string"
          ? json.redirectTo
          : "";

      if (redirectTo && redirectTo.toLowerCase().includes("verify")) {
        router.push(redirectTo);
        return;
      }

      const alreadyVerified = userObj?.isEmailVerified === true;
      const needsOtp =
        !alreadyVerified &&
        Boolean(
          payload.requiresVerification ||
            payload.otpSent ||
            payload.requiresOtp ||
            payload.verificationRequired ||
            payload.needsVerification ||
            payload.requiresEmailVerification ||
            json?.requiresVerification ||
            json?.otpSent ||
            json?.requiresOtp ||
            json?.verificationRequired ||
            userObj?.isEmailVerified === false ||
            statusText === "pending" ||
            nextStep.includes("verify") ||
            nextStep.includes("otp") ||
            messageText.includes("otp") ||
            messageText.includes("verif")
        );

      if (needsOtp) {
        setVerifyStep(true);
        setOtpCode("");
        setResendCooldown(30);
        setNotice(
          payload.message ||
            json?.message ||
            `Verification code sent to ${normalizedEmail}. Enter it below to activate your account.`
        );
        return;
      }

      const fallbackTarget =
        role === "business_owner" ? "/business/new" : "/customer";
      router.push(redirectTo || fallbackTarget);
      router.refresh();
    } catch {
      setError("Network error while creating your account.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResendOtp() {
    if (resendCooldown > 0 || resending) return;

    setError("");
    setNotice("");
    setResending(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const res = await fetch("/api/v1/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          portal: activePortal,
          email: normalizedEmail,
          purpose: "verify_email",
        }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        if (typeof json.data?.retryAfterSeconds === "number") {
          setResendCooldown(json.data.retryAfterSeconds);
        }
        setError(json.message || "Could not resend verification code.");
        return;
      }

      setResendCooldown(30);
      setOtpCode("");
      setNotice(
        json.data?.message ||
          `A fresh 6-digit verification code has been sent to ${normalizedEmail}.`
      );
    } catch {
      setError("Network error while resending verification code.");
    } finally {
      setResending(false);
    }
  }

  async function handleVerifySignupOtp(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);

    try {
      const normalizedEmail = email.trim().toLowerCase();
      const res = await fetch("/api/v1/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          portal: activePortal,
          email: normalizedEmail,
          otp: otpCode.trim(),
          purpose: "verify_email",
        }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setError(json.message || "Invalid or expired verification code.");
        return;
      }

      const fallbackTarget =
        role === "business_owner" ? "/business/new" : "/customer";
      const target =
        typeof json.data?.redirectTo === "string" &&
        json.data.redirectTo.startsWith("/") &&
        !json.data.redirectTo.startsWith("//")
          ? json.data.redirectTo
          : fallbackTarget;

      window.location.assign(target);
      return;
    } catch {
      setError("Network error while verifying your email.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthSplitLayout mode="register" activePortal={activePortal}>
      <div>
        <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
          {verifyStep ? "EMAIL VERIFICATION" : "NEW ACCOUNT"}
        </span>
        <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-zinc-950">
          {verifyStep ? "Verify your email" : "Create your account"}
        </h1>
        <p className="mt-2 text-sm text-zinc-600">
          {verifyStep
            ? `Enter the 6-digit verification code sent to ${email.trim().toLowerCase()}.`
            : "Choose how you want to use ServiceHub—you can hold separate Customer and Business accounts with the same email."}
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

      <AnimatePresence mode="wait">
        {verifyStep ? (
          <motion.form
            key="verify-otp-step"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.16 }}
            onSubmit={handleVerifySignupOtp}
            className="mt-6 space-y-5"
          >
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                  6-Digit Verification Code
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setVerifyStep(false);
                    setOtpCode("");
                    setResendCooldown(0);
                    setError("");
                    setNotice("");
                  }}
                  className="text-xs font-bold text-[#364c00] underline decoration-[#b3fc00] decoration-2 underline-offset-4 hover:text-[#09090b]"
                >
                  Change email
                </button>
              </div>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                autoFocus
                value={otpCode}
                onChange={(e) =>
                  setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="• • • • • •"
                className="w-full border border-[#09090b] bg-[#f7ffe6] px-4 py-3.5 text-center font-mono text-lg font-extrabold tracking-[0.45em] text-zinc-950 placeholder:tracking-widest focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
            </div>

            <button
              type="submit"
              disabled={loading || otpCode.length < 6}
              className="flex w-full items-center justify-center gap-2 border border-[#09090b] bg-[#b3fc00] px-5 py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-55 disabled:shadow-none"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  Verify &amp; Continue
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>

            <div className="flex items-center justify-between border border-zinc-300 bg-[#f5f6f2] px-4 py-3 text-xs text-zinc-700">
              <span>Didn&apos;t receive the email?</span>
              <button
                type="button"
                disabled={resendCooldown > 0 || resending}
                onClick={handleResendOtp}
                className="inline-flex items-center gap-1.5 font-extrabold text-[#364c00] hover:text-[#09090b] disabled:cursor-not-allowed disabled:text-zinc-400"
              >
                {resending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                {resendCooldown > 0
                  ? `Resend in ${resendCooldown}s`
                  : "Resend code"}
              </button>
            </div>
          </motion.form>
        ) : (
          <motion.form
            key="register-fields"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.16 }}
            onSubmit={handleRegister}
            className="mt-6 space-y-4"
          >
            {/* Role Selection Rectangles */}
            <div className="grid grid-cols-2 gap-3">
              {[
                {
                  key: "customer" as const,
                  title: "Customer",
                  desc: "Book services & shop parts",
                  icon: User,
                },
                {
                  key: "business_owner" as const,
                  title: "Business Owner",
                  desc: "Free website, team & store",
                  icon: Building2,
                },
              ].map((card) => {
                const Icon = card.icon;
                const active = role === card.key;
                return (
                  <button
                    key={card.key}
                    type="button"
                    onClick={() => setRole(card.key)}
                    className={`relative border p-4 text-left transition-all ${
                      active
                        ? "border-2 border-[#09090b] bg-[#f7ffe6] shadow-[4px_4px_0px_#09090b]"
                        : "border-zinc-300 bg-white hover:border-[#09090b] hover:bg-[#f5f6f2]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div
                        className={`flex h-9 w-9 items-center justify-center border border-[#09090b] ${
                          active
                            ? "bg-[#b3fc00] text-[#09090b]"
                            : "bg-[#f5f6f2] text-zinc-800"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      {active && (
                        <span className="flex h-5 w-5 items-center justify-center bg-[#09090b] text-[#b3fc00]">
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <p className="mt-3 text-sm font-extrabold text-zinc-950">
                      {card.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-600">
                      {card.desc}
                    </p>
                  </button>
                );
              })}
            </div>

            <div>
              <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                Full Name *
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  required
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full border border-zinc-300 bg-white py-3 pl-10 pr-4 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                  Email Address *
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full border border-zinc-300 bg-white py-3 pl-10 pr-3 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                  Phone Number *
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="tel"
                    required
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full border border-zinc-300 bg-white py-3 pl-10 pr-3 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                Password *
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full border border-zinc-300 bg-white py-3 pl-10 pr-11 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-[#09090b]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>

              {password.length > 0 && (
                <div className="mt-2 flex items-center gap-2">
                  <div className="grid flex-1 grid-cols-4 gap-1.5">
                    {[1, 2, 3, 4].map((idx) => (
                      <div
                        key={idx}
                        className={`h-1.5 transition-colors ${
                          idx <= strength.score
                            ? strength.barClass
                            : "bg-zinc-200"
                        }`}
                      />
                    ))}
                  </div>
                  <span className="font-mono text-[10px] font-bold uppercase text-zinc-700">
                    {strength.label}
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                Confirm Password *
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="w-full border border-zinc-300 bg-white py-3 pl-10 pr-4 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-2 flex w-full items-center justify-center gap-2 border border-[#09090b] bg-[#b3fc00] px-5 py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-55 disabled:shadow-none"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  {role === "business_owner"
                    ? "Create Business Account"
                    : "Create Customer Account"}
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>

            <div className="flex items-center justify-between gap-3 border border-zinc-300 bg-[#f5f6f2] px-3.5 py-2.5 text-xs text-zinc-700">
              <span className="flex items-center gap-2 font-medium">
                <Wrench className="h-3.5 w-3.5 text-[#486500]" />
                Invited as a Technician?
              </span>
              <Link
                href="/login?next=/technician"
                className="font-extrabold text-[#364c00] hover:text-[#09090b]"
              >
                Technician Login →
              </Link>
            </div>

            <div className="flex items-center justify-between gap-3 border border-[#09090b] bg-[#f7ffe6] px-3.5 py-2.5 text-xs text-[#121900]">
              <span className="flex items-center gap-2 font-semibold">
                <Bike className="h-3.5 w-3.5 text-[#486500]" />
                Want to deliver product orders?
              </span>
              <Link
                href="/register/delivery"
                className="font-extrabold text-[#09090b] underline decoration-[#b3fc00] decoration-2 underline-offset-4 hover:text-[#364c00]"
              >
                Apply Now →
              </Link>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      <p className="mt-6 border-t border-zinc-200 pt-5 text-center text-xs font-medium text-zinc-600">
        Already have an account?{" "}
        <Link
          href={role === "business_owner" ? "/login?next=/business" : "/login"}
          className="font-extrabold text-[#364c00] underline decoration-[#b3fc00] decoration-2 underline-offset-4 hover:text-[#09090b]"
        >
          Sign in
        </Link>
      </p>
    </AuthSplitLayout>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f5f6f2] font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading registration...
        </div>
      }
    >
      <RegisterFormContent />
    </Suspense>
  );
}
