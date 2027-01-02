"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  CreditCard,
  Landmark,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";

type PaymentMethodTab = "upi" | "card" | "netbanking" | "wallet";

interface RazorpayCustomInstance {
  once: (event: string, cb: (res: unknown) => void) => void;
  on: (event: string, cb: (res: unknown) => void) => void;
  createPayment: (data: Record<string, unknown>) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayCustomInstance;
  }
}

interface OrderBootstrapData {
  keyId: string;
  transactionId: string;
  gatewayOrderId: string;
  amountInr: number;
  amountPaise: number;
  currency: string;
  name: string;
  description: string;
  prefill: {
    name: string;
    email: string;
    contact: string;
  };
}

export interface CustomRazorpayModalProps {
  open: boolean;
  targetType:
    | "invoice"
    | "order"
    | "order_group"
    | "booking"
    | "amc_subscription"
    | "sponsored_campaign"
    | "business_subscription";
  targetId?: string;
  orderGroupId?: string;
  payToken?: string;
  customAmount?: number;
  onClose: () => void;
  onSuccess?: (info: {
    paymentId: string;
    amount: number;
    message: string;
  }) => void;
  onError?: (message: string) => void;
}

const DEFAULT_BANKS: Record<string, string> = {
  HDFC: "HDFC Bank",
  ICIC: "ICICI Bank",
  SBIN: "State Bank of India",
  UTIB: "Axis Bank",
  KKBK: "Kotak Mahindra Bank",
  YESB: "Yes Bank",
  BARB_R: "Bank of Baroda",
  PUNB_R: "Punjab National Bank",
};

const TOP_BANK_CODES = ["HDFC", "ICIC", "SBIN", "UTIB", "KKBK", "YESB"];

const DEFAULT_WALLETS: Record<string, boolean> = {
  mobikwik: true,
  freecharge: true,
  payzapp: true,
  airtelmoney: true,
  olamoney: true,
  jiomoney: true,
};

const WALLET_LABELS: Record<string, string> = {
  mobikwik: "MobiKwik",
  freecharge: "Freecharge",
  payzapp: "HDFC PayZapp",
  airtelmoney: "Airtel Money",
  olamoney: "Ola Money",
  jiomoney: "JioMoney",
  phonepe: "PhonePe",
  amazonpay: "Amazon Pay",
};

const UPI_SUFFIXES = ["@okhdfcbank", "@okicici", "@ybl", "@oksbi", "@paytm"];

const CUSTOM_SDK_URL = "https://checkout.razorpay.com/v1/razorpay.js";

function loadRazorpayCustomSdk(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(false);

    // Remove Standard Checkout script if previously loaded so window.Razorpay binds to Custom Checkout
    const legacyScript = document.querySelector(
      'script[src*="checkout.razorpay.com/v1/checkout.js"]'
    );
    if (legacyScript) {
      legacyScript.remove();
      delete window.Razorpay;
    }

    const existing = document.querySelector(`script[src="${CUSTOM_SDK_URL}"]`);
    if (existing && window.Razorpay) {
      return resolve(true);
    }

    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Razorpay)), {
        once: true,
      });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = CUSTOM_SDK_URL;
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function formatCardNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 19);
  return digits.replace(/(.{4})/g, "$1 ").trim();
}

function formatExpiry(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function normalizeContact(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length >= 10) return digits.slice(-10);
  return "9999999999";
}

export function CustomRazorpayModal({
  open,
  targetType,
  targetId,
  orderGroupId,
  payToken,
  customAmount,
  onClose,
  onSuccess,
  onError,
}: CustomRazorpayModalProps) {
  const [stage, setStage] = useState<
    "initializing" | "ready" | "processing" | "verifying" | "success"
  >("initializing");
  const [orderData, setOrderData] = useState<OrderBootstrapData | null>(null);
  const [activeMethod, setActiveMethod] = useState<PaymentMethodTab>("upi");
  const [error, setError] = useState("");
  const [successInfo, setSuccessInfo] = useState<{
    paymentId: string;
    amount: number;
    message: string;
  } | null>(null);

  // Dynamically fetched methods from Razorpay
  const [banksMap, setBanksMap] = useState<Record<string, string>>(DEFAULT_BANKS);
  const [walletCodes, setWalletCodes] = useState<string[]>(
    Object.keys(DEFAULT_WALLETS)
  );

  // Form inputs (never persisted or sent to our own backend)
  const [upiVpa, setUpiVpa] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [cardName, setCardName] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvv, setCardCvv] = useState("");
  const [selectedBank, setSelectedBank] = useState("HDFC");
  const [selectedWallet, setSelectedWallet] = useState("mobikwik");

  const rzpRef = useRef<RazorpayCustomInstance | null>(null);
  const orderDataRef = useRef<OrderBootstrapData | null>(null);
  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
    onErrorRef.current = onError;
  }, [onSuccess, onError]);

  const resetFormState = useCallback(() => {
    setUpiVpa("");
    setCardNumber("");
    setCardName("");
    setCardExpiry("");
    setCardCvv("");
    setError("");
    setSuccessInfo(null);
    setOrderData(null);
    orderDataRef.current = null;
    rzpRef.current = null;
  }, []);

  // Bootstrap Razorpay order & SDK whenever modal opens
  useEffect(() => {
    if (!open) {
      resetFormState();
      return;
    }

    let cancelled = false;
    setStage("initializing");
    setError("");

    async function initCheckout() {
      try {
        const [sdkOk, createRes] = await Promise.all([
          loadRazorpayCustomSdk(),
          fetch("/api/v1/payments/razorpay/create-order", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              targetType,
              targetId: targetId || undefined,
              orderGroupId: orderGroupId || undefined,
              payToken: payToken || undefined,
              customAmount:
                typeof customAmount === "number" && customAmount > 0
                  ? customAmount
                  : undefined,
            }),
          }),
        ]);

        const createJson = await createRes.json();
        if (cancelled) return;

        if (!createRes.ok || !createJson.success) {
          const msg =
            createJson.message || "Could not initialize online payment.";
          setError(msg);
          setStage("ready");
          onErrorRef.current?.(msg);
          return;
        }

        if (!sdkOk || !window.Razorpay) {
          const msg =
            "Could not load Razorpay Custom Checkout SDK. Check your connection.";
          setError(msg);
          setStage("ready");
          onErrorRef.current?.(msg);
          return;
        }

        const data = createJson.data as OrderBootstrapData;
        setOrderData(data);
        orderDataRef.current = data;
        setCardName(data.prefill.name || "");

        const rzp = new window.Razorpay({ key: data.keyId });

        rzp.once("ready", (resp: unknown) => {
          if (cancelled) return;
          const methods = (
            resp as {
              methods?: {
                netbanking?: Record<string, string>;
                wallet?: Record<string, boolean>;
              };
            }
          )?.methods;

          if (methods?.netbanking && Object.keys(methods.netbanking).length > 0) {
            setBanksMap(methods.netbanking);
            if (!methods.netbanking[selectedBank]) {
              setSelectedBank(Object.keys(methods.netbanking)[0]);
            }
          }

          if (methods?.wallet) {
            const enabledWallets = Object.entries(methods.wallet)
              .filter(([, enabled]) => Boolean(enabled))
              .map(([code]) => code);
            if (enabledWallets.length > 0) {
              setWalletCodes(enabledWallets);
              setSelectedWallet(enabledWallets[0]);
            }
          }
        });

        rzp.on("payment.success", async (resp: unknown) => {
          if (cancelled) return;
          const r = resp as {
            razorpay_order_id?: string;
            razorpay_payment_id?: string;
            razorpay_signature?: string;
          };

          const currentOrder = orderDataRef.current;
          if (!currentOrder || !r.razorpay_payment_id || !r.razorpay_signature) {
            setError("Incomplete payment response received from gateway.");
            setStage("ready");
            return;
          }

          setStage("verifying");
          setError("");

          try {
            const verifyRes = await fetch("/api/v1/payments/razorpay/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                transactionId: currentOrder.transactionId,
                razorpay_order_id:
                  r.razorpay_order_id || currentOrder.gatewayOrderId,
                razorpay_payment_id: r.razorpay_payment_id,
                razorpay_signature: r.razorpay_signature,
              }),
            });

            const verifyJson = await verifyRes.json();
            if (cancelled) return;

            if (!verifyRes.ok || !verifyJson.success) {
              const msg =
                verifyJson.message ||
                "Payment signature verification failed. Please contact support.";
              setError(msg);
              setStage("ready");
              onErrorRef.current?.(msg);
              return;
            }

            const info = {
              paymentId: verifyJson.data.paymentId as string,
              amount: verifyJson.data.amount as number,
              message: verifyJson.data.message as string,
            };
            setSuccessInfo(info);
            setStage("success");
            onSuccessRef.current?.(info);
          } catch {
            if (cancelled) return;
            const msg = "Network error while verifying payment.";
            setError(msg);
            setStage("ready");
            onErrorRef.current?.(msg);
          }
        });

        rzp.on("payment.error", (resp: unknown) => {
          if (cancelled) return;
          const errObj = (
            resp as { error?: { description?: string; reason?: string } }
          )?.error;
          const msg =
            errObj?.description ||
            "Payment could not be completed. You can retry with another method.";
          setError(msg);
          setStage("ready");
          onErrorRef.current?.(msg);
        });

        rzpRef.current = rzp;
        setStage("ready");
      } catch {
        if (cancelled) return;
        const msg = "Network error while starting payment session.";
        setError(msg);
        setStage("ready");
        onErrorRef.current?.(msg);
      }
    }

    initCheckout();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, targetType, targetId, orderGroupId, payToken, customAmount]);

  const bankDropdownOptions: DropdownOption[] = useMemo(
    () =>
      Object.entries(banksMap)
        .map(([code, label]) => ({ value: code, label }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [banksMap]
  );

  const popularBanks = useMemo(() => {
    const picked = TOP_BANK_CODES.filter((code) => Boolean(banksMap[code]));
    if (picked.length > 0) return picked;
    return Object.keys(banksMap).slice(0, 6);
  }, [banksMap]);

  const isTestMode = Boolean(orderData?.keyId?.startsWith("rzp_test_"));

  function handlePaySubmit(e: FormEvent) {
    e.preventDefault();
    if (!orderData || !rzpRef.current || stage !== "ready") return;

    setError("");

    const basePayload: Record<string, unknown> = {
      amount: orderData.amountPaise,
      currency: orderData.currency || "INR",
      order_id: orderData.gatewayOrderId,
      email: orderData.prefill.email?.trim() || "customer@servicehub.local",
      contact: normalizeContact(orderData.prefill.contact || ""),
      method: activeMethod,
    };

    if (activeMethod === "upi") {
      const cleanVpa = upiVpa.trim().toLowerCase();
      if (!/^[a-z0-9._-]{2,}@[a-z0-9.-]{2,}$/i.test(cleanVpa)) {
        setError("Enter a valid UPI ID (e.g., name@okhdfcbank).");
        return;
      }
      basePayload.vpa = cleanVpa;
    } else if (activeMethod === "card") {
      const digits = cardNumber.replace(/\D/g, "");
      const [mm = "", yy = ""] = cardExpiry.split("/");
      const monthNum = Number(mm);
      const cleanCvv = cardCvv.replace(/\D/g, "");

      if (digits.length < 13 || digits.length > 19) {
        setError("Enter a valid credit or debit card number.");
        return;
      }
      if (!cardName.trim()) {
        setError("Enter the cardholder name.");
        return;
      }
      if (
        mm.length !== 2 ||
        yy.length !== 2 ||
        monthNum < 1 ||
        monthNum > 12
      ) {
        setError("Enter a valid expiry date in MM/YY format.");
        return;
      }
      if (cleanCvv.length < 3 || cleanCvv.length > 4) {
        setError("Enter a valid 3 or 4 digit CVV.");
        return;
      }

      basePayload.card = {
        number: digits,
        name: cardName.trim(),
        expiry_month: mm,
        expiry_year: yy,
        cvv: cleanCvv,
      };
    } else if (activeMethod === "netbanking") {
      if (!selectedBank) {
        setError("Select your bank to continue.");
        return;
      }
      basePayload.bank = selectedBank;
    } else if (activeMethod === "wallet") {
      if (!selectedWallet) {
        setError("Select a wallet to continue.");
        return;
      }
      basePayload.wallet = selectedWallet;
    }

    setStage("processing");

    // Must be called synchronously inside user click/submit gesture
    try {
      rzpRef.current.createPayment(basePayload);
    } catch {
      setError("Could not launch payment authentication. Please try again.");
      setStage("ready");
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (stage !== "processing" && stage !== "verifying") {
                onClose();
              }
            }}
            className="fixed inset-0 bg-zinc-950/80"
          />

          {/* Obsidian + Acid Lime Custom Checkout Dialog */}
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 12 }}
            transition={{ duration: 0.16 }}
            className="relative z-10 flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#b3fc00]"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b-2 border-[#b3fc00] bg-[#09090b] px-5 py-4 text-white">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 border border-[#b3fc00] bg-[#b3fc00] px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase tracking-[0.16em] text-[#09090b]">
                    <Lock className="h-2.5 w-2.5" />
                    SECURE CHECKOUT
                  </span>
                  {isTestMode && (
                    <span className="border border-amber-400 bg-amber-400/15 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-300">
                      TEST MODE
                    </span>
                  )}
                </div>
                <h2 className="mt-2 truncate text-base font-extrabold text-white">
                  {orderData?.name || "ServiceHub Payment"}
                </h2>
                {orderData?.description && (
                  <p className="mt-0.5 truncate font-mono text-[11px] text-zinc-400">
                    {orderData.description}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-3">
                {orderData && (
                  <div className="border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-right">
                    <p className="font-mono text-[8px] font-bold uppercase tracking-wider text-zinc-400">
                      PAYABLE
                    </p>
                    <p className="font-mono text-base font-extrabold text-[#b3fc00]">
                      ₹{orderData.amountInr.toLocaleString("en-IN")}
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  disabled={stage === "processing" || stage === "verifying"}
                  onClick={onClose}
                  aria-label="Close payment popup"
                  className="border border-zinc-700 bg-zinc-900 p-2 text-zinc-300 hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b] disabled:opacity-40"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5">
              {stage === "initializing" ? (
                <div className="flex flex-col items-center justify-center py-14 text-center">
                  <Loader2 className="h-7 w-7 animate-spin text-[#09090b]" />
                  <p className="mt-3 font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
                    Preparing Secure Payment Session...
                  </p>
                </div>
              ) : stage === "success" && successInfo ? (
                <div className="space-y-4 border-2 border-[#09090b] bg-[#f7ffe6] p-6 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center border-2 border-[#09090b] bg-[#b3fc00] text-[#09090b]">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#364c00]">
                      PAYMENT CAPTURED &amp; VERIFIED
                    </p>
                    <p className="mt-1 font-mono text-2xl font-extrabold text-zinc-950">
                      ₹{successInfo.amount.toLocaleString("en-IN")}
                    </p>
                    <p className="mt-1.5 text-xs text-zinc-700">
                      {successInfo.message}
                    </p>
                    <p className="mt-2 inline-block border border-[#09090b] bg-white px-2.5 py-1 font-mono text-[10px] font-bold text-zinc-900">
                      PAYMENT ID: {successInfo.paymentId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full border border-[#09090b] bg-[#09090b] px-4 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#b3fc00] hover:bg-zinc-900"
                  >
                    Done
                  </button>
                </div>
              ) : stage === "processing" || stage === "verifying" ? (
                <div className="flex flex-col items-center justify-center border-2 border-[#09090b] bg-[#f7ffe6] px-6 py-12 text-center">
                  <Loader2 className="h-8 w-8 animate-spin text-[#09090b]" />
                  <p className="mt-4 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b]">
                    {stage === "verifying"
                      ? "Verifying Cryptographic Signature..."
                      : activeMethod === "upi"
                      ? "Approve Payment Request in Your UPI App"
                      : "Completing Bank Authentication..."}
                  </p>
                  <p className="mt-1.5 max-w-xs text-xs text-zinc-600">
                    {stage === "verifying"
                      ? "Confirming settlement with Razorpay and updating your receipt."
                      : "Complete the verification popup or UPI prompt. Do not refresh this page."}
                  </p>
                </div>
              ) : !orderData ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-2.5 border border-red-600 bg-red-50 p-3.5 text-xs font-semibold text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{error || "Unable to load checkout session."}</span>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full border border-[#09090b] bg-white px-4 py-2.5 font-mono text-xs font-extrabold uppercase text-zinc-950"
                  >
                    Close
                  </button>
                </div>
              ) : (
                <form
                  id="custom-razorpay-form"
                  onSubmit={handlePaySubmit}
                  className="space-y-5"
                >
                  {error && (
                    <div className="flex items-start gap-2.5 border border-red-600 bg-red-50 p-3 text-xs font-semibold text-red-700">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  {/* Method Tabs */}
                  <div className="grid grid-cols-4 border border-[#09090b] bg-[#f5f6f2] p-0.5">
                    {(
                      [
                        { key: "upi", label: "UPI", icon: Smartphone },
                        { key: "card", label: "Card", icon: CreditCard },
                        { key: "netbanking", label: "Bank", icon: Landmark },
                        { key: "wallet", label: "Wallet", icon: Wallet },
                      ] as const
                    ).map((tab) => {
                      const Icon = tab.icon;
                      const active = activeMethod === tab.key;
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => {
                            setActiveMethod(tab.key);
                            setError("");
                          }}
                          className={`flex flex-col items-center justify-center gap-1 py-2.5 font-mono text-[10px] font-extrabold uppercase tracking-wider transition-colors sm:flex-row sm:gap-1.5 ${
                            active
                              ? "bg-[#09090b] text-[#b3fc00]"
                              : "text-zinc-700 hover:bg-white hover:text-zinc-950"
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* UPI Panel */}
                  {activeMethod === "upi" && (
                    <div className="space-y-3 border border-[#09090b] bg-[#f5f6f2] p-4">
                      <div>
                        <label className="mb-1.5 block font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-700">
                          Enter UPI ID / VPA *
                        </label>
                        <input
                          type="text"
                          required
                          autoFocus
                          value={upiVpa}
                          onChange={(e) => setUpiVpa(e.target.value)}
                          placeholder="yourname@okhdfcbank"
                          className="w-full border border-[#09090b] bg-white px-3.5 py-2.5 font-mono text-sm font-bold text-zinc-950 placeholder:font-sans placeholder:font-normal placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                        />
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {UPI_SUFFIXES.map((suffix) => (
                          <button
                            key={suffix}
                            type="button"
                            onClick={() => {
                              const handle = upiVpa.split("@")[0] || "";
                              setUpiVpa(`${handle}${suffix}`);
                            }}
                            className="border border-zinc-300 bg-white px-2 py-1 font-mono text-[10px] font-bold text-zinc-700 hover:border-[#09090b] hover:bg-[#b3fc00] hover:text-[#09090b]"
                          >
                            {suffix}
                          </button>
                        ))}
                      </div>

                      {isTestMode && (
                        <div className="flex flex-wrap items-center gap-2 border-t border-zinc-300 pt-3">
                          <span className="font-mono text-[9px] font-extrabold uppercase text-zinc-500">
                            Test UPI:
                          </span>
                          <button
                            type="button"
                            onClick={() => setUpiVpa("success@razorpay")}
                            className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#121900] hover:bg-[#b3fc00]"
                          >
                            success@razorpay
                          </button>
                          <button
                            type="button"
                            onClick={() => setUpiVpa("failure@razorpay")}
                            className="border border-red-600 bg-red-50 px-2 py-0.5 font-mono text-[10px] font-extrabold text-red-700 hover:bg-red-100"
                          >
                            failure@razorpay
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Card Panel */}
                  {activeMethod === "card" && (
                    <div className="space-y-3 border border-[#09090b] bg-[#f5f6f2] p-4">
                      <div>
                        <label className="mb-1 block font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-700">
                          Card Number *
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="cc-number"
                          required
                          value={cardNumber}
                          onChange={(e) =>
                            setCardNumber(formatCardNumber(e.target.value))
                          }
                          placeholder="0000 0000 0000 0000"
                          className="w-full border border-[#09090b] bg-white px-3.5 py-2.5 font-mono text-sm font-bold tracking-wider text-zinc-950 focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-700">
                          Name on Card *
                        </label>
                        <input
                          type="text"
                          autoComplete="cc-name"
                          required
                          value={cardName}
                          onChange={(e) => setCardName(e.target.value)}
                          placeholder="Full name as printed on card"
                          className="w-full border border-[#09090b] bg-white px-3.5 py-2.5 text-sm font-semibold text-zinc-950 focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="mb-1 block font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-700">
                            Expiry (MM/YY) *
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            autoComplete="cc-exp"
                            maxLength={5}
                            required
                            value={cardExpiry}
                            onChange={(e) =>
                              setCardExpiry(formatExpiry(e.target.value))
                            }
                            placeholder="MM/YY"
                            className="w-full border border-[#09090b] bg-white px-3.5 py-2.5 font-mono text-sm font-bold text-zinc-950 focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-700">
                            CVV *
                          </label>
                          <input
                            type="password"
                            inputMode="numeric"
                            autoComplete="cc-csc"
                            maxLength={4}
                            required
                            value={cardCvv}
                            onChange={(e) =>
                              setCardCvv(
                                e.target.value.replace(/\D/g, "").slice(0, 4)
                              )
                            }
                            placeholder="•••"
                            className="w-full border border-[#09090b] bg-white px-3.5 py-2.5 font-mono text-sm font-bold text-zinc-950 focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* NetBanking Panel */}
                  {activeMethod === "netbanking" && (
                    <div className="space-y-3 border border-[#09090b] bg-[#f5f6f2] p-4">
                      <p className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-700">
                        Popular Banks
                      </p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {popularBanks.map((code) => {
                          const active = selectedBank === code;
                          return (
                            <button
                              key={code}
                              type="button"
                              onClick={() => setSelectedBank(code)}
                              className={`flex items-center gap-2 border px-3 py-2.5 text-left text-xs font-bold transition-colors ${
                                active
                                  ? "border-2 border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                                  : "border-zinc-300 bg-white text-zinc-800 hover:border-[#09090b]"
                              }`}
                            >
                              <Building2 className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">
                                {banksMap[code] || code}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div>
                        <label className="mb-1.5 block font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-700">
                          Or Select Another Bank
                        </label>
                        <AnimatedDropdown
                          options={bankDropdownOptions}
                          value={selectedBank}
                          onChange={setSelectedBank}
                        />
                      </div>
                    </div>
                  )}

                  {/* Wallets Panel */}
                  {activeMethod === "wallet" && (
                    <div className="space-y-3 border border-[#09090b] bg-[#f5f6f2] p-4">
                      <p className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-700">
                        Choose Digital Wallet
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        {walletCodes.map((code) => {
                          const active = selectedWallet === code;
                          return (
                            <button
                              key={code}
                              type="button"
                              onClick={() => setSelectedWallet(code)}
                              className={`flex items-center gap-2 border px-3.5 py-3 text-left text-xs font-bold transition-colors ${
                                active
                                  ? "border-2 border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                                  : "border-zinc-300 bg-white text-zinc-800 hover:border-[#09090b]"
                              }`}
                            >
                              <Wallet className="h-3.5 w-3.5 shrink-0" />
                              <span className="capitalize">
                                {WALLET_LABELS[code] || code}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </form>
              )}
            </div>

            {/* Footer CTA */}
            {stage === "ready" && orderData && (
              <div className="border-t-2 border-[#b3fc00] bg-[#09090b] px-5 py-4 text-white">
                <button
                  type="submit"
                  form="custom-razorpay-form"
                  className="flex w-full items-center justify-center gap-2 border border-[#b3fc00] bg-[#b3fc00] px-4 py-3 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-colors hover:bg-[#a1e300]"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Pay ₹{orderData.amountInr.toLocaleString("en-IN")} Securely
                </button>
                <p className="mt-2.5 flex items-center justify-center gap-1.5 font-mono text-[9px] uppercase tracking-wider text-zinc-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#b3fc00]" />
                  256-bit Encrypted · Processed directly by Razorpay
                </p>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
