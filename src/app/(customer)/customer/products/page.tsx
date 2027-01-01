"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Banknote,
  Building2,
  CheckCircle2,
  CreditCard,
  Loader2,
  MapPin,
  Minus,
  Package,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";
import {
  AddressLocationPicker,
  type ShippingAddressValue,
} from "@/components/location/AddressLocationPicker";

import { CustomRazorpayModal } from "@/components/payments/CustomRazorpayModal";


declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (res: unknown) => void) => void;
    };
  }
}

interface StoreProduct {
  id: string;
  title: string;
  sku: string;
  category: string;
  brand: string;
  description: string;
  price: number;
  compareAtPrice: number;
  taxRate: number;
  stockQty: number;
  unit: string;
  imageUrl: string;
  warrantyMonths: number;
  shippingFee: number;
  sector: { id: string; name: string } | null;
  business: {
    id: string;
    name: string;
    city: string;
    state: string;
    servicePincodes: string[];
  } | null;
}

interface CartEntry {
  product: StoreProduct;
  quantity: number;
}

const CART_STORAGE_KEY = "servicehub_cart_v1";

const EMPTY_SHIPPING: ShippingAddressValue = {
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

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(false);
    if (window.Razorpay) return resolve(true);

    const existing = document.querySelector(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(true), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function CustomerProductsStorefrontPage() {
  const router = useRouter();

  const [sectorOptions, setSectorOptions] = useState<DropdownOption[]>([
    { value: "all", label: "All Sectors" },
  ]);
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [q, setQ] = useState("");
  const [sectorId, setSectorId] = useState("all");
  const [pincode, setPincode] = useState("");

  // Cart & Drawer State
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [cartHydrated, setCartHydrated] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);

  // Checkout Form
  const [paymentMethod, setPaymentMethod] = useState<"cod" | "online">("cod");
  const [customerPhone, setCustomerPhone] = useState("");
  const [shipping, setShipping] =
    useState<ShippingAddressValue>(EMPTY_SHIPPING);
  const [customerNotes, setCustomerNotes] = useState("");
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutStage, setCheckoutStage] = useState<
    "idle" | "creating_order" | "opening_razorpay" | "verifying_payment"
  >("idle");
  const [checkoutError, setCheckoutError] = useState("");
  const [pendingPayGroupId, setPendingPayGroupId] = useState<string | null>(null);

  // Hydrate persisted cart
  useEffect(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setCart(parsed);
      }
    } catch {
      // ignore corrupted storage
    } finally {
      setCartHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!cartHydrated) return;
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart, cartHydrated]);

  useEffect(() => {
    let active = true;
    async function loadMeta() {
      try {
        const [secRes, meRes] = await Promise.all([
          fetch("/api/v1/sectors"),
          fetch("/api/v1/auth/me", { cache: "no-store" }),
        ]);
        const [secJson, meJson] = await Promise.all([
          secRes.json(),
          meRes.json(),
        ]);

        if (active && secRes.ok && secJson.success) {
          setSectorOptions([
            { value: "all", label: "All Sectors" },
            ...secJson.data.sectors.map((s: { id: string; name: string }) => ({
              value: s.id,
              label: s.name,
            })),
          ]);
        }

        if (active && meRes.ok && meJson.success && meJson.data?.user?.phone) {
          setCustomerPhone((prev) => prev || meJson.data.user.phone);
        }
      } catch {
        // non-blocking
      }
    }
    loadMeta();
    return () => {
      active = false;
    };
  }, []);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (sectorId !== "all") params.set("sectorId", sectorId);
      if (pincode.trim()) params.set("pincode", pincode.trim());

      const res = await fetch(
        `/api/v1/marketplace/products?${params.toString()}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (res.ok && json.success) {
        setProducts(json.data.products || []);
      }
    } finally {
      setLoading(false);
    }
  }, [q, sectorId, pincode]);

  useEffect(() => {
    const timer = setTimeout(fetchProducts, 250);
    return () => clearTimeout(timer);
  }, [fetchProducts]);

  function addToCart(product: StoreProduct) {
    if (product.stockQty <= 0) return;
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.product.id === product.id);
      if (idx >= 0) {
        const nextQty = Math.min(product.stockQty, prev[idx].quantity + 1);
        return prev.map((c, i) =>
          i === idx ? { product, quantity: nextQty } : c
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  }

  function adjustCartQty(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((entry) => {
          if (entry.product.id !== productId) return entry;
          const next = Math.min(entry.product.stockQty, entry.quantity + delta);
          return { ...entry, quantity: next };
        })
        .filter((entry) => entry.quantity > 0)
    );
  }

  function removeCartItem(productId: string) {
    setCart((prev) => prev.filter((e) => e.product.id !== productId));
  }

  // Group cart items by seller to preview multi-vendor split checkout
  const vendorGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        businessId: string;
        businessName: string;
        entries: CartEntry[];
        subtotal: number;
        taxTotal: number;
        shippingFee: number;
      }
    >();

    for (const entry of cart) {
      const bId = entry.product.business?.id ?? "unknown";
      const bName = entry.product.business?.name ?? "Seller";
      const existing = map.get(bId) ?? {
        businessId: bId,
        businessName: bName,
        entries: [],
        subtotal: 0,
        taxTotal: 0,
        shippingFee: 0,
      };
      const base = round2(entry.product.price * entry.quantity);
      const tax = round2((base * entry.product.taxRate) / 100);
      existing.entries.push(entry);
      existing.subtotal = round2(existing.subtotal + base);
      existing.taxTotal = round2(existing.taxTotal + tax);
      existing.shippingFee = Math.max(
        existing.shippingFee,
        entry.product.shippingFee || 0
      );
      map.set(bId, existing);
    }

    return Array.from(map.values());
  }, [cart]);

  const totalCartItems = cart.reduce((sum, e) => sum + e.quantity, 0);
  const cartSubtotal = round2(
    vendorGroups.reduce((sum, g) => sum + g.subtotal, 0)
  );
  const cartTax = round2(vendorGroups.reduce((sum, g) => sum + g.taxTotal, 0));
  const cartShipping = round2(
    vendorGroups.reduce((sum, g) => sum + g.shippingFee, 0)
  );
  const cartGrandTotal = round2(cartSubtotal + cartTax + cartShipping);

  async function launchRazorpayForOrderGroup(orderGroupId: string) {
    setCheckoutStage("opening_razorpay");

    const scriptReady = await loadRazorpayScript();
    if (!scriptReady || !window.Razorpay) {
      setCheckingOut(false);
      setCheckoutStage("idle");
      setCartOpen(false);
      router.push(
        `/customer/orders?placed=${encodeURIComponent(orderGroupId)}`
      );
      return;
    }

    const rzpRes = await fetch("/api/v1/payments/razorpay/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetType: "order_group",
        orderGroupId,
      }),
    });
    const rzpJson = await rzpRes.json();

    if (!rzpRes.ok || !rzpJson.success) {
      setCheckoutError(
        rzpJson.message ||
          "Could not initialize Razorpay checkout. You can retry payment from My Orders."
      );
      setCheckingOut(false);
      setCheckoutStage("idle");
      return;
    }

    const {
      keyId,
      transactionId,
      gatewayOrderId,
      amountPaise,
      currency,
      name,
      description,
      prefill,
    } = rzpJson.data;

    let handled = false;

    const rzp = new window.Razorpay({
      key: keyId,
      amount: amountPaise,
      currency,
      name,
      description,
      order_id: gatewayOrderId,
      prefill,
      theme: { color: "#09090b" },
      modal: {
        ondismiss: () => {
          if (handled) return;
          setCheckingOut(false);
          setCheckoutStage("idle");
          setCartOpen(false);
          router.push(
            `/customer/orders?placed=${encodeURIComponent(orderGroupId)}`
          );
        },
      },
      handler: async (response: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }) => {
        handled = true;
        setCheckoutStage("verifying_payment");
        try {
          await fetch("/api/v1/payments/razorpay/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              transactionId,
              ...response,
            }),
          });
        } catch {
          // Webhook will reconcile if the client network drops here
        } finally {
          setCheckingOut(false);
          setCheckoutStage("idle");
          setCartOpen(false);
          router.push(
            `/customer/orders?placed=${encodeURIComponent(orderGroupId)}`
          );
        }
      },
    });

    rzp.on("payment.failed", () => {
      if (handled) return;
      handled = true;
      setCheckingOut(false);
      setCheckoutStage("idle");
      setCartOpen(false);
      router.push(
        `/customer/orders?placed=${encodeURIComponent(orderGroupId)}`
      );
    });

    rzp.open();
  }

  async function handleCheckout(e: FormEvent) {
    e.preventDefault();
    if (cart.length === 0 || checkingOut) return;

    setCheckoutError("");

    if (customerPhone.trim().length < 7) {
      setCheckoutError("Enter a valid contact phone number for delivery.");
      return;
    }

    if (
      shipping.line1.trim().length < 3 ||
      shipping.city.trim().length < 2 ||
      shipping.state.trim().length < 2 ||
      shipping.pincode.trim().length < 4
    ) {
      setCheckoutError("Please complete all required shipping address fields.");
      return;
    }

    setCheckingOut(true);
    setCheckoutStage("creating_order");

    try {
      const res = await fetch("/api/v1/customer/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map((entry) => ({
            productId: entry.product.id,
            quantity: entry.quantity,
          })),
          paymentMethod,
          customerPhone: customerPhone.trim(),
          customerNotes: customerNotes.trim(),
          shippingAddress: {
            line1: shipping.line1.trim(),
            line2: shipping.line2.trim(),
            city: shipping.city.trim(),
            state: shipping.state.trim(),
            pincode: shipping.pincode.trim(),
          },
          shippingLatitude: shipping.latitude,
          shippingLongitude: shipping.longitude,
        }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        const firstErr = json.errors
          ? Object.values(json.errors as Record<string, string[]>).flat()[0]
          : null;
        setCheckoutError(firstErr || json.message || "Checkout failed.");
        setCheckingOut(false);
        setCheckoutStage("idle");
        return;
      }

      const orderGroupId = String(json.data.orderGroupId || "");
      setCart([]);
      setCustomerNotes("");
      setCartOpen(false);
      setCheckingOut(false);
      setCheckoutStage("idle");

      if (paymentMethod === "online" && orderGroupId) {
        setPendingPayGroupId(orderGroupId);
        return;
      }

      router.push(`/customer/orders?placed=${encodeURIComponent(orderGroupId)}`);
    } catch {
      setCheckoutError("Network error while placing order.");
      setCheckingOut(false);
      setCheckoutStage("idle");
    }
  }

  const checkoutButtonLabel =
    checkoutStage === "creating_order"
      ? "Creating Order..."
      : checkoutStage === "opening_razorpay"
      ? "Opening Razorpay..."
      : checkoutStage === "verifying_payment"
      ? "Verifying Payment..."
      : paymentMethod === "online"
      ? `Pay ₹${cartGrandTotal.toLocaleString("en-IN")} Online (${vendorGroups.length} Seller${vendorGroups.length === 1 ? "" : "s"})`
      : `Place COD Order (${vendorGroups.length} Seller${vendorGroups.length === 1 ? "" : "s"})`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            PARTS &amp; HARDWARE STORE
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Shop Verified Products
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Order genuine spare parts, paints, stabilizers, and hardware with
            GPS-matched hyperlocal delivery and automatic tax invoices.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/customer/orders"
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-zinc-950 hover:bg-[#f7ffe6]"
          >
            <Truck className="h-3.5 w-3.5 text-[#486500]" />
            My Orders
          </Link>

          <button
            type="button"
            onClick={() => {
              setCheckoutError("");
              setCartOpen(true);
            }}
            className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
          >
            <ShoppingCart className="h-4 w-4" />
            Cart
            <span className="bg-[#09090b] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#b3fc00]">
              {totalCartItems}
            </span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="grid gap-3 border border-[#09090b] bg-white p-4 sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search stabilizers, paints, filters..."
            className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />
        </div>

        <AnimatedDropdown
          options={sectorOptions}
          value={sectorId}
          onChange={setSectorId}
        />

        <div className="relative">
          <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#486500]" />
          <input
            type="text"
            value={pincode}
            onChange={(e) => setPincode(e.target.value.replace(/\s+/g, ""))}
            placeholder="Filter by seller pincode"
            className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 font-mono text-xs text-zinc-950 placeholder:font-sans placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />
        </div>
      </div>

      {/* Product Grid */}
      {loading ? (
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading marketplace catalog...
        </div>
      ) : products.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-12 text-center">
          <Package className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
          <p className="text-sm font-extrabold text-zinc-950">
            No products match your search
          </p>
          <p className="mt-1 text-xs text-zinc-600">
            Try clearing your filters. Only in-stock products from
            Admin-verified businesses appear here.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((prod) => {
            const inCart = cart.find((c) => c.product.id === prod.id);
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
                    <div className="flex h-32 items-center justify-center border-b border-zinc-200 bg-[#f5f6f2] text-zinc-400">
                      <Package className="h-10 w-10" />
                    </div>
                  )}

                  <div className="p-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#121900]">
                        {prod.sector?.name || prod.category || "General"}
                      </span>
                      <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[10px] font-bold text-[#364c00]">
                        {prod.stockQty} IN STOCK
                      </span>
                    </div>

                    <h3 className="mt-3 text-base font-extrabold text-zinc-950">
                      {prod.title}
                    </h3>

                    {prod.business && (
                      <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-zinc-600">
                        <Building2 className="h-3.5 w-3.5 text-[#486500]" />
                        {prod.business.name} · {prod.business.city}
                      </p>
                    )}

                    {prod.description && (
                      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-zinc-600">
                        {prod.description}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-2 border border-zinc-200 bg-[#f5f6f2] px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase text-zinc-700">
                      {prod.warrantyMonths > 0 && (
                        <span className="inline-flex items-center gap-1 text-[#364c00]">
                          <ShieldCheck className="h-3 w-3" />
                          {prod.warrantyMonths}M WARRANTY
                        </span>
                      )}
                      <span>
                        {prod.shippingFee > 0
                          ? `₹${prod.shippingFee} SHIPPING`
                          : "FREE SHIPPING"}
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
                        onClick={() => adjustCartQty(prod.id, -1)}
                        className="p-1 text-[#09090b] hover:bg-[#09090b] hover:text-[#b3fc00]"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="min-w-[20px] text-center font-mono text-xs font-extrabold text-[#09090b]">
                        {inCart.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={inCart.quantity >= prod.stockQty}
                        onClick={() => adjustCartQty(prod.id, 1)}
                        className="p-1 text-[#09090b] hover:bg-[#09090b] hover:text-[#b3fc00] disabled:opacity-40"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={prod.stockQty <= 0}
                      onClick={() => addToCart(prod)}
                      className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-45"
                    >
                      <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                      Add to Cart
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Multi-Vendor Cart & Smart GPS Location Checkout Drawer */}
      <AnimatePresence>
        {cartOpen && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                if (!checkingOut) setCartOpen(false);
              }}
              className="fixed inset-0 bg-zinc-950/70"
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
                    MULTI-VENDOR CHECKOUT
                  </p>
                  <h2 className="mt-0.5 text-base font-extrabold text-white">
                    Shopping Cart ({totalCartItems})
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    {vendorGroups.length > 1
                      ? `Split automatically across ${vendorGroups.length} sellers`
                      : "Pin your exact GPS location for smart nearby rider matching."}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={checkingOut}
                  onClick={() => setCartOpen(false)}
                  className="border border-zinc-700 bg-zinc-900 p-2 text-zinc-300 hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b] disabled:opacity-40"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto p-5">
                {checkingOut && checkoutStage !== "creating_order" ? (
                  <div className="flex flex-col items-center justify-center border-2 border-[#09090b] bg-[#f7ffe6] px-6 py-16 text-center">
                    <Loader2 className="h-7 w-7 animate-spin text-[#09090b]" />
                    <p className="mt-3 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b]">
                      {checkoutStage === "opening_razorpay"
                        ? "Launching Razorpay Checkout..."
                        : "Verifying Your Payment..."}
                    </p>
                    <p className="mt-1 text-xs text-zinc-600">
                      Do not close this tab while we confirm your transaction.
                    </p>
                  </div>
                ) : cart.length === 0 ? (
                  <div className="border-2 border-dashed border-[#09090b] bg-[#f5f6f2] py-16 text-center text-xs font-bold text-zinc-600">
                    Your cart is empty. Add products from the storefront to
                    check out.
                  </div>
                ) : (
                  <>
                    {/* Items grouped by vendor */}
                    <div className="space-y-4">
                      {vendorGroups.map((group) => (
                        <div
                          key={group.businessId}
                          className="border border-[#09090b] bg-[#f5f6f2] p-3.5"
                        >
                          <p className="mb-2.5 flex items-center gap-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-zinc-950">
                            <Building2 className="h-3.5 w-3.5 text-[#486500]" />
                            Seller: {group.businessName}
                          </p>
                          <div className="space-y-2">
                            {group.entries.map(({ product, quantity }) => (
                              <div
                                key={product.id}
                                className="flex items-center justify-between gap-3 border border-zinc-300 bg-white p-2.5 text-xs"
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
                                    onClick={() =>
                                      adjustCartQty(product.id, -1)
                                    }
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
                                    onClick={() => adjustCartQty(product.id, 1)}
                                    className="border border-[#09090b] bg-white p-1 hover:bg-[#b3fc00] disabled:opacity-40"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeCartItem(product.id)}
                                    className="ml-1 border border-red-600 p-1 text-red-600 hover:bg-red-50"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Checkout Form with Smart Location Picker */}
                    <form
                      id="checkout-form"
                      onSubmit={handleCheckout}
                      className="space-y-4 border-t border-zinc-200 pt-4"
                    >
                      {checkoutError && (
                        <div className="flex items-start gap-2 border border-red-600 bg-red-50 p-3 text-xs font-semibold text-red-700">
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>{checkoutError}</span>
                        </div>
                      )}

                      <AddressLocationPicker
                        value={shipping}
                        onChange={setShipping}
                        title="Shipping Address & Exact GPS Pin"
                      />

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                            Delivery Phone Number *
                          </label>
                          <div className="relative">
                            <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                            <input
                              type="tel"
                              required
                              value={customerPhone}
                              onChange={(e) => setCustomerPhone(e.target.value)}
                              placeholder="10-digit mobile number"
                              className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 font-mono text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                            Delivery Notes (Optional)
                          </label>
                          <input
                            type="text"
                            value={customerNotes}
                            onChange={(e) => setCustomerNotes(e.target.value)}
                            placeholder="Gate code, call on arrival..."
                            className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                          />
                        </div>
                      </div>

                      <div>
                        <p className="mb-2 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                          Payment Method
                        </p>
                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => setPaymentMethod("cod")}
                            className={`flex items-center gap-2.5 border p-3 text-left text-xs transition-colors ${
                              paymentMethod === "cod"
                                ? "border-2 border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                                : "border-zinc-300 bg-white text-zinc-700 hover:border-[#09090b]"
                            }`}
                          >
                            <Banknote className="h-4 w-4 shrink-0" />
                            <div>
                              <p className="font-extrabold">Cash on Delivery</p>
                              <p className="text-[10px] opacity-80">
                                Pay rider on OTP handoff
                              </p>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => setPaymentMethod("online")}
                            className={`flex items-center gap-2.5 border p-3 text-left text-xs transition-colors ${
                              paymentMethod === "online"
                                ? "border-2 border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                                : "border-zinc-300 bg-white text-zinc-700 hover:border-[#09090b]"
                            }`}
                          >
                            <CreditCard className="h-4 w-4 shrink-0" />
                            <div>
                              <p className="font-extrabold">Pay Online</p>
                              <p className="text-[10px] opacity-80">
                                UPI, Card &amp; NetBanking (Razorpay)
                              </p>
                            </div>
                          </button>
                        </div>
                      </div>
                    </form>
                  </>
                )}
              </div>

              {cart.length > 0 && (
                <div className="border-t-2 border-[#b3fc00] bg-[#09090b] p-5 text-white">
                  <div className="space-y-1.5 font-mono text-xs">
                    <div className="flex justify-between text-zinc-400">
                      <span>Subtotal</span>
                      <span>
                        ₹
                        {cartSubtotal.toLocaleString("en-IN", {
                          minimumFractionDigits: 2,
                        })}
                      </span>
                    </div>
                    <div className="flex justify-between text-zinc-400">
                      <span>Estimated GST</span>
                      <span>
                        ₹
                        {cartTax.toLocaleString("en-IN", {
                          minimumFractionDigits: 2,
                        })}
                      </span>
                    </div>
                    <div className="flex justify-between text-zinc-400">
                      <span>Shipping</span>
                      <span>
                        {cartShipping > 0
                          ? `₹${cartShipping.toLocaleString("en-IN")}`
                          : "FREE"}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-zinc-800 pt-2.5 text-base font-extrabold text-[#b3fc00]">
                      <span>TOTAL PAYABLE</span>
                      <span>
                        ₹
                        {cartGrandTotal.toLocaleString("en-IN", {
                          minimumFractionDigits: 2,
                        })}
                      </span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    form="checkout-form"
                    disabled={checkingOut}
                    className="mt-4 flex w-full items-center justify-center gap-2 border border-[#b3fc00] bg-[#b3fc00] px-4 py-3 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                  >
                    {checkingOut ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : paymentMethod === "online" ? (
                      <CreditCard className="h-4 w-4" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    {checkoutButtonLabel}
                  </button>
                </div>
              )}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
      <CustomRazorpayModal
        open={Boolean(pendingPayGroupId)}
        targetType="order_group"
        orderGroupId={pendingPayGroupId || undefined}
        onClose={() => {
          const gid = pendingPayGroupId;
          setPendingPayGroupId(null);
          if (gid) {
            router.push(`/customer/orders?placed=${encodeURIComponent(gid)}`);
          }
        }}
      />

    </div>
  );
}
