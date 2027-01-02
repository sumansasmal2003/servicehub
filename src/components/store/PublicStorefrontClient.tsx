"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Banknote,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  LayoutDashboard,
  Link2,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Minus,
  Package,
  Phone,
  Plus,
  QrCode,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Star,
  Store,
  Trash2,
  User,
  Wrench,
  X,
} from "lucide-react";
import {
  AddressLocationPicker,
  type ShippingAddressValue,
} from "@/components/location/AddressLocationPicker";
import {
  buildWhatsAppShareUrl,
  copyTextSafely,
  downloadBrandedQrPosterPng,
  downloadRawQrPng,
  StorefrontQrPreview,
  trackStorefrontEvent,
  type ShareChannel,
} from "@/components/store/StorefrontQrPoster";

interface StorefrontBusiness {
  id: string;
  slug: string;
  name: string;
  description: string;
  logoUrl: string;
  contactEmail: string;
  contactPhone: string;
  website: string;
  address: {
    line1: string;
    line2?: string;
    city: string;
    state: string;
    pincode: string;
  };
  servicePincodes: string[];
  ratingAvg: number;
  ratingCount: number;
  isGstRegistered: boolean;
  partnerBadgeLabel?: string;
  sector: { id: string; name: string; slug: string } | null;
}

interface StorefrontService {
  id: string;
  title: string;
  description: string;
  category: string;
  pricingType?: "fixed" | "hourly" | "quote" | string;
  price: number;
  taxRate: number;
  durationMinutes: number;
  warrantyDays: number;
}

interface StorefrontProduct {
  id: string;
  title: string;
  sku: string;
  category: string;
  description: string;
  price: number;
  compareAtPrice: number;
  taxRate: number;
  shippingFee: number;
  stockQty: number;
  unit: string;
  warrantyMonths: number;
  imageUrl: string;
}

interface StorefrontReview {
  id: string;
  customerName: string;
  rating: number;
  tags: string[];
  comment: string;
  businessReply: string;
  createdAt: string;
}

interface ViewerSession {
  authenticated: boolean;
  role: string | null;
  name: string;
  email: string;
  phone: string;
}

interface CartRow {
  product: StorefrontProduct;
  quantity: number;
}

type PendingIntent =
  | { type: "checkout" }
  | { type: "book"; service: StorefrontService }
  | null;

const EMPTY_ADDRESS: ShippingAddressValue = {
  line1: "",
  line2: "",
  city: "",
  state: "",
  pincode: "",
  latitude: null,
  longitude: null,
};

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function PublicStorefrontClient({ slug }: { slug: string }) {
  const [loading, setLoading] = useState(true);
  const [notFoundMsg, setNotFoundMsg] = useState("");
  const [business, setBusiness] = useState<StorefrontBusiness | null>(null);
  const [services, setServices] = useState<StorefrontService[]>([]);
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [reviews, setReviews] = useState<StorefrontReview[]>([]);
  const [viewer, setViewer] = useState<ViewerSession>({
    authenticated: false,
    role: null,
    name: "",
    email: "",
    phone: "",
  });

  const [cart, setCart] = useState<CartRow[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [bookingService, setBookingService] =
    useState<StorefrontService | null>(null);
  const [notice, setNotice] = useState("");

  // Share & QR Modal State
  const [origin, setOrigin] = useState("");
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [qrDownloading, setQrDownloading] = useState<"poster" | "raw" | null>(
    null
  );
  const viewTrackedSlugRef = useRef<string | null>(null);

  // Customer Auth Gate Modal
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [pendingIntent, setPendingIntent] = useState<PendingIntent>(null);
  const [authTab, setAuthTab] = useState<"signin" | "signup">("signin");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPhone, setAuthPhone] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [authOtpStage, setAuthOtpStage] = useState(false);
  const [authOtpCode, setAuthOtpCode] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authInfo, setAuthInfo] = useState("");

  // Shared Shipping / Service Address & Phone
  const [contactPhone, setContactPhone] = useState("");
  const [address, setAddress] = useState<ShippingAddressValue>(EMPTY_ADDRESS);
  const [paymentMethod, setPaymentMethod] = useState<"cod" | "online">("cod");
  const [orderNotes, setOrderNotes] = useState("");
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");

  // Booking Form State
  const [scheduledDate, setScheduledDate] = useState(() =>
    new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [timeSlot, setTimeSlot] = useState("10:00 AM - 12:00 PM");
  const [bookingNotes, setBookingNotes] = useState("");
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
    setCanNativeShare(
      typeof navigator !== "undefined" && typeof navigator.share === "function"
    );
  }, []);

  const loadStorefront = useCallback(async () => {
    setLoading(true);
    setNotFoundMsg("");
    try {
      const res = await fetch(`/api/v1/store/${encodeURIComponent(slug)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setNotFoundMsg(json.message || "Business website not found.");
        return;
      }
      setBusiness(json.data.business);
      setServices(json.data.services || []);
      setProducts(json.data.products || []);
      setReviews(json.data.reviews || []);
      const v: ViewerSession = json.data.viewer;
      setViewer(v);
      if (v.phone) {
        setContactPhone((prev) => prev || v.phone);
      }
    } catch {
      setNotFoundMsg("Could not load this business website.");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadStorefront();
  }, [loadStorefront]);

  // Fire a single deduplicated storefront view event once the storefront loads
  useEffect(() => {
    if (!business?.slug) return;
    if (viewTrackedSlugRef.current === business.slug) return;
    viewTrackedSlugRef.current = business.slug;
    trackStorefrontEvent(business.slug, { eventType: "view" });
  }, [business?.slug]);

  // Auto-connect authenticated customer into this business's Client Portal CRM
  const connectCustomerToBusiness = useCallback(async () => {
    try {
      await fetch(`/api/v1/store/${encodeURIComponent(slug)}/connect-client`, {
        method: "POST",
      });
    } catch {
      // Non-blocking; checkout & booking also ensure CRM creation
    }
  }, [slug]);

  useEffect(() => {
    if (viewer.authenticated && viewer.role === "customer" && business) {
      connectCustomerToBusiness();
    }
  }, [viewer.authenticated, viewer.role, business, connectCustomerToBusiness]);

  const isCustomerSignedIn =
    viewer.authenticated && viewer.role === "customer";

  const canonicalStoreUrl = business
    ? origin
      ? `${origin}/store/${business.slug}`
      : `/store/${business.slug}`
    : "";

  function recordShare(channel: ShareChannel) {
    if (!business?.slug) return;
    trackStorefrontEvent(business.slug, { eventType: "share", channel });
  }

  async function handleCopyStoreUrl() {
    if (!canonicalStoreUrl) return;
    const ok = await copyTextSafely(canonicalStoreUrl);
    if (!ok) return;
    setShareCopied(true);
    recordShare("copy_link");
    setTimeout(() => setShareCopied(false), 2000);
  }

  function handleWhatsAppShare() {
    if (!business || !canonicalStoreUrl) return;
    const waUrl = buildWhatsAppShareUrl({
      businessName: business.name,
      sectorName: business.sector?.name,
      city: business.address.city,
      storeUrl: canonicalStoreUrl,
    });
    recordShare("whatsapp");
    window.open(waUrl, "_blank", "noopener,noreferrer");
  }

  async function handleNativeShare() {
    if (!business || !canonicalStoreUrl || !navigator.share) return;
    try {
      await navigator.share({
        title: `${business.name} — Verified Services & Store`,
        text: `Book verified services or shop genuine parts from ${business.name} in ${business.address.city}.`,
        url: canonicalStoreUrl,
      });
      recordShare("native_share");
    } catch {
      // user dismissed share sheet
    }
  }

  async function handleDownloadPoster() {
    if (!business || !origin || qrDownloading) return;
    setQrDownloading("poster");
    try {
      await downloadBrandedQrPosterPng({
        storeUrl: canonicalStoreUrl,
        slug: business.slug,
        businessName: business.name,
        sectorName: business.sector?.name,
        city: business.address.city,
        partnerBadgeLabel: business.partnerBadgeLabel || "",
      });
      recordShare("qr_download");
    } finally {
      setQrDownloading(null);
    }
  }

  async function handleDownloadRawQr() {
    if (!business || !origin || qrDownloading) return;
    setQrDownloading("raw");
    try {
      await downloadRawQrPng(canonicalStoreUrl, business.slug);
      recordShare("qr_download");
    } finally {
      setQrDownloading(null);
    }
  }

  // Cart Calculations
  const cartSummary = useMemo(() => {
    const itemCount = cart.reduce((s, r) => s + r.quantity, 0);
    const subtotal = round2(
      cart.reduce((s, r) => s + r.product.price * r.quantity, 0)
    );
    const taxTotal = round2(
      cart.reduce(
        (s, r) =>
          s + round2((r.product.price * r.quantity * r.product.taxRate) / 100),
        0
      )
    );
    const shippingFee = round2(
      cart.reduce((max, r) => Math.max(max, r.product.shippingFee || 0), 0)
    );
    const grandTotal = round2(subtotal + taxTotal + shippingFee);
    return { itemCount, subtotal, taxTotal, shippingFee, grandTotal };
  }, [cart]);

  function addToCart(product: StorefrontProduct) {
    if (product.stockQty <= 0) return;
    setCart((prev) => {
      const idx = prev.findIndex((r) => r.product.id === product.id);
      if (idx === -1) return [...prev, { product, quantity: 1 }];
      const next = Math.min(product.stockQty, prev[idx].quantity + 1);
      return prev.map((r, i) => (i === idx ? { product, quantity: next } : r));
    });
  }

  function updateCartQty(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((r) => {
          if (r.product.id !== productId) return r;
          const next = Math.min(r.product.stockQty, r.quantity + delta);
          return { ...r, quantity: next };
        })
        .filter((r) => r.quantity > 0)
    );
  }

  function openAuthGate(intent: PendingIntent) {
    setPendingIntent(intent);
    setAuthError("");
    setAuthInfo("");
    setAuthOtpStage(false);
    setAuthOtpCode("");
    setAuthModalOpen(true);
  }

  function handleRequestBookService(service: StorefrontService) {
    if (!isCustomerSignedIn) {
      openAuthGate({ type: "book", service });
      return;
    }
    setBookingError("");
    setBookingService(service);
  }

  function handleRequestCheckout() {
    if (!isCustomerSignedIn) {
      setCartOpen(false);
      openAuthGate({ type: "checkout" });
      return;
    }
    setCheckoutError("");
    setCartOpen(true);
  }

  async function finalizeInlineAuthSuccess() {
    await connectCustomerToBusiness();
    await loadStorefront();
    setAuthModalOpen(false);
    setAuthOtpStage(false);
    setAuthOtpCode("");
    setNotice(
      `Welcome! You're signed in and connected to ${
        business?.name ?? "this store"
      }'s client portal.`
    );

    if (pendingIntent?.type === "book") {
      setBookingService(pendingIntent.service);
    } else if (pendingIntent?.type === "checkout") {
      setCartOpen(true);
    }
    setPendingIntent(null);
  }

  async function handleInlineSignIn(e: FormEvent) {
    e.preventDefault();
    setAuthError("");
    setAuthInfo("");
    setAuthBusy(true);
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          portal: "customer",
          email: authEmail.trim().toLowerCase(),
          password: authPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setAuthError(
          json.message || "Invalid customer email or password. Try signing up."
        );
        return;
      }
      await finalizeInlineAuthSuccess();
    } catch {
      setAuthError("Network error while signing in.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleInlineSignUp(e: FormEvent) {
    e.preventDefault();
    setAuthError("");
    setAuthInfo("");
    setAuthBusy(true);
    try {
      const res = await fetch("/api/v1/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: authName.trim(),
          email: authEmail.trim().toLowerCase(),
          phone: authPhone.trim(),
          password: authPassword,
          role: "customer",
          portal: "customer",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        const firstErr = json.errors
          ? Object.values(json.errors as Record<string, string[]>).flat()[0]
          : null;
        setAuthError(firstErr || json.message || "Could not create account.");
        return;
      }

      if (json.data?.requiresVerification === false) {
        await finalizeInlineAuthSuccess();
        return;
      }

      setAuthOtpStage(true);
      setAuthInfo(
        `Enter the 6-digit verification code sent to ${authEmail
          .trim()
          .toLowerCase()}.`
      );
    } catch {
      setAuthError("Network error while creating your customer account.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleInlineVerifyOtp(e: FormEvent) {
    e.preventDefault();
    setAuthError("");
    setAuthBusy(true);
    try {
      const res = await fetch("/api/v1/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: authEmail.trim().toLowerCase(),
          portal: "customer",
          otp: authOtpCode.trim(),
          purpose: "verify_email",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setAuthError(json.message || "Invalid or expired 6-digit code.");
        return;
      }
      await finalizeInlineAuthSuccess();
    } catch {
      setAuthError("Network error while verifying OTP.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handlePlaceOrder(e: FormEvent) {
    e.preventDefault();
    if (!isCustomerSignedIn) {
      openAuthGate({ type: "checkout" });
      return;
    }

    setCheckoutError("");
    if (cart.length === 0) {
      setCheckoutError("Your cart is empty.");
      return;
    }
    if (contactPhone.trim().length < 7) {
      setCheckoutError("Enter a valid phone number.");
      return;
    }
    if (
      address.line1.trim().length < 3 ||
      address.city.trim().length < 2 ||
      address.state.trim().length < 2 ||
      address.pincode.trim().length < 4
    ) {
      setCheckoutError("Please complete all required shipping address fields.");
      return;
    }

    setCheckingOut(true);
    try {
      const res = await fetch("/api/v1/customer/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map((r) => ({
            productId: r.product.id,
            quantity: r.quantity,
          })),
          paymentMethod,
          customerPhone: contactPhone.trim(),
          customerNotes: orderNotes.trim(),
          shippingAddress: {
            line1: address.line1.trim(),
            line2: address.line2.trim(),
            city: address.city.trim(),
            state: address.state.trim(),
            pincode: address.pincode.trim(),
          },
          shippingLatitude: address.latitude,
          shippingLongitude: address.longitude,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        const firstErr = json.errors
          ? Object.values(json.errors as Record<string, string[]>).flat()[0]
          : null;
        setCheckoutError(firstErr || json.message || "Could not place order.");
        return;
      }

      setCart([]);
      setOrderNotes("");
      setCartOpen(false);
      setNotice(
        json.data?.message ||
          "Order placed! Open your Customer Portal to track live delivery and view your 4-digit OTP."
      );
      await loadStorefront();
    } catch {
      setCheckoutError("Network error while placing order.");
    } finally {
      setCheckingOut(false);
    }
  }

  async function handleSubmitServiceBooking(e: FormEvent) {
    e.preventDefault();
    if (!bookingService || !business) return;
    if (!isCustomerSignedIn) {
      openAuthGate({ type: "book", service: bookingService });
      return;
    }

    setBookingError("");
    if (contactPhone.trim().length < 7) {
      setBookingError("Enter a valid contact phone number.");
      return;
    }
    if (
      address.line1.trim().length < 3 ||
      address.city.trim().length < 2 ||
      address.state.trim().length < 2 ||
      address.pincode.trim().length < 4
    ) {
      setBookingError("Please enter your complete service address.");
      return;
    }

    setBookingBusy(true);
    try {
      const addressObj = {
        line1: address.line1.trim(),
        line2: address.line2.trim(),
        city: address.city.trim(),
        state: address.state.trim(),
        pincode: address.pincode.trim(),
      };
      const cleanNotes = bookingNotes.trim();

      const res = await fetch("/api/v1/customer/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: business.id,
          serviceId: bookingService.id,
          scheduledDate,
          preferredDate: scheduledDate,
          scheduledSlot: timeSlot,
          timeSlot,
          preferredSlot: timeSlot,
          customerPhone: contactPhone.trim(),
          customerNotes: cleanNotes,
          problemDescription: cleanNotes,
          notes: cleanNotes,
          paymentMethod: "cod",
          address: addressObj,
          serviceAddress: addressObj,
          ...(typeof address.latitude === "number" &&
          typeof address.longitude === "number"
            ? {
                latitude: address.latitude,
                longitude: address.longitude,
              }
            : {}),
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        const fieldEntries = json.errors
          ? Object.entries(json.errors as Record<string, string[]>).filter(
              ([, msgs]) => Array.isArray(msgs) && msgs.length > 0
            )
          : [];

        const detailedErr =
          fieldEntries.length > 0
            ? fieldEntries
                .map(([field, msgs]) => `${field}: ${msgs[0]}`)
                .join(" · ")
            : null;

        setBookingError(
          detailedErr || json.message || "Could not submit booking."
        );
        return;
      }

      setBookingService(null);
      setBookingNotes("");
      setNotice(
        json.data?.message ||
          `Service "${bookingService.title}" booked! Track technician assignment in your Customer Portal.`
      );
    } catch {
      setBookingError("Network error while booking service.");
    } finally {
      setBookingBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f6f2] px-4">
        <div className="flex items-center gap-3 border-2 border-[#09090b] bg-white px-5 py-3.5 shadow-[5px_5px_0px_#09090b]">
          <Loader2 className="h-4 w-4 animate-spin text-[#09090b]" />
          <span className="font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b]">
            Loading business storefront...
          </span>
        </div>
      </div>
    );
  }

  if (!business || notFoundMsg) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#f5f6f2] px-5 text-center">
        <div className="max-w-md border-2 border-[#09090b] bg-white p-8 shadow-[6px_6px_0px_#09090b]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
            <Store className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold text-zinc-950">
            Storefront Unavailable
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-zinc-600">
            {notFoundMsg ||
              "This business website does not exist or is awaiting verification."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <Link
              href="/explore"
              className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-5 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300]"
            >
              Explore Directory
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-zinc-950 hover:bg-[#f7ffe6]"
            >
              Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f5f6f2] text-zinc-950">
      {/* Top Website Navbar */}
      <header className="sticky top-0 z-40 border-b-2 border-[#09090b] bg-white">
        <div className="h-1 w-full bg-[#b3fc00]" />
        <div className="mx-auto flex h-18 max-w-6xl items-center justify-between gap-4 px-5 py-3 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            {business.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={business.logoUrl}
                alt={business.name}
                className="h-10 w-10 border border-[#09090b] object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center border border-[#09090b] bg-[#b3fc00] font-mono text-sm font-black text-[#09090b]">
                {business.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-base font-extrabold tracking-tight text-zinc-950">
                  {business.name}
                </span>
                <BadgeCheck className="h-4 w-4 shrink-0 text-[#486500]" />
                {business.partnerBadgeLabel && (
                  <span className="hidden border border-[#09090b] bg-[#b3fc00] px-1.5 py-0.5 font-mono text-[9px] font-black uppercase text-[#09090b] sm:inline-block">
                    {business.partnerBadgeLabel}
                  </span>
                )}
              </div>
              <p className="truncate font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                {business.sector?.name || "Verified Business"} ·{" "}
                {business.address.city}
              </p>
            </div>
          </div>

          <nav className="hidden items-center gap-6 font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-600 lg:flex">
            {services.length > 0 && (
              <a href="#services" className="hover:text-[#09090b]">
                Services ({services.length})
              </a>
            )}
            {products.length > 0 && (
              <a href="#products" className="hover:text-[#09090b]">
                Products ({products.length})
              </a>
            )}
            <a href="#reviews" className="hover:text-[#09090b]">
              Reviews
            </a>
            <a href="#contact" className="hover:text-[#09090b]">
              Contact
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              aria-label="Share storefront link or QR code"
              className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-2 font-mono text-[11px] font-bold uppercase text-zinc-950 hover:bg-[#f7ffe6]"
            >
              <Share2 className="h-3.5 w-3.5 text-[#486500]" />
              <span className="hidden sm:inline">Share</span>
            </button>

            {isCustomerSignedIn ? (
              <Link
                href="/customer/orders"
                className="hidden items-center gap-1.5 border border-[#09090b] bg-[#f7ffe6] px-3 py-2 font-mono text-[11px] font-extrabold uppercase text-[#121900] hover:bg-[#b3fc00] sm:inline-flex"
              >
                <LayoutDashboard className="h-3.5 w-3.5 text-[#486500]" />
                {viewer.name.split(" ")[0]}&apos;s Portal
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => openAuthGate(null)}
                className="border border-[#09090b] bg-white px-3 py-2 font-mono text-[11px] font-bold uppercase text-zinc-950 hover:bg-[#f7ffe6]"
              >
                Sign In
              </button>
            )}

            {products.length > 0 && (
              <button
                type="button"
                onClick={() => setCartOpen(true)}
                className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
              >
                <ShoppingCart className="h-3.5 w-3.5" />
                Cart
                {cartSummary.itemCount > 0 && (
                  <span className="bg-[#09090b] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#b3fc00]">
                    {cartSummary.itemCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Live Notice Banner */}
      {notice && (
        <div className="border-b-2 border-[#09090b] bg-[#f7ffe6] px-5 py-3">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#121900]">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#486500]" />
              {notice}
            </span>
            <div className="flex items-center gap-3 font-mono text-[11px] font-extrabold uppercase">
              <Link
                href="/customer/orders"
                className="text-[#364c00] underline hover:text-[#09090b]"
              >
                My Orders &amp; OTP →
              </Link>
              <Link
                href="/customer/bookings"
                className="text-[#364c00] underline hover:text-[#09090b]"
              >
                My Bookings →
              </Link>
              <button
                type="button"
                onClick={() => setNotice("")}
                className="border border-[#09090b] bg-white p-0.5 text-[#09090b]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hero Section */}
      <section className="border-b-2 border-[#09090b] bg-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:px-8 lg:grid-cols-12 lg:items-center lg:py-20">
          <div className="space-y-5 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3 py-1 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#09090b]">
                <ShieldCheck className="h-3.5 w-3.5" />
                KYC Verified Business
              </span>
              {business.partnerBadgeLabel && (
                <span className="border-2 border-[#09090b] bg-[#09090b] px-3 py-1 font-mono text-[10px] font-black uppercase tracking-wider text-[#b3fc00]">
                  {business.partnerBadgeLabel}
                </span>
              )}
              {business.isGstRegistered && (
                <span className="border border-[#09090b] bg-[#f7ffe6] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#121900]">
                  GST Billing Ready
                </span>
              )}
              {business.ratingAvg > 0 && (
                <span className="inline-flex items-center gap-1 border border-amber-600 bg-amber-50 px-3 py-1 font-mono text-[10px] font-extrabold text-amber-900">
                  <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                  {business.ratingAvg.toFixed(1)} ({business.ratingCount} review
                  {business.ratingCount === 1 ? "" : "s"})
                </span>
              )}
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-zinc-950 sm:text-5xl">
              {business.name}
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-zinc-600 sm:text-base">
              {business.description ||
                `Trusted local ${
                  business.sector?.name?.toLowerCase() || "service"
                } provider in ${
                  business.address.city
                }. Book certified technicians or order genuine products online with instant digital invoices.`}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {services.length > 0 && (
                <a
                  href="#services"
                  className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-5 py-3 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
                >
                  <Wrench className="h-4 w-4" />
                  Book a Service
                </a>
              )}
              {products.length > 0 && (
                <a
                  href="#products"
                  className="inline-flex items-center gap-2 border border-[#09090b] bg-[#09090b] px-5 py-3 font-mono text-xs font-extrabold uppercase tracking-wider text-[#b3fc00] hover:bg-zinc-900"
                >
                  <Package className="h-4 w-4" />
                  Shop Products
                </a>
              )}
              {business.contactPhone && (
                <a
                  href={`tel:${business.contactPhone}`}
                  className="inline-flex items-center gap-2 border border-[#09090b] bg-white px-4 py-3 font-mono text-xs font-bold text-zinc-950 hover:bg-[#f7ffe6]"
                >
                  <Phone className="h-4 w-4 text-[#486500]" />
                  {business.contactPhone}
                </a>
              )}
              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                className="inline-flex items-center gap-2 border border-[#09090b] bg-[#f5f6f2] px-4 py-3 font-mono text-xs font-extrabold uppercase text-zinc-950 hover:bg-[#b3fc00]"
              >
                <QrCode className="h-4 w-4 text-[#486500]" />
                Share / QR
              </button>
            </div>
          </div>

          {/* Obsidian Store Details Card */}
          <div className="border-2 border-[#09090b] bg-[#09090b] p-6 text-white shadow-[8px_8px_0px_#b3fc00] lg:col-span-5">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#b3fc00]">
              Location &amp; Service Coverage
            </p>
            <div className="mt-4 space-y-4 text-xs text-zinc-300">
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#b3fc00]" />
                <div>
                  <p className="font-bold text-white">Store Address</p>
                  <p className="mt-0.5 text-zinc-400">
                    {business.address.line1}
                    {business.address.line2
                      ? `, ${business.address.line2}`
                      : ""}
                    , {business.address.city}, {business.address.state} —{" "}
                    <span className="font-mono font-extrabold text-[#b3fc00]">
                      {business.address.pincode}
                    </span>
                  </p>
                </div>
              </div>

              {business.servicePincodes.length > 0 && (
                <div className="border-t border-zinc-800 pt-3.5">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Active Service Pincodes
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {business.servicePincodes.slice(0, 8).map((pin) => (
                      <span
                        key={pin}
                        className="border border-zinc-800 bg-zinc-950 px-2.5 py-1 font-mono text-[11px] font-bold text-zinc-200"
                      >
                        {pin}
                      </span>
                    ))}
                    {business.servicePincodes.length > 8 && (
                      <span className="border border-[#b3fc00] bg-[#b3fc00] px-2.5 py-1 font-mono text-[11px] font-extrabold text-[#09090b]">
                        +{business.servicePincodes.length - 8} MORE
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 border border-zinc-800 bg-zinc-950">
                <div className="p-3.5">
                  <p className="font-mono text-[9px] font-bold uppercase tracking-wider text-zinc-500">
                    Services
                  </p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-[#b3fc00]">
                    {services.length}
                  </p>
                </div>
                <div className="border-l border-zinc-800 p-3.5">
                  <p className="font-mono text-[9px] font-bold uppercase tracking-wider text-zinc-500">
                    Products
                  </p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-white">
                    {products.length}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Services Section */}
      {services.length > 0 && (
        <section id="services" className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-4">
            <div>
              <p className="font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#486500]">
                BOOK CERTIFIED TECHNICIANS
              </p>
              <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-zinc-950">
                Our Services
              </h2>
            </div>
            <p className="text-xs font-medium text-zinc-600">
              Transparent base pricing with verified OTP job completion.
            </p>
          </div>

          <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {services.map((srv) => {
              const isQuote = srv.pricingType === "quote";
              return (
                <div
                  key={srv.id}
                  className="flex flex-col justify-between border border-[#09090b] bg-white transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[5px_5px_0px_#09090b]"
                >
                  <div className="p-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="border border-[#09090b] bg-[#f7ffe6] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#121900]">
                        {srv.category}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-zinc-600">
                        <Clock className="h-3 w-3 text-[#486500]" />~
                        {srv.durationMinutes} min
                      </span>
                    </div>

                    <h3 className="mt-3.5 text-base font-extrabold text-zinc-950">
                      {srv.title}
                    </h3>
                    {srv.description && (
                      <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-zinc-600">
                        {srv.description}
                      </p>
                    )}
                    {srv.warrantyDays > 0 && (
                      <p className="mt-3 inline-flex items-center gap-1 border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#364c00]">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        {srv.warrantyDays}-day service warranty
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-zinc-200 bg-[#f5f6f2] px-5 py-3.5">
                    <div>
                      <p className="font-mono text-lg font-extrabold text-zinc-950">
                        {isQuote
                          ? "QUOTE"
                          : `₹${srv.price.toLocaleString("en-IN")}`}
                      </p>
                      <p className="font-mono text-[10px] uppercase text-zinc-500">
                        {isQuote
                          ? "Inspection / custom quote"
                          : srv.pricingType === "hourly"
                          ? srv.taxRate > 0
                            ? `Per hour · +${srv.taxRate}% GST`
                            : "Per hour"
                          : srv.taxRate > 0
                          ? `Base · +${srv.taxRate}% GST`
                          : "Fixed base price"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRequestBookService(srv)}
                      className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300]"
                    >
                      {isQuote ? "Request Quote" : "Book Now"}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Products Section */}
      {products.length > 0 && (
        <section
          id="products"
          className="border-t-2 border-[#09090b] bg-white py-14"
        >
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-4">
              <div>
                <p className="font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#486500]">
                  DIRECT STOREFRONT ORDERS
                </p>
                <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-zinc-950">
                  Products &amp; Spare Parts
                </h2>
              </div>
              <p className="text-xs font-medium text-zinc-600">
                Pin your GPS location at checkout for fast doorstep delivery.
              </p>
            </div>

            <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((prod) => {
                const inCart = cart.find((r) => r.product.id === prod.id);
                const outOfStock = prod.stockQty <= 0;
                const hasDiscount =
                  prod.compareAtPrice > 0 && prod.compareAtPrice > prod.price;

                return (
                  <div
                    key={prod.id}
                    className="flex flex-col justify-between overflow-hidden border border-[#09090b] bg-white transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[5px_5px_0px_#09090b]"
                  >
                    <div>
                      {prod.imageUrl ? (
                        <div className="h-44 w-full overflow-hidden border-b border-[#09090b] bg-zinc-100">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={prod.imageUrl}
                            alt={prod.title}
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ) : (
                        <div className="flex h-36 items-center justify-center border-b border-zinc-200 bg-[#f5f6f2] text-zinc-400">
                          <Package className="h-10 w-10" />
                        </div>
                      )}

                      <div className="p-5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#121900]">
                            {prod.category}
                          </span>
                          <span
                            className={`font-mono text-[10px] font-extrabold uppercase ${
                              outOfStock ? "text-red-600" : "text-[#364c00]"
                            }`}
                          >
                            {outOfStock
                              ? "Out of stock"
                              : `${prod.stockQty} in stock`}
                          </span>
                        </div>

                        <h3 className="mt-3 text-base font-extrabold text-zinc-950">
                          {prod.title}
                        </h3>
                        {prod.description && (
                          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-zinc-600">
                            {prod.description}
                          </p>
                        )}
                        <div className="mt-3 flex flex-wrap gap-2 border border-zinc-200 bg-[#f5f6f2] px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase text-zinc-700">
                          {prod.warrantyMonths > 0 && (
                            <span className="inline-flex items-center gap-1 text-[#364c00]">
                              <ShieldCheck className="h-3 w-3" />
                              {prod.warrantyMonths}m warranty
                            </span>
                          )}
                          <span>
                            {prod.shippingFee > 0
                              ? `₹${prod.shippingFee} shipping`
                              : "Free delivery"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-zinc-200 bg-[#f5f6f2] px-5 py-3.5">
                      <div>
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-mono text-lg font-extrabold text-zinc-950">
                            ₹{prod.price.toLocaleString("en-IN")}
                          </span>
                          {hasDiscount && (
                            <span className="font-mono text-xs text-zinc-400 line-through">
                              ₹{prod.compareAtPrice.toLocaleString("en-IN")}
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[10px] uppercase text-zinc-500">
                          +{prod.taxRate}% GST / {prod.unit}
                        </p>
                      </div>

                      {inCart ? (
                        <div className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-2 py-1">
                          <button
                            type="button"
                            onClick={() => updateCartQty(prod.id, -1)}
                            className="p-1 text-[#09090b] hover:bg-[#09090b] hover:text-[#b3fc00]"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-[20px] text-center font-mono text-xs font-extrabold text-[#09090b]">
                            {inCart.quantity}
                          </span>
                          <button
                            type="button"
                            disabled={inCart.quantity >= prod.stockQty}
                            onClick={() => updateCartQty(prod.id, 1)}
                            className="p-1 text-[#09090b] hover:bg-[#09090b] hover:text-[#b3fc00] disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={outOfStock}
                          onClick={() => addToCart(prod)}
                          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:border-zinc-300 disabled:bg-zinc-200 disabled:text-zinc-500"
                        >
                          <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                          {outOfStock ? "Sold Out" : "Add to Cart"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Reviews Section */}
      <section
        id="reviews"
        className="mx-auto max-w-6xl border-t border-zinc-300 px-5 py-14 sm:px-8"
      >
        <p className="font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#486500]">
          VERIFIED FEEDBACK
        </p>
        <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-zinc-950">
          Verified Customer Reviews
        </h2>
        {reviews.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-600">
            No reviews yet. Be the first verified customer to book or order from{" "}
            {business.name}.
          </p>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {reviews.map((rev) => (
              <div
                key={rev.id}
                className="flex flex-col justify-between border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-extrabold text-zinc-950">
                      {rev.customerName}
                    </p>
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`h-3.5 w-3.5 ${
                            s <= rev.rating
                              ? "fill-amber-400 text-amber-500"
                              : "text-zinc-300"
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  {rev.comment && (
                    <p className="mt-2.5 text-xs leading-relaxed text-zinc-700">
                      &ldquo;{rev.comment}&rdquo;
                    </p>
                  )}
                  {rev.tags.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {rev.tags.map((t) => (
                        <span
                          key={t}
                          className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-zinc-800"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {rev.businessReply && (
                  <div className="mt-4 border-l-2 border-[#09090b] bg-[#f7ffe6] p-3 text-xs">
                    <p className="font-mono text-[9px] font-extrabold uppercase tracking-wider text-[#364c00]">
                      Reply from {business.name}
                    </p>
                    <p className="mt-1 leading-relaxed text-zinc-800">
                      {rev.businessReply}
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Contact Footer */}
      <footer
        id="contact"
        className="border-t-2 border-[#09090b] bg-[#09090b] px-5 py-12 text-white sm:px-8"
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 text-xs text-zinc-400">
          <div>
            <p className="text-base font-extrabold text-white">
              {business.name}
            </p>
            <p className="mt-1">
              {business.address.line1}, {business.address.city},{" "}
              {business.address.state} —{" "}
              <span className="font-mono text-[#b3fc00]">
                {business.address.pincode}
              </span>
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-4">
              {business.contactPhone && (
                <a
                  href={`tel:${business.contactPhone}`}
                  className="inline-flex items-center gap-1.5 font-mono font-bold text-zinc-200 hover:text-[#b3fc00]"
                >
                  <Phone className="h-3.5 w-3.5 text-[#b3fc00]" />
                  {business.contactPhone}
                </a>
              )}
              {business.contactEmail && (
                <a
                  href={`mailto:${business.contactEmail}`}
                  className="inline-flex items-center gap-1.5 font-mono font-bold text-zinc-200 hover:text-[#b3fc00]"
                >
                  <Mail className="h-3.5 w-3.5 text-[#b3fc00]" />
                  {business.contactEmail}
                </a>
              )}
            </div>
          </div>

          <div className="flex flex-col items-start gap-2 sm:items-end">
            <Link
              href="/explore"
              className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-300 underline decoration-[#b3fc00] underline-offset-4 hover:text-[#b3fc00]"
            >
              Explore All Verified Businesses →
            </Link>
            <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
              Powered by{" "}
              <Link
                href="/"
                className="font-extrabold text-[#b3fc00] hover:underline"
              >
                SERVICEHUB
              </Link>
            </p>
          </div>
        </div>
      </footer>

      {/* Share & QR Code Modal */}
      <AnimatePresence>
        {shareModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShareModalOpen(false)}
              className="fixed inset-0 bg-zinc-950/75"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.98, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 10 }}
              className="relative z-10 w-full max-w-md overflow-hidden border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#b3fc00]"
            >
              <div className="flex items-start justify-between gap-3 border-b-2 border-[#b3fc00] bg-[#09090b] px-5 py-4 text-white">
                <div>
                  <span className="inline-block bg-[#b3fc00] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#09090b]">
                    SHARE STOREFRONT
                  </span>
                  <h2 className="mt-1.5 text-base font-extrabold text-white">
                    {business.name}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShareModalOpen(false)}
                  className="border border-zinc-700 bg-zinc-900 p-1.5 text-zinc-300 hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-4 p-5">
                {/* QR Preview */}
                <div className="flex flex-col items-center border border-[#09090b] bg-[#f5f6f2] p-4 text-center">
                  <div className="border-2 border-[#09090b] bg-white p-2.5 shadow-[4px_4px_0px_#b3fc00]">
                    {origin ? (
                      <StorefrontQrPreview url={canonicalStoreUrl} size={160} />
                    ) : (
                      <div className="flex h-[160px] w-[160px] items-center justify-center">
                        <Loader2 className="h-5 w-5 animate-spin text-zinc-500" />
                      </div>
                    )}
                  </div>
                  <p className="mt-2.5 font-mono text-[10px] font-bold uppercase text-zinc-600">
                    Scan to open {business.name} on any phone
                  </p>
                </div>

                {/* Copy URL Field */}
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#486500]" />
                    <input
                      type="text"
                      readOnly
                      value={canonicalStoreUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      className="w-full border border-[#09090b] bg-[#f5f6f2] py-2 pl-9 pr-3 font-mono text-xs font-bold text-zinc-950 focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyStoreUrl}
                    className="inline-flex shrink-0 items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                  >
                    {shareCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>

                {/* Share & Download Actions */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleWhatsAppShare}
                    className="inline-flex items-center justify-center gap-1.5 border border-[#09090b] bg-[#09090b] px-3 py-2.5 font-mono text-[11px] font-extrabold uppercase text-[#b3fc00] hover:bg-zinc-800"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp
                  </button>

                  {canNativeShare ? (
                    <button
                      type="button"
                      onClick={handleNativeShare}
                      className="inline-flex items-center justify-center gap-1.5 border border-[#09090b] bg-white px-3 py-2.5 font-mono text-[11px] font-bold uppercase text-zinc-950 hover:bg-[#f7ffe6]"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      Share...
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!origin || Boolean(qrDownloading)}
                      onClick={handleDownloadRawQr}
                      className="inline-flex items-center justify-center gap-1.5 border border-[#09090b] bg-white px-3 py-2.5 font-mono text-[11px] font-bold uppercase text-zinc-950 hover:bg-[#f7ffe6] disabled:opacity-50"
                    >
                      {qrDownloading === "raw" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <QrCode className="h-3.5 w-3.5 text-[#486500]" />
                      )}
                      Raw QR PNG
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!origin || Boolean(qrDownloading)}
                  onClick={handleDownloadPoster}
                  className="flex w-full items-center justify-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-50"
                >
                  {qrDownloading === "poster" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Download Branded QR Poster (PNG)
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Cart & GPS Checkout Drawer */}
      <AnimatePresence>
        {cartOpen && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCartOpen(false)}
              className="fixed inset-0 bg-zinc-950/75"
            />
            <motion.aside
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "tween", duration: 0.2 }}
              className="relative z-10 flex h-full w-full max-w-xl flex-col border-l-2 border-[#09090b] bg-white shadow-[-8px_0px_0px_#b3fc00]"
            >
              {/* Obsidian Drawer Header */}
              <div className="flex items-center justify-between border-b-2 border-[#b3fc00] bg-[#09090b] px-5 py-4 text-white">
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#b3fc00]">
                    STOREFRONT CHECKOUT
                  </p>
                  <h2 className="mt-0.5 text-base font-extrabold text-white">
                    {business.name} Cart ({cartSummary.itemCount})
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    {isCustomerSignedIn
                      ? `Ordering as ${viewer.name}`
                      : "Sign in as a customer to complete your order."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  className="border border-zinc-700 bg-zinc-900 p-2 text-zinc-300 hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto p-5">
                {cart.length === 0 ? (
                  <p className="border-2 border-dashed border-[#09090b] bg-[#f5f6f2] py-16 text-center text-xs font-bold text-zinc-600">
                    Your cart is empty. Add products from {business.name} to
                    place an order.
                  </p>
                ) : (
                  <>
                    <div className="space-y-2.5">
                      {cart.map(({ product, quantity }) => (
                        <div
                          key={product.id}
                          className="flex items-center justify-between gap-3 border border-[#09090b] bg-[#f5f6f2] p-3 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-extrabold text-zinc-950">
                              {product.title}
                            </p>
                            <p className="font-mono text-[11px] text-zinc-600">
                              ₹{product.price.toLocaleString("en-IN")} ×{" "}
                              {quantity} (+{product.taxRate}% GST)
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => updateCartQty(product.id, -1)}
                              className="border border-[#09090b] bg-white p-1 hover:bg-[#b3fc00]"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-5 text-center font-mono font-extrabold">
                              {quantity}
                            </span>
                            <button
                              type="button"
                              disabled={quantity >= product.stockQty}
                              onClick={() => updateCartQty(product.id, 1)}
                              className="border border-[#09090b] bg-white p-1 hover:bg-[#b3fc00] disabled:opacity-40"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setCart((prev) =>
                                  prev.filter((r) => r.product.id !== product.id)
                                )
                              }
                              className="ml-1 border border-red-600 bg-white p-1 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {isCustomerSignedIn ? (
                      <form
                        id="storefront-checkout-form"
                        onSubmit={handlePlaceOrder}
                        className="space-y-4 border-t border-zinc-200 pt-4"
                      >
                        {checkoutError && (
                          <div className="flex items-start gap-2 border border-red-600 bg-red-50 p-3 text-xs font-semibold text-red-700">
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                            <span>{checkoutError}</span>
                          </div>
                        )}

                        <AddressLocationPicker
                          value={address}
                          onChange={setAddress}
                          title="Delivery Address & Exact GPS Pin"
                        />

                        <div className="grid gap-3 sm:grid-cols-2">
                          <input
                            type="tel"
                            required
                            value={contactPhone}
                            onChange={(e) => setContactPhone(e.target.value)}
                            placeholder="Contact Mobile Number *"
                            className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                          />
                          <input
                            type="text"
                            value={orderNotes}
                            onChange={(e) => setOrderNotes(e.target.value)}
                            placeholder="Delivery instructions (optional)"
                            className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => setPaymentMethod("cod")}
                            className={`flex items-center gap-2 border p-2.5 font-mono text-[11px] font-extrabold uppercase transition-colors ${
                              paymentMethod === "cod"
                                ? "border-2 border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                                : "border-zinc-300 bg-white text-zinc-700 hover:border-[#09090b]"
                            }`}
                          >
                            <Banknote className="h-4 w-4" />
                            Cash on Delivery
                          </button>
                          <button
                            type="button"
                            onClick={() => setPaymentMethod("online")}
                            className={`flex items-center gap-2 border p-2.5 font-mono text-[11px] font-extrabold uppercase transition-colors ${
                              paymentMethod === "online"
                                ? "border-2 border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                                : "border-zinc-300 bg-white text-zinc-700 hover:border-[#09090b]"
                            }`}
                          >
                            <CreditCard className="h-4 w-4" />
                            Pay Online
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="border-2 border-[#09090b] bg-[#f7ffe6] p-4 text-xs text-[#121900]">
                        <p className="font-mono text-[11px] font-extrabold uppercase">
                          Customer Authentication Required
                        </p>
                        <p className="mt-1 text-zinc-800">
                          Sign in or create a free customer account to place
                          your order, receive PDF invoices, and get your 4-digit
                          Delivery OTP.
                        </p>
                      </div>
                    )}
                  </>
                )}
              </div>

              {cart.length > 0 && (
                <div className="border-t-2 border-[#b3fc00] bg-[#09090b] p-5 text-white">
                  <div className="space-y-1 font-mono text-xs">
                    <div className="flex justify-between text-zinc-400">
                      <span>Subtotal + GST</span>
                      <span>
                        ₹
                        {round2(
                          cartSummary.subtotal + cartSummary.taxTotal
                        ).toLocaleString("en-IN")}
                      </span>
                    </div>
                    <div className="flex justify-between text-zinc-400">
                      <span>Shipping</span>
                      <span>
                        {cartSummary.shippingFee > 0
                          ? `₹${cartSummary.shippingFee}`
                          : "FREE"}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-zinc-800 pt-2.5 text-base font-extrabold text-[#b3fc00]">
                      <span>TOTAL</span>
                      <span>
                        ₹{cartSummary.grandTotal.toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>

                  {isCustomerSignedIn ? (
                    <button
                      type="submit"
                      form="storefront-checkout-form"
                      disabled={checkingOut}
                      className="mt-4 flex w-full items-center justify-center gap-2 border border-[#b3fc00] bg-[#b3fc00] px-4 py-3 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                    >
                      {checkingOut ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          Place Order · ₹
                          {cartSummary.grandTotal.toLocaleString("en-IN")}
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRequestCheckout}
                      className="mt-4 flex w-full items-center justify-center gap-2 border border-[#b3fc00] bg-[#b3fc00] px-4 py-3 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300]"
                    >
                      Sign In / Register to Checkout
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  )}
                </div>
              )}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Service Booking Modal */}
      <AnimatePresence>
        {bookingService && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setBookingService(null)}
              className="fixed inset-0 bg-zinc-950/75"
            />
            <motion.form
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              onSubmit={handleSubmitServiceBooking}
              className="relative z-10 flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#b3fc00]"
            >
              <div className="flex items-start justify-between border-b-2 border-[#b3fc00] bg-[#09090b] px-6 py-4 text-white">
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#b3fc00]">
                    BOOK SERVICE · {business.name}
                  </p>
                  <h2 className="mt-1 text-lg font-extrabold text-white">
                    {bookingService.title} —{" "}
                    {bookingService.pricingType === "quote"
                      ? "Custom Quote / Inspection"
                      : `₹${bookingService.price.toLocaleString("en-IN")}`}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setBookingService(null)}
                  className="border border-zinc-700 bg-zinc-900 p-2 text-zinc-300 hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
                {bookingService.pricingType === "quote" && (
                  <div className="border border-[#09090b] bg-[#f7ffe6] p-3 text-xs text-[#121900]">
                    <strong>Quote-Gated Booking:</strong> {business.name} will
                    send you an itemized PDF quotation for approval before
                    dispatching a technician.
                  </div>
                )}

                {bookingError && (
                  <div className="flex items-start gap-2 border border-red-600 bg-red-50 p-3 text-xs font-semibold text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{bookingError}</span>
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      Preferred Date *
                    </label>
                    <div className="relative">
                      <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                      <input
                        type="date"
                        required
                        value={scheduledDate}
                        onChange={(e) => setScheduledDate(e.target.value)}
                        className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 font-mono text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      Preferred Time Slot *
                    </label>
                    <input
                      type="text"
                      required
                      value={timeSlot}
                      onChange={(e) => setTimeSlot(e.target.value)}
                      placeholder="e.g., 10:00 AM - 12:00 PM"
                      className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>
                </div>

                <AddressLocationPicker
                  value={address}
                  onChange={setAddress}
                  title="Service Visit Address"
                />

                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="tel"
                    required
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="Contact Mobile Number *"
                    className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                  <input
                    type="text"
                    value={bookingNotes}
                    onChange={(e) => setBookingNotes(e.target.value)}
                    placeholder="Describe the issue (optional)"
                    className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 border-t border-zinc-200 bg-[#f5f6f2] px-6 py-4">
                <button
                  type="button"
                  onClick={() => setBookingService(null)}
                  className="border border-[#09090b] bg-white px-4 py-2 font-mono text-xs font-bold uppercase text-zinc-900 hover:bg-zinc-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bookingBusy}
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-5 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                >
                  {bookingBusy && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  {bookingService.pricingType === "quote"
                    ? "Request Inspection"
                    : "Confirm Booking"}
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Inline Customer Authentication Gate Modal */}
      <AnimatePresence>
        {authModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setAuthModalOpen(false)}
              className="fixed inset-0 bg-zinc-950/75"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.98, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 10 }}
              className="relative z-10 w-full max-w-md overflow-hidden border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#b3fc00]"
            >
              {/* Obsidian Header */}
              <div className="flex items-start justify-between gap-3 border-b-2 border-[#b3fc00] bg-[#09090b] px-6 py-4 text-white">
                <div>
                  <span className="inline-flex items-center gap-1.5 bg-[#b3fc00] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#09090b]">
                    <ShieldCheck className="h-3 w-3" />
                    Customer Verification
                  </span>
                  <h2 className="mt-2 text-lg font-extrabold text-white">
                    {authOtpStage
                      ? "Verify Your Email"
                      : authTab === "signin"
                      ? `Sign in to ${business.name}`
                      : "Create a Customer Account"}
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    Required to book services, order products, receive invoices,
                    and track deliveries.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(false)}
                  className="border border-zinc-700 bg-zinc-900 p-1.5 text-zinc-300 hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-6">
                {viewer.authenticated && viewer.role !== "customer" && (
                  <div className="mb-4 border-2 border-amber-600 bg-amber-50 p-3 text-xs text-amber-950">
                    You are currently signed in as{" "}
                    <strong className="font-mono uppercase">
                      {viewer.role?.replace(/_/g, " ")}
                    </strong>
                    . Sign in with a Customer account below to place bookings or
                    orders.
                  </div>
                )}

                {!authOtpStage && (
                  <div className="grid grid-cols-2 border border-[#09090b] bg-[#f5f6f2] p-0.5 font-mono text-[11px] font-extrabold uppercase">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab("signin");
                        setAuthError("");
                      }}
                      className={`py-2 transition-colors ${
                        authTab === "signin"
                          ? "bg-[#b3fc00] text-[#09090b]"
                          : "text-zinc-600 hover:text-zinc-950"
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab("signup");
                        setAuthError("");
                      }}
                      className={`py-2 transition-colors ${
                        authTab === "signup"
                          ? "bg-[#b3fc00] text-[#09090b]"
                          : "text-zinc-600 hover:text-zinc-950"
                      }`}
                    >
                      New Customer
                    </button>
                  </div>
                )}

                {authError && (
                  <div className="mt-4 flex items-start gap-2 border border-red-600 bg-red-50 p-3 text-xs font-semibold text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{authError}</span>
                  </div>
                )}

                {authInfo && (
                  <div className="mt-4 flex items-start gap-2 border border-[#09090b] bg-[#f7ffe6] p-3 text-xs font-semibold text-[#121900]">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#486500]" />
                    <span>{authInfo}</span>
                  </div>
                )}

                {authOtpStage ? (
                  <form
                    onSubmit={handleInlineVerifyOtp}
                    className="mt-5 space-y-4"
                  >
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      autoFocus
                      value={authOtpCode}
                      onChange={(e) =>
                        setAuthOtpCode(
                          e.target.value.replace(/\D/g, "").slice(0, 6)
                        )
                      }
                      placeholder="• • • • • •"
                      className="w-full border border-[#09090b] bg-[#f7ffe6] py-3 text-center font-mono text-lg font-extrabold tracking-[0.45em] text-zinc-950 focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                    <button
                      type="submit"
                      disabled={authBusy || authOtpCode.length < 6}
                      className="flex w-full items-center justify-center gap-2 border border-[#09090b] bg-[#b3fc00] py-3 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                    >
                      {authBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          <KeyRound className="h-4 w-4" />
                          Verify &amp; Continue
                        </>
                      )}
                    </button>
                  </form>
                ) : authTab === "signin" ? (
                  <form
                    onSubmit={handleInlineSignIn}
                    className="mt-5 space-y-3.5"
                  >
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                      <input
                        type="email"
                        required
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        placeholder="Email Address"
                        className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                    </div>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                      <input
                        type={showAuthPassword ? "text" : "password"}
                        required
                        value={authPassword}
                        onChange={(e) => setAuthPassword(e.target.value)}
                        placeholder="Password"
                        className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-10 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAuthPassword((p) => !p)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-[#09090b]"
                      >
                        {showAuthPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="flex w-full items-center justify-center gap-2 border border-[#09090b] bg-[#b3fc00] py-3 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                    >
                      {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                      Sign In &amp; Continue
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleInlineSignUp} className="mt-5 space-y-3">
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                      <input
                        type="text"
                        required
                        value={authName}
                        onChange={(e) => setAuthName(e.target.value)}
                        placeholder="Full Name *"
                        className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                    </div>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                      <input
                        type="email"
                        required
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        placeholder="Email Address *"
                        className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                    </div>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                      <input
                        type="tel"
                        required
                        value={authPhone}
                        onChange={(e) => setAuthPhone(e.target.value)}
                        placeholder="10-Digit Mobile Number *"
                        className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 font-mono text-sm text-zinc-950 placeholder:font-sans focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                    </div>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                      <input
                        type={showAuthPassword ? "text" : "password"}
                        required
                        minLength={8}
                        value={authPassword}
                        onChange={(e) => setAuthPassword(e.target.value)}
                        placeholder="Create Password (min 8 chars) *"
                        className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-10 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAuthPassword((p) => !p)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-[#09090b]"
                      >
                        {showAuthPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="flex w-full items-center justify-center gap-2 border border-[#09090b] bg-[#b3fc00] py-3 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                    >
                      {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                      Create Account &amp; Send OTP
                    </button>
                  </form>
                )}

                <p className="mt-4 border-t border-zinc-200 pt-3.5 text-center text-[11px] font-medium text-zinc-500">
                  Or open full{" "}
                  <Link
                    href={`/login?next=${encodeURIComponent(
                      `/store/${business.slug}`
                    )}`}
                    className="font-extrabold text-[#364c00] underline decoration-[#b3fc00] decoration-2 underline-offset-4 hover:text-[#09090b]"
                  >
                    Login / Email OTP page
                  </Link>
                </p>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
