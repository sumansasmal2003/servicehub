"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Bike,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Loader2,
  MapPin,
  Package,
  PackageCheck,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";
import { RazorpayPayButton } from "@/components/payments/RazorpayPayButton";
import { WarrantyBadge } from "@/components/warranty/WarrantyBadge";
import {
  WarrantyClaimModal,
  type WarrantyClaimTarget,
} from "@/components/warranty/WarrantyClaimModal";
import type { WarrantyStatus } from "@/lib/warranty-utils";

interface OrderLineItem {
  productId?: string;
  title: string;
  sku?: string;
  unit?: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  taxAmount: number;
  lineTotal: number;
  warrantyMonths?: number;
  warranty?: WarrantyStatus | null;
  warrantyClaim?: {
    id: string;
    claimNumber: string;
    status: string;
    replacementTrackingRef?: string;
  } | null;
}

interface CustomerOrder {
  id: string;
  orderGroupId: string;
  orderNumber: string;
  items: OrderLineItem[];
  shippingAddress: {
    line1: string;
    line2?: string;
    city: string;
    state: string;
    pincode: string;
  };
  pricing: {
    subtotal: number;
    taxTotal: number;
    shippingFee: number;
    grandTotal: number;
  };
  paymentMethod: "cod" | "online";
  paymentStatus: "unpaid" | "paid" | "refunded";
  fulfillmentStatus:
    | "pending"
    | "confirmed"
    | "packed"
    | "shipped"
    | "delivered"
    | "cancelled";
  deliveryStatus?:
    | "unassigned"
    | "assigned"
    | "accepted"
    | "picked_up"
    | "out_for_delivery"
    | "delivered";
  deliveryDistanceKm?: number;
  deliveryOtp?: string;
  deliveryPartner?: {
    name: string;
    phone: string;
  } | null;
  trackingNumber?: string;
  courierName?: string;
  cancellationReason?: string;
  pickedUpAt?: string | null;
  outForDeliveryAt?: string | null;
  deliveredAt?: string | null;
  createdAt: string;
  business: {
    name: string;
    contactPhone: string;
  };
  invoice: {
    id: string;
    invoiceNumber: string;
    status: string;
  } | null;
}

interface ExistingOrderReview {
  id: string;
  sourceId: string;
  businessRating: number;
  tags: string[];
  comment: string;
  businessReply?: string;
}

const FILTER_OPTIONS: DropdownOption[] = [
  { value: "all", label: "All Orders" },
  { value: "active", label: "Active & In Transit" },
  { value: "out_for_delivery", label: "Out for Delivery" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
];

const ORDER_REVIEW_TAGS = [
  "Fast Delivery",
  "Well Packaged",
  "Genuine Product",
  "Polite Rider",
  "Great Value",
  "Accurate Description",
];

const DELIVERY_STEPS = [
  { key: "placed", label: "Order Placed" },
  { key: "prepared", label: "Confirmed / Packed" },
  { key: "assigned", label: "Rider Assigned" },
  { key: "out", label: "Out for Delivery" },
  { key: "delivered", label: "Delivered" },
] as const;

function computeProgressStep(order: CustomerOrder): number {
  if (
    order.fulfillmentStatus === "delivered" ||
    order.deliveryStatus === "delivered"
  ) {
    return 4;
  }
  if (order.deliveryStatus === "out_for_delivery") return 3;
  if (
    order.deliveryStatus === "picked_up" ||
    order.deliveryStatus === "accepted" ||
    order.deliveryStatus === "assigned" ||
    order.fulfillmentStatus === "shipped"
  ) {
    return 2;
  }
  if (
    order.fulfillmentStatus === "confirmed" ||
    order.fulfillmentStatus === "packed"
  ) {
    return 1;
  }
  return 0;
}

function getDeliveryStageBadge(order: CustomerOrder): {
  label: string;
  className: string;
} {
  if (order.fulfillmentStatus === "cancelled") {
    return {
      label: "Cancelled",
      className: "border-red-600 bg-red-50 text-red-700",
    };
  }
  if (
    order.fulfillmentStatus === "delivered" ||
    order.deliveryStatus === "delivered"
  ) {
    return {
      label: "Delivered",
      className: "border-[#09090b] bg-[#b3fc00] text-[#09090b]",
    };
  }
  if (order.deliveryStatus === "out_for_delivery") {
    return {
      label: "Out for Delivery",
      className: "border-[#09090b] bg-[#09090b] text-[#b3fc00]",
    };
  }
  if (order.deliveryStatus === "picked_up") {
    return {
      label: "Picked Up by Rider",
      className: "border-[#09090b] bg-[#09090b] text-[#b3fc00]",
    };
  }
  if (
    order.deliveryStatus === "assigned" ||
    order.deliveryStatus === "accepted"
  ) {
    return {
      label:
        order.deliveryStatus === "accepted"
          ? "Rider Headed to Store"
          : "Rider Assigned",
      className: "border-[#09090b] bg-[#f7ffe6] text-[#121900]",
    };
  }
  if (order.fulfillmentStatus === "shipped") {
    return {
      label: "Shipped",
      className: "border-[#09090b] bg-[#09090b] text-[#b3fc00]",
    };
  }
  if (order.fulfillmentStatus === "packed") {
    return {
      label: "Packed & Ready",
      className: "border-[#09090b] bg-[#f7ffe6] text-[#121900]",
    };
  }
  if (order.fulfillmentStatus === "confirmed") {
    return {
      label: "Confirmed",
      className: "border-[#09090b] bg-[#f7ffe6] text-[#121900]",
    };
  }
  return {
    label: "Pending Confirmation",
    className: "border-amber-600 bg-amber-50 text-amber-900",
  };
}

function getPaymentBadge(order: CustomerOrder): {
  label: string;
  className: string;
} {
  if (order.paymentStatus === "refunded") {
    return {
      label: "Refunded",
      className: "border-zinc-400 bg-zinc-200 text-zinc-700",
    };
  }
  if (order.paymentMethod === "online") {
    return order.paymentStatus === "paid"
      ? {
          label: "Paid Online",
          className: "border-[#09090b] bg-[#f7ffe6] text-[#121900]",
        }
      : {
          label: "Online · Payment Pending",
          className: "border-amber-600 bg-amber-50 text-amber-900",
        };
  }
  return order.paymentStatus === "paid"
    ? {
        label: "COD · Paid",
        className: "border-[#09090b] bg-[#f7ffe6] text-[#121900]",
      }
    : {
        label: "Cash on Delivery",
        className: "border-zinc-300 bg-white text-zinc-700",
      };
}

function CustomerOrdersContent() {
  const searchParams = useSearchParams();
  const placedGroupId = searchParams.get("placed") || "";

  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [reviewsByOrder, setReviewsByOrder] = useState<
    Record<string, ExistingOrderReview>
  >({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(
    placedGroupId
      ? `Order group ${placedGroupId} placed successfully! Complete any pending online payment or keep your 4-digit Delivery OTP handy below.`
      : ""
  );

  // OTP visibility & copy feedback per order
  const [hiddenOtpMap, setHiddenOtpMap] = useState<Record<string, boolean>>({});
  const [copiedOtpOrderId, setCopiedOtpOrderId] = useState<string | null>(null);

  // Review Modal State
  const [reviewOrder, setReviewOrder] = useState<CustomerOrder | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTags, setReviewTags] = useState<string[]>([]);
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState("");

  // Product Warranty Claim Modal State
  const [warrantyTarget, setWarrantyTarget] =
    useState<WarrantyClaimTarget | null>(null);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);

    try {
      const [ordersRes, reviewsRes] = await Promise.all([
        fetch("/api/v1/customer/orders", { cache: "no-store" }),
        fetch("/api/v1/customer/reviews", { cache: "no-store" }),
      ]);

      const [ordersJson, reviewsJson] = await Promise.all([
        ordersRes.json(),
        reviewsRes.json(),
      ]);

      if (!ordersRes.ok || !ordersJson.success) {
        if (!silent) {
          setError(ordersJson.message || "Failed to load your orders.");
        }
        return;
      }

      setOrders(
        Array.isArray(ordersJson.data?.orders) ? ordersJson.data.orders : []
      );
      setError("");

      if (reviewsRes.ok && reviewsJson.success) {
        const map: Record<string, ExistingOrderReview> = {};
        for (const rev of reviewsJson.data?.reviews ?? []) {
          if (rev.sourceType === "order") {
            map[rev.sourceId] = rev;
          }
        }
        setReviewsByOrder(map);
      }
    } catch {
      if (!silent) setError("Network error while loading your orders.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  // Live 30s background polling whenever the customer has an active order
  const hasActiveOrders = useMemo(
    () =>
      orders.some(
        (o) =>
          o.fulfillmentStatus !== "delivered" &&
          o.fulfillmentStatus !== "cancelled"
      ),
    [orders]
  );

  useEffect(() => {
    if (!hasActiveOrders) return;
    const timer = setInterval(() => {
      loadData(true);
    }, 30000);
    return () => clearInterval(timer);
  }, [hasActiveOrders, loadData]);

  const kpis = useMemo(() => {
    const active = orders.filter(
      (o) =>
        o.fulfillmentStatus !== "delivered" &&
        o.fulfillmentStatus !== "cancelled"
    ).length;
    const outForDelivery = orders.filter(
      (o) => o.deliveryStatus === "out_for_delivery"
    ).length;
    const delivered = orders.filter(
      (o) => o.fulfillmentStatus === "delivered"
    ).length;
    const totalSpent = orders
      .filter((o) => o.fulfillmentStatus !== "cancelled")
      .reduce((sum, o) => sum + (o.pricing?.grandTotal || 0), 0);

    return { active, outForDelivery, delivered, totalSpent };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (
        statusFilter === "active" &&
        (o.fulfillmentStatus === "delivered" ||
          o.fulfillmentStatus === "cancelled")
      ) {
        return false;
      }
      if (
        statusFilter === "out_for_delivery" &&
        o.deliveryStatus !== "out_for_delivery"
      ) {
        return false;
      }
      if (statusFilter === "delivered" && o.fulfillmentStatus !== "delivered") {
        return false;
      }
      if (statusFilter === "cancelled" && o.fulfillmentStatus !== "cancelled") {
        return false;
      }

      if (!q) return true;
      const haystack = [
        o.orderNumber,
        o.business.name,
        o.deliveryPartner?.name ?? "",
        o.shippingAddress.city,
        o.shippingAddress.pincode,
        ...o.items.map((i) => i.title),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [orders, statusFilter, searchQuery]);

  function handleCopyOtp(orderId: string, otp: string) {
    if (typeof navigator === "undefined" || !otp) return;
    navigator.clipboard.writeText(otp).then(() => {
      setCopiedOtpOrderId(orderId);
      setTimeout(() => setCopiedOtpOrderId(null), 2000);
    });
  }

  function openReviewModal(order: CustomerOrder) {
    setReviewOrder(order);
    setReviewRating(5);
    setReviewTags([]);
    setReviewComment("");
    setReviewError("");
  }

  function toggleReviewTag(tag: string) {
    setReviewTags((prev) =>
      prev.includes(tag)
        ? prev.filter((t) => t !== tag)
        : prev.length < 6
        ? [...prev, tag]
        : prev
    );
  }

  async function handleSubmitReview(e: FormEvent) {
    e.preventDefault();
    if (!reviewOrder) return;
    setReviewError("");
    setSubmittingReview(true);

    try {
      const res = await fetch("/api/v1/customer/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceType: "order",
          sourceId: reviewOrder.id,
          businessRating: reviewRating,
          tags: reviewTags,
          comment: reviewComment.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setReviewError(json.message || "Could not publish your review.");
        return;
      }

      setNotice(
        json.data?.message ||
          `Thank you for reviewing order ${reviewOrder.orderNumber}!`
      );
      setReviewOrder(null);
      await loadData(true);
    } catch {
      setReviewError("Network error while submitting review.");
    } finally {
      setSubmittingReview(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            LIVE ORDER TRACKING
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            My Product Orders &amp; Delivery Tracking
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Complete prepaid payments, track real-time delivery status, claim
            active product warranties, and access your 4-digit Delivery OTP.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadData(true)}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-zinc-950 hover:bg-[#f7ffe6] disabled:opacity-55"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            Refresh Status
          </button>

          <Link
            href="/customer/products"
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            Shop Products
          </Link>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Active Orders
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {kpis.active}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {hasActiveOrders ? "Auto-updating every 30s" : "All caught up"}
          </p>
        </div>

        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Out for Delivery
            </p>
            <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
              <Bike className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-[#b3fc00]">
            {kpis.outForDelivery}
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            Keep your 4-digit OTP handy
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Delivered
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f7ffe6] text-[#364c00]">
              <PackageCheck className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {kpis.delivered}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Completed orders</p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Total Ordered
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
              <Package className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            ₹{kpis.totalSpent.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {orders.length} total order{orders.length === 1 ? "" : "s"}
          </p>
        </div>
      </div>

      {/* Feedback Banners */}
      {error && (
        <div className="flex items-start justify-between gap-2.5 border border-red-600 bg-red-50 p-3.5 text-xs font-semibold text-red-700">
          <span className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </span>
          <button
            type="button"
            onClick={() => setError("")}
            className="text-red-600 hover:text-red-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {notice && (
        <div className="flex items-start justify-between gap-2.5 border border-[#09090b] bg-[#f7ffe6] p-3.5 text-xs font-semibold text-[#121900]">
          <span className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#486500]" />
            <span>{notice}</span>
          </span>
          <button
            type="button"
            onClick={() => setNotice("")}
            className="text-[#364c00] hover:text-[#09090b]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Search & Filter Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#09090b] bg-white p-4">
        <div className="relative min-w-[240px] flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search order #, seller, product, or rider..."
            className="w-full border border-zinc-300 bg-white py-2.5 pl-10 pr-4 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />
        </div>

        <div className="w-56">
          <AnimatedDropdown
            options={FILTER_OPTIONS}
            value={statusFilter}
            onChange={setStatusFilter}
          />
        </div>
      </div>

      {/* Orders List */}
      {loading ? (
        <div className="flex items-center justify-center py-24 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading your orders...
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-14 text-center">
          <ShoppingBag className="mx-auto h-9 w-9 text-zinc-400" />
          <p className="mt-3 text-sm font-extrabold text-zinc-950">
            {orders.length === 0
              ? "You haven't placed any product orders yet"
              : "No orders match your current filter"}
          </p>
          <p className="mt-1 text-xs text-zinc-600">
            {orders.length === 0
              ? "Browse verified local sellers and get fast hyperlocal doorstep delivery."
              : "Switch back to All Orders or clear the search box."}
          </p>
          {orders.length === 0 ? (
            <Link
              href="/customer/products"
              className="mt-4 inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 font-mono text-xs font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
            >
              Browse Marketplace
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => {
                setStatusFilter("all");
                setSearchQuery("");
              }}
              className="mt-4 border border-[#09090b] bg-white px-4 py-2 font-mono text-xs font-bold uppercase text-zinc-900 hover:bg-[#f7ffe6]"
            >
              Show All Orders
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {filteredOrders.map((order) => {
            const isCancelled = order.fulfillmentStatus === "cancelled";
            const isDelivered =
              order.fulfillmentStatus === "delivered" ||
              order.deliveryStatus === "delivered";
            const isActive = !isCancelled && !isDelivered;
            const stageBadge = getDeliveryStageBadge(order);
            const paymentBadge = getPaymentBadge(order);
            const currentStep = computeProgressStep(order);
            const existingReview = reviewsByOrder[order.id] ?? null;
            const isOtpHidden = Boolean(hiddenOtpMap[order.id]);

            const isOnlinePending =
              isActive &&
              order.paymentMethod === "online" &&
              order.paymentStatus === "unpaid";

            const canConvertCodToPrepaid =
              isActive &&
              order.paymentMethod === "cod" &&
              order.paymentStatus === "unpaid" &&
              order.pricing.grandTotal > 0;

            return (
              <div
                key={order.id}
                className="overflow-hidden border border-[#09090b] bg-white transition-shadow hover:shadow-[4px_4px_0px_#09090b]"
              >
                {/* Order Header */}
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#09090b] bg-[#f5f6f2] px-5 py-4 sm:px-6">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="border border-zinc-300 bg-white px-2.5 py-0.5 font-mono text-sm font-extrabold text-zinc-950">
                        {order.orderNumber}
                      </span>
                      <span
                        className={`border px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase ${stageBadge.className}`}
                      >
                        {stageBadge.label}
                      </span>
                      <span
                        className={`border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${paymentBadge.className}`}
                      >
                        {paymentBadge.label}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-zinc-600">
                      <span className="inline-flex items-center gap-1 font-extrabold text-zinc-950">
                        <Store className="h-3.5 w-3.5 text-[#486500]" />
                        {order.business.name}
                      </span>
                      {order.business.contactPhone && (
                        <a
                          href={`tel:${order.business.contactPhone}`}
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-700 hover:text-[#09090b]"
                        >
                          <Phone className="h-3 w-3 text-[#486500]" />
                          {order.business.contactPhone}
                        </a>
                      )}
                      <span className="font-mono text-[11px] text-zinc-500">
                        {new Date(order.createdAt).toLocaleString("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {canConvertCodToPrepaid && (
                      <RazorpayPayButton
                        targetType="order"
                        targetId={order.id}
                        label="Pay Online Now"
                        onSuccess={(info) => {
                          setNotice(info.message);
                          setError("");
                          loadData(true);
                        }}
                        onError={(msg) => setError(msg)}
                      />
                    )}

                    {order.invoice && (
                      <a
                        href={`/api/v1/documents/invoice/${order.invoice.id}/pdf`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2 font-mono text-[11px] font-bold uppercase text-zinc-950 hover:bg-[#b3fc00]"
                      >
                        <FileText className="h-3.5 w-3.5 text-[#486500]" />
                        Invoice PDF
                      </a>
                    )}
                    <div className="border border-[#09090b] bg-[#09090b] px-4 py-1.5 text-right text-white">
                      <p className="font-mono text-[9px] font-bold uppercase tracking-wider text-zinc-400">
                        Total
                      </p>
                      <p className="font-mono text-sm font-extrabold text-[#b3fc00]">
                        ₹{order.pricing.grandTotal.toLocaleString("en-IN")}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Body */}
                <div className="space-y-5 p-5 sm:p-6">
                  {/* Pending Prepaid Online Checkout Banner */}
                  {isOnlinePending && (
                    <div className="flex flex-wrap items-center justify-between gap-4 border-2 border-[#09090b] bg-[#09090b] p-4 text-white shadow-[4px_4px_0px_#b3fc00]">
                      <div className="flex items-start gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center bg-[#b3fc00] text-[#09090b]">
                          <CreditCard className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#b3fc00]">
                            Prepaid Checkout Pending
                          </p>
                          <p className="mt-0.5 text-xs text-zinc-200">
                            Complete your online payment of{" "}
                            <strong className="font-mono text-white">
                              ₹{order.pricing.grandTotal.toLocaleString("en-IN")}
                            </strong>{" "}
                            via UPI, Card, or NetBanking to confirm this order
                            for dispatch.
                          </p>
                        </div>
                      </div>

                      <RazorpayPayButton
                        targetType="order"
                        targetId={order.id}
                        label={`Complete Payment · ₹${order.pricing.grandTotal.toLocaleString("en-IN")}`}
                        onSuccess={(info) => {
                          setNotice(info.message);
                          setError("");
                          loadData(true);
                        }}
                        onError={(msg) => setError(msg)}
                      />
                    </div>
                  )}

                  {/* Live Delivery Timeline (non-cancelled) */}
                  {!isCancelled ? (
                    <div className="grid grid-cols-5 gap-2">
                      {DELIVERY_STEPS.map((step, idx) => {
                        const completed = idx <= currentStep;
                        const activeNow = idx === currentStep && !isDelivered;
                        return (
                          <div key={step.key} className="space-y-1.5">
                            <div
                              className={`h-2 border border-[#09090b] ${
                                completed
                                  ? activeNow
                                    ? "bg-[#b3fc00]"
                                    : "bg-[#09090b]"
                                  : "border-zinc-300 bg-zinc-100"
                              }`}
                            />
                            <p
                              className={`font-mono text-[9px] font-extrabold uppercase leading-tight sm:text-[10px] ${
                                completed ? "text-zinc-950" : "text-zinc-400"
                              }`}
                            >
                              {step.label}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex items-start gap-2.5 border border-red-600 bg-red-50 p-3.5 text-xs text-red-700">
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <div>
                        <p className="font-extrabold uppercase">
                          Order Cancelled
                        </p>
                        {order.cancellationReason && (
                          <p className="mt-0.5">{order.cancellationReason}</p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Hyperlocal Delivery Partner + 4-Digit Delivery OTP Card */}
                  {isActive && (order.deliveryPartner || order.deliveryOtp) && (
                    <div className="grid gap-4 border-2 border-[#09090b] bg-[#f7ffe6] p-4 lg:grid-cols-12">
                      {/* Rider Info */}
                      <div className="flex flex-col justify-between space-y-2.5 lg:col-span-7">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-9 w-9 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
                            <Bike className="h-4 w-4" />
                          </span>
                          <div>
                            <p className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#364c00]">
                              Hyperlocal Delivery Status
                            </p>
                            <p className="text-sm font-extrabold text-zinc-950">
                              {order.deliveryPartner
                                ? order.deliveryPartner.name
                                : "Awaiting Nearby Rider Assignment"}
                            </p>
                          </div>
                        </div>

                        {order.deliveryPartner ? (
                          <div className="flex flex-wrap items-center gap-2.5 text-xs">
                            {order.deliveryPartner.phone && (
                              <a
                                href={`tel:${order.deliveryPartner.phone}`}
                                className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-extrabold text-[#09090b] hover:bg-[#b3fc00]"
                              >
                                <Phone className="h-3.5 w-3.5 text-[#486500]" />
                                Call Rider ({order.deliveryPartner.phone})
                              </a>
                            )}
                            {order.deliveryDistanceKm &&
                            order.deliveryDistanceKm > 0 ? (
                              <span className="border border-zinc-300 bg-white px-2.5 py-1 font-mono text-[11px] font-bold text-zinc-800">
                                Route ~{order.deliveryDistanceKm} km
                              </span>
                            ) : null}
                            {order.outForDeliveryAt && (
                              <span className="font-mono text-[11px] font-bold text-[#364c00]">
                                Out since{" "}
                                {new Date(
                                  order.outForDeliveryAt
                                ).toLocaleTimeString("en-IN", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            )}
                          </div>
                        ) : (
                          <p className="text-xs text-zinc-700">
                            {order.business.name} is preparing your items and
                            matching the closest available rider for pincode{" "}
                            <strong className="font-mono text-zinc-950">
                              {order.shippingAddress.pincode}
                            </strong>
                            .
                          </p>
                        )}
                      </div>

                      {/* Obsidian 4-Digit Delivery OTP Box */}
                      {order.deliveryOtp && (
                        <div className="flex flex-col justify-between border-2 border-[#09090b] bg-[#09090b] p-3.5 text-white lg:col-span-5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#b3fc00]">
                              <KeyRound className="h-3.5 w-3.5" />
                              Delivery OTP
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setHiddenOtpMap((prev) => ({
                                    ...prev,
                                    [order.id]: !prev[order.id],
                                  }))
                                }
                                aria-label={
                                  isOtpHidden ? "Show OTP" : "Hide OTP"
                                }
                                className="border border-zinc-700 bg-zinc-900 p-1 text-zinc-300 hover:border-[#b3fc00] hover:text-[#b3fc00]"
                              >
                                {isOtpHidden ? (
                                  <Eye className="h-3.5 w-3.5" />
                                ) : (
                                  <EyeOff className="h-3.5 w-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyOtp(order.id, order.deliveryOtp!)
                                }
                                className="inline-flex items-center gap-1 border border-[#b3fc00] bg-[#b3fc00] px-2 py-1 font-mono text-[10px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                              >
                                {copiedOtpOrderId === order.id ? (
                                  <>
                                    <Check className="h-3 w-3" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    Copy
                                  </>
                                )}
                              </button>
                            </div>
                          </div>

                          <div className="my-2 flex items-center justify-center border border-zinc-800 bg-zinc-950 py-2.5">
                            <span className="font-mono text-2xl font-black tracking-[0.45em] text-[#b3fc00]">
                              {isOtpHidden ? "••••" : order.deliveryOtp}
                            </span>
                          </div>

                          <p className="flex items-center gap-1.5 text-[10px] font-medium text-zinc-300">
                            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#b3fc00]" />
                            Share only when your package arrives
                            {order.paymentMethod === "cod" &&
                            order.paymentStatus !== "paid"
                              ? ` & pay ₹${order.pricing.grandTotal.toLocaleString("en-IN")} COD.`
                              : "."}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* External Courier Tracking Info */}
                  {!order.deliveryPartner &&
                    (order.courierName || order.trackingNumber) && (
                      <div className="flex flex-wrap items-center gap-3 border border-[#09090b] bg-[#f7ffe6] px-4 py-2.5 text-xs text-[#121900]">
                        <Truck className="h-4 w-4 text-[#486500]" />
                        <span>
                          Shipped via{" "}
                          <strong>{order.courierName || "Courier"}</strong>
                        </span>
                        {order.trackingNumber && (
                          <span className="font-mono">
                            Tracking ID: <strong>{order.trackingNumber}</strong>
                          </span>
                        )}
                      </div>
                    )}

                  {/* Items & Shipping Address */}
                  <div className="grid gap-4 lg:grid-cols-12">
                    <div className="border border-zinc-300 bg-[#f5f6f2] p-4 text-xs lg:col-span-7">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                        Order Items ({order.items.length})
                      </p>
                      <div className="mt-2 divide-y divide-zinc-200">
                        {order.items.map((item, idx) => (
                          <div
                            key={`${order.id}-line-${idx}`}
                            className="space-y-1.5 py-2.5"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className="truncate font-bold text-zinc-950">
                                  {item.title}
                                </p>
                                <p className="font-mono text-[11px] text-zinc-600">
                                  {item.quantity} × ₹
                                  {item.unitPrice.toLocaleString("en-IN")}
                                  {item.taxRate > 0
                                    ? ` (+${item.taxRate}% GST)`
                                    : ""}
                                </p>
                              </div>
                              <span className="shrink-0 font-mono font-extrabold text-zinc-950">
                                ₹{item.lineTotal.toLocaleString("en-IN")}
                              </span>
                            </div>

                            {isDelivered && item.warranty?.hasWarranty && (
                              <div className="space-y-1 pt-0.5">
                                <WarrantyBadge
                                  compact
                                  warranty={item.warranty}
                                  existingClaim={item.warrantyClaim}
                                  claimLabel="Claim Replacement"
                                  onClaimClick={() =>
                                    setWarrantyTarget({
                                      sourceType: "order",
                                      sourceId: order.id,
                                      sourceReference: order.orderNumber,
                                      productId: item.productId || undefined,
                                      itemTitle: item.title,
                                      periodLabel: item.warranty!.periodLabel,
                                      remainingDays:
                                        item.warranty!.remainingDays,
                                    })
                                  }
                                />
                                {item.warrantyClaim?.replacementTrackingRef && (
                                  <p className="font-mono text-[10px] font-bold text-[#364c00]">
                                    Replacement Tracking:{" "}
                                    {item.warrantyClaim.replacementTrackingRef}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                      <div className="mt-2.5 flex flex-wrap justify-between gap-2 border-t border-zinc-300 pt-2 font-mono text-[11px] text-zinc-600">
                        <span>
                          Subtotal ₹
                          {order.pricing.subtotal.toLocaleString("en-IN")} · Tax
                          ₹{order.pricing.taxTotal.toLocaleString("en-IN")} ·
                          Ship ₹
                          {order.pricing.shippingFee.toLocaleString("en-IN")}
                        </span>
                        <span className="font-extrabold text-zinc-950">
                          Total: ₹
                          {order.pricing.grandTotal.toLocaleString("en-IN")}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col justify-between border border-zinc-300 bg-[#f5f6f2] p-4 text-xs lg:col-span-5">
                      <div>
                        <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                          Delivery Address
                        </p>
                        <p className="mt-2 flex items-start gap-1.5 text-zinc-800">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#486500]" />
                          <span>
                            {order.shippingAddress.line1}
                            {order.shippingAddress.line2
                              ? `, ${order.shippingAddress.line2}`
                              : ""}
                            , {order.shippingAddress.city},{" "}
                            {order.shippingAddress.state} —{" "}
                            <strong className="font-mono text-zinc-950">
                              {order.shippingAddress.pincode}
                            </strong>
                          </span>
                        </p>
                      </div>

                      {isDelivered && (
                        <div className="mt-4 border-t border-zinc-300 pt-3">
                          {order.deliveredAt && (
                            <p className="mb-2 font-mono text-[11px] font-bold text-[#364c00]">
                              Delivered{" "}
                              {new Date(order.deliveredAt).toLocaleString(
                                "en-IN",
                                { dateStyle: "medium", timeStyle: "short" }
                              )}
                            </p>
                          )}

                          {existingReview ? (
                            <div className="border border-[#09090b] bg-white p-3">
                              <div className="flex items-center gap-1">
                                {[1, 2, 3, 4, 5].map((s) => (
                                  <Star
                                    key={s}
                                    className={`h-3.5 w-3.5 ${
                                      s <= existingReview.businessRating
                                        ? "fill-amber-400 text-amber-500"
                                        : "text-zinc-300"
                                    }`}
                                  />
                                ))}
                                <span className="ml-1 font-mono text-[11px] font-extrabold text-zinc-950">
                                  Your Review ({existingReview.businessRating}
                                  /5)
                                </span>
                              </div>
                              {existingReview.comment && (
                                <p className="mt-1.5 text-[11px] text-zinc-700">
                                  &ldquo;{existingReview.comment}&rdquo;
                                </p>
                              )}
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openReviewModal(order)}
                              className="inline-flex w-full items-center justify-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                            >
                              <Star className="h-3.5 w-3.5" />
                              Rate &amp; Review Order
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Product Warranty Claim Modal */}
      <WarrantyClaimModal
        target={warrantyTarget}
        onClose={() => setWarrantyTarget(null)}
        onSubmitted={(msg) => {
          setNotice(msg);
          setError("");
          loadData(true);
        }}
      />

      {/* Order Review Modal */}
      <AnimatePresence>
        {reviewOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setReviewOrder(null)}
              className="fixed inset-0 bg-zinc-950/75"
            />

            <motion.form
              initial={{ opacity: 0, scale: 0.98, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 10 }}
              onSubmit={handleSubmitReview}
              className="relative z-10 w-full max-w-md overflow-hidden border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#b3fc00]"
            >
              <div className="flex items-start justify-between gap-3 border-b-2 border-[#b3fc00] bg-[#09090b] px-6 py-4 text-white">
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#b3fc00]">
                    ORDER REVIEW · {reviewOrder.orderNumber}
                  </p>
                  <h2 className="mt-1 text-base font-extrabold text-white">
                    How was {reviewOrder.business.name}?
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewOrder(null)}
                  className="border border-zinc-700 bg-zinc-900 p-1.5 text-zinc-300 hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-5 p-6">
                {reviewError && (
                  <div className="flex items-start gap-2 border border-red-600 bg-red-50 p-3 text-xs font-semibold text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{reviewError}</span>
                  </div>
                )}

                <div>
                  <p className="mb-2 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                    Overall Rating *
                  </p>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setReviewRating(star)}
                        aria-label={`Rate ${star} stars`}
                        className="p-1 transition-transform hover:scale-110"
                      >
                        <Star
                          className={`h-7 w-7 ${
                            star <= reviewRating
                              ? "fill-amber-400 text-amber-500"
                              : "text-zinc-300"
                          }`}
                        />
                      </button>
                    ))}
                    <span className="ml-2 font-mono text-sm font-extrabold text-zinc-950">
                      {reviewRating}.0 / 5
                    </span>
                  </div>
                </div>

                <div>
                  <p className="mb-2 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                    Quick Highlights (Optional)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {ORDER_REVIEW_TAGS.map((tag) => {
                      const active = reviewTags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => toggleReviewTag(tag)}
                          className={`border px-3 py-1 font-mono text-[10px] font-bold uppercase transition-colors ${
                            active
                              ? "border-[#09090b] bg-[#b3fc00] font-extrabold text-[#09090b]"
                              : "border-zinc-300 bg-white text-zinc-700 hover:border-[#09090b]"
                          }`}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                    Written Feedback (Optional)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={1000}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Share how packaging, product quality, and delivery went..."
                    className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-zinc-200 bg-[#f5f6f2] px-6 py-4">
                <button
                  type="button"
                  onClick={() => setReviewOrder(null)}
                  className="border border-[#09090b] bg-white px-4 py-2 text-xs font-bold uppercase tracking-wider text-zinc-900 hover:bg-zinc-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-5 py-2 text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                >
                  {submittingReview && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  Publish Review
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function CustomerOrdersPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-24 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading your orders...
        </div>
      }
    >
      <CustomerOrdersContent />
    </Suspense>
  );
}
