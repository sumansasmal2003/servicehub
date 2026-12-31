"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Box,
  CheckCircle2,
  Edit3,
  FileText,
  IndianRupee,
  Loader2,
  MapPin,
  Package,
  PackageCheck,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";
import { SmartOrderDispatchModal } from "@/components/business/SmartOrderDispatchModal";
import {
  OrderDeliveryStrip,
  type OrderDeliveryInfo,
} from "@/components/business/OrderDeliveryStrip";

interface ProductItem {
  id: string;
  title: string;
  description: string;
  category: string;
  sku: string;
  unit: string;
  price: number;
  taxRate: number;
  shippingFee: number;
  stockQty: number;
  totalSold: number;
  imageUrl: string;
  isActive: boolean;
  createdAt: string;
}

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
}

interface BusinessOrderItem extends OrderDeliveryInfo {
  orderGroupId: string;
  items: OrderLineItem[];
  shippingAddress: {
    line1: string;
    line2?: string;
    city: string;
    state: string;
    pincode: string;
  };
  hasShippingLocation?: boolean;
  customerPhone: string;
  customerNotes: string;
  pricing: {
    subtotal: number;
    taxTotal: number;
    shippingFee: number;
    grandTotal: number;
    platformCommissionRate: number;
    platformCommissionAmount: number;
    businessNetAmount: number;
  };
  paymentMethod: "cod" | "online";
  paymentStatus: "unpaid" | "paid" | "refunded";
  courierName: string;
  trackingNumber: string;
  cancellationReason: string;
  pickedUpAt?: string | null;
  outForDeliveryAt?: string | null;
  deliveredAt?: string | null;
  createdAt: string;
  customer: {
    name: string;
    email: string;
    phone: string;
  };
  invoice: {
    id: string;
    invoiceNumber: string;
    status: string;
  } | null;
}

interface ProductFormState {
  title: string;
  description: string;
  category: string;
  sku: string;
  unit: string;
  price: string;
  taxRate: string;
  shippingFee: string;
  stockQty: string;
  imageUrl: string;
  isActive: boolean;
}

const EMPTY_PRODUCT_FORM: ProductFormState = {
  title: "",
  description: "",
  category: "",
  sku: "",
  unit: "piece",
  price: "",
  taxRate: "18",
  shippingFee: "0",
  stockQty: "10",
  imageUrl: "",
  isActive: true,
};

const UNIT_OPTIONS: DropdownOption[] = [
  { value: "piece", label: "Piece (pc)" },
  { value: "box", label: "Box" },
  { value: "pack", label: "Pack" },
  { value: "set", label: "Set" },
  { value: "kg", label: "Kilogram (kg)" },
  { value: "gram", label: "Gram (g)" },
  { value: "liter", label: "Liter (L)" },
  { value: "meter", label: "Meter (m)" },
  { value: "bottle", label: "Bottle" },
];

const PRODUCT_FILTER_OPTIONS: DropdownOption[] = [
  { value: "all", label: "All Products" },
  { value: "active", label: "Active Only" },
  { value: "inactive", label: "Hidden / Inactive" },
  { value: "low_stock", label: "Low Stock (≤ 5)" },
  { value: "out_of_stock", label: "Out of Stock" },
];

const ORDER_STATUS_OPTIONS: DropdownOption[] = [
  { value: "all", label: "All Orders" },
  { value: "active", label: "Active Orders" },
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "packed", label: "Packed" },
  { value: "shipped", label: "Shipped / Out for Delivery" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
];

function fulfillmentBadgeClass(status: string): string {
  switch (status) {
    case "delivered":
      return "border-[#09090b] bg-[#b3fc00] text-[#09090b]";
    case "shipped":
      return "border-[#09090b] bg-[#09090b] text-[#b3fc00]";
    case "packed":
      return "border-indigo-700 bg-indigo-50 text-indigo-900";
    case "confirmed":
      return "border-[#09090b] bg-[#f7ffe6] text-[#121900]";
    case "cancelled":
      return "border-red-600 bg-red-50 text-red-700";
    default:
      return "border-amber-600 bg-amber-50 text-amber-900";
  }
}

function normalizeProduct(raw: Record<string, unknown>): ProductItem {
  const images = Array.isArray(raw.images) ? raw.images : [];
  return {
    id: String(raw.id ?? raw._id ?? ""),
    title: String(raw.title ?? ""),
    description: String(raw.description ?? ""),
    category: String(raw.category ?? ""),
    sku: String(raw.sku ?? ""),
    unit: String(raw.unit ?? "piece"),
    price: Number(raw.price ?? 0),
    taxRate: Number(raw.taxRate ?? 0),
    shippingFee: Number(raw.shippingFee ?? 0),
    stockQty: Number(raw.stockQty ?? 0),
    totalSold: Number(raw.totalSold ?? 0),
    imageUrl: String(raw.imageUrl ?? images[0] ?? ""),
    isActive: raw.isActive !== false,
    createdAt: String(raw.createdAt ?? ""),
  };
}

export default function BusinessProductsAndOrdersPage() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;

  const [activeTab, setActiveTab] = useState<"products" | "orders">("orders");
  const [searchQuery, setSearchQuery] = useState("");
  const [productFilter, setProductFilter] = useState("all");
  const [orderStatusFilter, setOrderStatusFilter] = useState("all");

  const [products, setProducts] = useState<ProductItem[]>([]);
  const [orders, setOrders] = useState<BusinessOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Product Create / Edit Modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [productForm, setProductForm] =
    useState<ProductFormState>(EMPTY_PRODUCT_FORM);
  const [savingProduct, setSavingProduct] = useState(false);
  const [productFormError, setProductFormError] = useState("");

  // Smart Location Dispatch Modal
  const [dispatchOrderId, setDispatchOrderId] = useState<string | null>(null);

  // Manual Courier Ship Modal
  const [shipModalOrder, setShipModalOrder] =
    useState<BusinessOrderItem | null>(null);
  const [courierName, setCourierName] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");

  // Cancel Order Modal
  const [cancelModalOrder, setCancelModalOrder] =
    useState<BusinessOrderItem | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const loadProducts = useCallback(async () => {
    const res = await fetch(`/api/v1/business/${businessId}/products`, {
      cache: "no-store",
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.message || "Could not load products.");
    }
    const rawList = Array.isArray(json.data?.products)
      ? json.data.products
      : [];
    setProducts(
      rawList.map((item: Record<string, unknown>) => normalizeProduct(item))
    );
  }, [businessId]);

  const loadOrders = useCallback(async () => {
    const res = await fetch(
      `/api/v1/business/${businessId}/orders?status=${orderStatusFilter}`,
      { cache: "no-store" }
    );
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.message || "Could not load customer orders.");
    }
    setOrders(Array.isArray(json.data?.orders) ? json.data.orders : []);
  }, [businessId, orderStatusFilter]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      await Promise.all([loadProducts(), loadOrders()]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load catalog & orders."
      );
    } finally {
      setLoading(false);
    }
  }, [loadProducts, loadOrders]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Derived KPI metrics
  const kpis = useMemo(() => {
    const activeProducts = products.filter((p) => p.isActive).length;
    const lowStockProducts = products.filter(
      (p) => p.isActive && p.stockQty <= 5
    ).length;
    const activeOrders = orders.filter(
      (o) =>
        o.fulfillmentStatus !== "delivered" &&
        o.fulfillmentStatus !== "cancelled"
    ).length;
    const unassignedOrders = orders.filter(
      (o) =>
        o.fulfillmentStatus !== "delivered" &&
        o.fulfillmentStatus !== "cancelled" &&
        (!o.deliveryPartner || o.deliveryStatus === "unassigned")
    ).length;
    const deliveredRevenue = orders
      .filter((o) => o.fulfillmentStatus === "delivered")
      .reduce((sum, o) => sum + (o.pricing?.businessNetAmount || 0), 0);

    return {
      activeProducts,
      lowStockProducts,
      activeOrders,
      unassignedOrders,
      deliveredRevenue,
    };
  }, [products, orders]);

  // Filtered Lists
  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (productFilter === "active" && !p.isActive) return false;
      if (productFilter === "inactive" && p.isActive) return false;
      if (productFilter === "low_stock" && (p.stockQty > 5 || p.stockQty === 0))
        return false;
      if (productFilter === "out_of_stock" && p.stockQty > 0) return false;

      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, productFilter, searchQuery]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter((o) => {
      const haystack = [
        o.orderNumber,
        o.customer.name,
        o.customer.phone,
        o.shippingAddress.city,
        o.shippingAddress.pincode,
        o.deliveryPartner?.name ?? "",
        ...o.items.map((i) => i.title),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [orders, searchQuery]);

  // Product Handlers
  function openCreateProductModal() {
    setEditingProductId(null);
    setProductForm(EMPTY_PRODUCT_FORM);
    setProductFormError("");
    setProductModalOpen(true);
  }

  function openEditProductModal(product: ProductItem) {
    setEditingProductId(product.id);
    setProductForm({
      title: product.title,
      description: product.description,
      category: product.category,
      sku: product.sku,
      unit: product.unit || "piece",
      price: String(product.price),
      taxRate: String(product.taxRate),
      shippingFee: String(product.shippingFee),
      stockQty: String(product.stockQty),
      imageUrl: product.imageUrl,
      isActive: product.isActive,
    });
    setProductFormError("");
    setProductModalOpen(true);
  }

  async function handleSaveProduct(e: FormEvent) {
    e.preventDefault();
    setProductFormError("");

    const priceNum = Number(productForm.price);
    const stockNum = Number(productForm.stockQty);
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      setProductFormError("Enter a valid product price.");
      return;
    }
    if (!Number.isFinite(stockNum) || stockNum < 0) {
      setProductFormError("Enter a valid stock quantity.");
      return;
    }

    setSavingProduct(true);
    try {
      const endpoint = editingProductId
        ? `/api/v1/business/${businessId}/products/${editingProductId}`
        : `/api/v1/business/${businessId}/products`;

      const res = await fetch(endpoint, {
        method: editingProductId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: productForm.title.trim(),
          description: productForm.description.trim(),
          category: productForm.category.trim(),
          sku: productForm.sku.trim().toUpperCase(),
          unit: productForm.unit,
          price: priceNum,
          taxRate: Number(productForm.taxRate) || 0,
          shippingFee: Number(productForm.shippingFee) || 0,
          stockQty: Math.floor(stockNum),
          imageUrl: productForm.imageUrl.trim(),
          images: productForm.imageUrl.trim()
            ? [productForm.imageUrl.trim()]
            : [],
          isActive: productForm.isActive,
        }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        const firstErr = json.errors
          ? Object.values(json.errors as Record<string, string[]>).flat()[0]
          : null;
        setProductFormError(
          firstErr || json.message || "Could not save product."
        );
        return;
      }

      setNotice(
        json.data?.message ||
          (editingProductId
            ? "Product updated successfully."
            : "Product added to catalog.")
      );
      setProductModalOpen(false);
      await loadProducts();
    } catch {
      setProductFormError("Network error while saving product.");
    } finally {
      setSavingProduct(false);
    }
  }

  async function handleToggleProductActive(product: ProductItem) {
    setBusyKey(`toggle-${product.id}`);
    setError("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/products/${product.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: !product.isActive }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update product visibility.");
        return;
      }
      setNotice(
        `"${product.title}" is now ${
          !product.isActive ? "visible on the marketplace" : "hidden"
        }.`
      );
      await loadProducts();
    } catch {
      setError("Network error while updating product.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteProduct(product: ProductItem) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(`Delete "${product.title}" from your product catalog?`)
    ) {
      return;
    }

    setBusyKey(`del-${product.id}`);
    setError("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/products/${product.id}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not delete product.");
        return;
      }
      setNotice(json.data?.message || `"${product.title}" removed.`);
      await loadProducts();
    } catch {
      setError("Network error while deleting product.");
    } finally {
      setBusyKey(null);
    }
  }

  // Order Fulfillment Handlers
  async function updateOrderFulfillment(
    orderId: string,
    payload: {
      fulfillmentStatus:
        | "confirmed"
        | "packed"
        | "shipped"
        | "delivered"
        | "cancelled";
      courierName?: string;
      trackingNumber?: string;
      cancellationReason?: string;
    }
  ) {
    setBusyKey(`ord-${orderId}`);
    setError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/orders/${orderId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update order status.");
        return false;
      }
      setNotice(json.data?.message || "Order updated.");
      await Promise.all([loadOrders(), loadProducts()]);
      return true;
    } catch {
      setError("Network error while updating order.");
      return false;
    } finally {
      setBusyKey(null);
    }
  }

  async function handleConfirmShipModal(e: FormEvent) {
    e.preventDefault();
    if (!shipModalOrder) return;
    const ok = await updateOrderFulfillment(shipModalOrder.id, {
      fulfillmentStatus: "shipped",
      courierName: courierName.trim(),
      trackingNumber: trackingNumber.trim(),
    });
    if (ok) {
      setShipModalOrder(null);
      setCourierName("");
      setTrackingNumber("");
    }
  }

  async function handleConfirmCancelModal(e: FormEvent) {
    e.preventDefault();
    if (!cancelModalOrder) return;
    const ok = await updateOrderFulfillment(cancelModalOrder.id, {
      fulfillmentStatus: "cancelled",
      cancellationReason: cancelReason.trim() || "Cancelled by seller.",
    });
    if (ok) {
      setCancelModalOrder(null);
      setCancelReason("");
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            COMMERCE &amp; FULFILLMENT
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Products &amp; Customer Orders
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Manage store inventory, fulfill incoming orders, and dispatch nearby
            delivery partners with GPS location matching.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href={`/business/${businessId}/delivery`}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2.5 text-xs font-bold uppercase tracking-wider text-zinc-950 transition-colors hover:bg-[#f7ffe6]"
          >
            <Truck className="h-3.5 w-3.5 text-[#486500]" />
            Delivery Fleet
          </Link>

          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 border border-zinc-300 bg-white px-3.5 py-2.5 text-xs font-bold uppercase tracking-wider text-zinc-800 hover:border-[#09090b] hover:bg-[#f7ffe6]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>

          <button
            type="button"
            onClick={openCreateProductModal}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            Add Product
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Active Products
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
              <Box className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {kpis.activeProducts}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {products.length} total in catalog
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Low / Out of Stock
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-amber-600 bg-amber-50 text-amber-800">
              <AlertCircle className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-amber-700">
            {kpis.lowStockProducts}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Items with ≤ 5 units left
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Active Orders
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f7ffe6] text-[#364c00]">
              <ShoppingBag className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {kpis.activeOrders}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {kpis.unassignedOrders} awaiting rider assignment
          </p>
        </div>

        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Delivered Net Revenue
            </p>
            <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
              <IndianRupee className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-[#b3fc00]">
            ₹{kpis.deliveredRevenue.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            Credited after commission
          </p>
        </div>
      </div>

      {/* Feedback Alerts */}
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

      {/* Tabs, Search & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#09090b] pb-3.5">
        <div className="inline-flex border border-[#09090b] bg-white p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab("orders")}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-extrabold uppercase tracking-wider transition-colors ${
              activeTab === "orders"
                ? "bg-[#b3fc00] text-[#09090b]"
                : "text-zinc-600 hover:text-zinc-950"
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            Customer Orders
            {kpis.activeOrders > 0 && (
              <span
                className={`px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                  activeTab === "orders"
                    ? "bg-[#09090b] text-[#b3fc00]"
                    : "bg-zinc-200 text-zinc-800"
                }`}
              >
                {kpis.activeOrders}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("products")}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-extrabold uppercase tracking-wider transition-colors ${
              activeTab === "products"
                ? "bg-[#b3fc00] text-[#09090b]"
                : "text-zinc-600 hover:text-zinc-950"
            }`}
          >
            <Package className="h-3.5 w-3.5" />
            Product Catalog
            <span
              className={`px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                activeTab === "products"
                  ? "bg-[#09090b] text-[#b3fc00]"
                  : "bg-zinc-200 text-zinc-800"
              }`}
            >
              {products.length}
            </span>
          </button>
        </div>

        <div className="flex flex-1 flex-wrap items-center justify-end gap-2.5 sm:flex-initial">
          <div className="relative min-w-[220px] flex-1 sm:w-64 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === "orders"
                  ? "Search order #, customer, pincode..."
                  : "Search product title, SKU, category..."
              }
              className="w-full border border-zinc-300 bg-white py-2.5 pl-9 pr-3 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div className="w-52">
            {activeTab === "orders" ? (
              <AnimatedDropdown
                options={ORDER_STATUS_OPTIONS}
                value={orderStatusFilter}
                onChange={setOrderStatusFilter}
              />
            ) : (
              <AnimatedDropdown
                options={PRODUCT_FILTER_OPTIONS}
                value={productFilter}
                onChange={setProductFilter}
              />
            )}
          </div>
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="flex items-center justify-center py-24 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading products and orders...
        </div>
      ) : activeTab === "orders" ? (
        filteredOrders.length === 0 ? (
          <div className="border-2 border-dashed border-[#09090b] bg-white p-14 text-center">
            <ShoppingBag className="mx-auto h-8 w-8 text-zinc-400" />
            <p className="mt-3 text-sm font-extrabold text-zinc-950">
              No customer orders found
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              {orderStatusFilter === "all"
                ? "When customers purchase items from your store, they will appear here ready for packing and smart rider dispatch."
                : "Try switching back to All Orders or clearing your search query."}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {filteredOrders.map((order) => {
              const isBusy = busyKey === `ord-${order.id}`;
              const isFinal =
                order.fulfillmentStatus === "delivered" ||
                order.fulfillmentStatus === "cancelled";

              return (
                <div
                  key={order.id}
                  className="border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b] sm:p-6"
                >
                  {/* Top Order Row */}
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-200 pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="border border-zinc-300 bg-[#f5f6f2] px-2.5 py-0.5 font-mono text-sm font-extrabold text-zinc-950">
                          {order.orderNumber}
                        </span>
                        <span
                          className={`border px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase ${fulfillmentBadgeClass(
                            order.fulfillmentStatus
                          )}`}
                        >
                          {order.fulfillmentStatus}
                        </span>
                        <span
                          className={`border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                            order.paymentStatus === "paid"
                              ? "border-[#09090b] bg-[#f7ffe6] text-[#121900]"
                              : "border-zinc-300 bg-zinc-100 text-zinc-700"
                          }`}
                        >
                          {order.paymentMethod.toUpperCase()} ·{" "}
                          {order.paymentStatus}
                        </span>
                      </div>
                      <p className="mt-1.5 font-mono text-[11px] text-zinc-500">
                        Placed{" "}
                        {new Date(order.createdAt).toLocaleString("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {order.invoice && (
                        <a
                          href={`/api/v1/documents/invoice/${order.invoice.id}/pdf`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-2 font-mono text-[11px] font-bold uppercase text-zinc-900 hover:bg-[#f7ffe6]"
                        >
                          <FileText className="h-3.5 w-3.5 text-[#486500]" />
                          {order.invoice.invoiceNumber} PDF
                        </a>
                      )}
                      <div className="border border-[#09090b] bg-[#09090b] px-4 py-2 text-right text-white">
                        <p className="font-mono text-[9px] font-bold uppercase tracking-wider text-zinc-400">
                          Grand Total
                        </p>
                        <p className="font-mono text-sm font-extrabold text-[#b3fc00]">
                          ₹{order.pricing.grandTotal.toLocaleString("en-IN")}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Customer + Shipping + Items Grid */}
                  <div className="mt-4 grid gap-4 lg:grid-cols-12">
                    <div className="space-y-2 border border-zinc-300 bg-[#f5f6f2] p-4 text-xs lg:col-span-5">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                        Customer &amp; Shipping Address
                      </p>
                      <p className="text-sm font-extrabold text-zinc-950">
                        {order.customer.name}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 text-zinc-700">
                        <a
                          href={`tel:${order.customer.phone}`}
                          className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[#364c00] hover:text-[#09090b]"
                        >
                          <Phone className="h-3 w-3" />
                          {order.customer.phone}
                        </a>
                        {order.customer.email && (
                          <span className="truncate text-zinc-600">
                            {order.customer.email}
                          </span>
                        )}
                      </div>
                      <p className="flex items-start gap-1.5 pt-1 text-zinc-800">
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
                      {order.customerNotes && (
                        <p className="border border-zinc-300 bg-white p-2 text-[11px] italic text-zinc-700">
                          Note: {order.customerNotes}
                        </p>
                      )}
                    </div>

                    <div className="border border-zinc-300 bg-white p-4 text-xs lg:col-span-7">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                        Ordered Items ({order.items.length})
                      </p>
                      <div className="mt-2.5 divide-y divide-zinc-200">
                        {order.items.map((item, idx) => (
                          <div
                            key={`${order.id}-item-${idx}`}
                            className="flex items-center justify-between gap-3 py-2"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-bold text-zinc-950">
                                {item.title}
                              </p>
                              <p className="font-mono text-[11px] text-zinc-500">
                                {item.quantity} × ₹
                                {item.unitPrice.toLocaleString("en-IN")}
                                {item.taxRate > 0
                                  ? ` (+${item.taxRate}% tax)`
                                  : ""}
                                {item.sku ? ` · SKU ${item.sku}` : ""}
                              </p>
                            </div>
                            <span className="shrink-0 font-mono font-extrabold text-zinc-950">
                              ₹{item.lineTotal.toLocaleString("en-IN")}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-2.5 font-mono text-[11px] text-zinc-600">
                        <span>
                          Subtotal ₹
                          {order.pricing.subtotal.toLocaleString("en-IN")} · Tax
                          ₹{order.pricing.taxTotal.toLocaleString("en-IN")} ·
                          Ship ₹
                          {order.pricing.shippingFee.toLocaleString("en-IN")}
                        </span>
                        <span className="font-extrabold text-[#364c00]">
                          Store Net: ₹
                          {order.pricing.businessNetAmount.toLocaleString(
                            "en-IN"
                          )}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Smart Location Delivery Strip */}
                  <OrderDeliveryStrip
                    businessId={businessId}
                    order={order}
                    onOpenSmartDispatch={(id) => setDispatchOrderId(id)}
                    onDispatched={(msg) => {
                      setNotice(msg);
                      loadOrders();
                    }}
                    onError={(errMsg) => setError(errMsg)}
                  />

                  {/* External Courier Tracking Info */}
                  {(order.courierName || order.trackingNumber) &&
                    !order.deliveryPartner && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-3 border border-[#09090b] bg-[#f7ffe6] px-3.5 py-2 text-xs text-[#121900]">
                        <Truck className="h-3.5 w-3.5 text-[#486500]" />
                        <span>
                          Courier:{" "}
                          <strong>{order.courierName || "Standard"}</strong>
                        </span>
                        {order.trackingNumber && (
                          <span className="font-mono">
                            Tracking: <strong>{order.trackingNumber}</strong>
                          </span>
                        )}
                      </div>
                    )}

                  {order.fulfillmentStatus === "cancelled" &&
                    order.cancellationReason && (
                      <p className="mt-3 border border-red-600 bg-red-50 px-3.5 py-2 text-xs text-red-700">
                        <strong>Cancellation Reason:</strong>{" "}
                        {order.cancellationReason}
                      </p>
                    )}

                  {/* Fulfillment Action Footer */}
                  {!isFinal && (
                    <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-zinc-200 pt-4">
                      {order.fulfillmentStatus === "pending" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            updateOrderFulfillment(order.id, {
                              fulfillmentStatus: "confirmed",
                            })
                          }
                          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#09090b] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#b3fc00] hover:bg-zinc-900 disabled:opacity-55"
                        >
                          {isBusy && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          )}
                          Confirm Order
                        </button>
                      )}

                      {(order.fulfillmentStatus === "pending" ||
                        order.fulfillmentStatus === "confirmed") && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            updateOrderFulfillment(order.id, {
                              fulfillmentStatus: "packed",
                            })
                          }
                          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#f7ffe6] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#b3fc00] disabled:opacity-55"
                        >
                          <Box className="h-3.5 w-3.5" />
                          Mark Packed
                        </button>
                      )}

                      {order.fulfillmentStatus !== "shipped" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setShipModalOrder(order);
                            setCourierName(order.courierName || "");
                            setTrackingNumber(order.trackingNumber || "");
                          }}
                          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2 font-mono text-[11px] font-bold uppercase text-zinc-900 hover:bg-[#f7ffe6] disabled:opacity-55"
                        >
                          <Truck className="h-3.5 w-3.5 text-[#486500]" />
                          Ship Externally
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          updateOrderFulfillment(order.id, {
                            fulfillmentStatus: "delivered",
                          })
                        }
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                      >
                        <PackageCheck className="h-3.5 w-3.5" />
                        Mark Delivered
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setCancelModalOrder(order);
                          setCancelReason("");
                        }}
                        className="inline-flex items-center gap-1.5 border border-red-600 bg-white px-3.5 py-2 font-mono text-[11px] font-bold uppercase text-red-600 hover:bg-red-50 disabled:opacity-55"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : filteredProducts.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-14 text-center">
          <Package className="mx-auto h-8 w-8 text-zinc-400" />
          <p className="mt-3 text-sm font-extrabold text-zinc-950">
            No products in your catalog yet
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Add your first product so customers can order online and delivery
            partners can apply to your fleet.
          </p>
          <button
            type="button"
            onClick={openCreateProductModal}
            className="mt-4 inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300]"
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
            Add First Product
          </button>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredProducts.map((product) => {
            const lowStock = product.stockQty > 0 && product.stockQty <= 5;
            const outOfStock = product.stockQty === 0;
            const toggling = busyKey === `toggle-${product.id}`;
            const deleting = busyKey === `del-${product.id}`;

            return (
              <div
                key={product.id}
                className="flex flex-col justify-between border border-[#09090b] bg-white p-5 transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[4px_4px_0px_#09090b]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                            product.isActive
                              ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                              : "border-zinc-400 bg-zinc-200 text-zinc-700"
                          }`}
                        >
                          {product.isActive ? "Active" : "Hidden"}
                        </span>
                        {product.category && (
                          <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-zinc-700">
                            {product.category}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-2 truncate text-base font-extrabold text-zinc-950">
                        {product.title}
                      </h3>
                      {product.sku && (
                        <p className="font-mono text-[11px] font-semibold text-zinc-500">
                          SKU: {product.sku}
                        </p>
                      )}
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="font-mono text-lg font-extrabold text-zinc-950">
                        ₹{product.price.toLocaleString("en-IN")}
                      </p>
                      <p className="font-mono text-[10px] uppercase text-zinc-500">
                        per {product.unit}
                      </p>
                    </div>
                  </div>

                  {product.description && (
                    <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-zinc-600">
                      {product.description}
                    </p>
                  )}

                  <div className="mt-4 grid grid-cols-3 border border-zinc-300 bg-[#f5f6f2] text-center text-xs">
                    <div className="p-2.5">
                      <p className="font-mono text-[9px] font-bold uppercase text-zinc-500">
                        Stock
                      </p>
                      <p
                        className={`mt-0.5 font-mono font-extrabold ${
                          outOfStock
                            ? "text-red-600"
                            : lowStock
                            ? "text-amber-700"
                            : "text-zinc-950"
                        }`}
                      >
                        {product.stockQty}
                      </p>
                    </div>
                    <div className="border-x border-zinc-300 p-2.5">
                      <p className="font-mono text-[9px] font-bold uppercase text-zinc-500">
                        Tax / Ship
                      </p>
                      <p className="mt-0.5 font-mono font-bold text-zinc-900">
                        {product.taxRate}% · ₹{product.shippingFee}
                      </p>
                    </div>
                    <div className="p-2.5">
                      <p className="font-mono text-[9px] font-bold uppercase text-zinc-500">
                        Sold
                      </p>
                      <p className="mt-0.5 font-mono font-bold text-zinc-900">
                        {product.totalSold}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-zinc-200 pt-3.5">
                  <button
                    type="button"
                    disabled={toggling}
                    onClick={() => handleToggleProductActive(product)}
                    className="border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900 hover:bg-[#f7ffe6] disabled:opacity-55"
                  >
                    {toggling
                      ? "Updating..."
                      : product.isActive
                      ? "Hide"
                      : "Publish"}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditProductModal(product)}
                      className="inline-flex items-center gap-1 border border-[#09090b] bg-[#f7ffe6] px-3 py-1.5 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#b3fc00]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => handleDeleteProduct(product)}
                      aria-label={`Delete ${product.title}`}
                      className="inline-flex items-center justify-center border border-red-600 bg-white p-2 text-red-600 hover:bg-red-50 disabled:opacity-55"
                    >
                      {deleting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Product Modal */}
      <AnimatePresence>
        {productModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setProductModalOpen(false)}
              className="fixed inset-0 bg-zinc-950/70"
            />

            <motion.form
              initial={{ opacity: 0, scale: 0.98, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 10 }}
              onSubmit={handleSaveProduct}
              className="relative z-10 flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden border-2 border-[#09090b] bg-white shadow-[8px_8px_0px_#b3fc00]"
            >
              <div className="flex items-center justify-between border-b-2 border-[#b3fc00] bg-[#09090b] px-6 py-4 text-white">
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#b3fc00]">
                    INVENTORY ITEM
                  </p>
                  <h2 className="mt-0.5 text-base font-extrabold text-white">
                    {editingProductId ? "Edit Product" : "Add New Product"}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="border border-zinc-700 bg-zinc-900 p-2 text-zinc-300 hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
                {productFormError && (
                  <div className="flex items-start gap-2 border border-red-600 bg-red-50 p-3 text-xs font-semibold text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{productFormError}</span>
                  </div>
                )}

                <div>
                  <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                    Product Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={productForm.title}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        title: e.target.value,
                      }))
                    }
                    placeholder="e.g., Split AC Copper Pipe Kit (3m)"
                    className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                </div>

                <div className="grid gap-3.5 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      Category
                    </label>
                    <input
                      type="text"
                      value={productForm.category}
                      onChange={(e) =>
                        setProductForm((prev) => ({
                          ...prev,
                          category: e.target.value,
                        }))
                      }
                      placeholder="Spare Parts"
                      className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      SKU
                    </label>
                    <input
                      type="text"
                      value={productForm.sku}
                      onChange={(e) =>
                        setProductForm((prev) => ({
                          ...prev,
                          sku: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder="AC-PIPE-03"
                      className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-sm uppercase text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      Unit
                    </label>
                    <AnimatedDropdown
                      options={UNIT_OPTIONS}
                      value={productForm.unit}
                      onChange={(val) =>
                        setProductForm((prev) => ({ ...prev, unit: val }))
                      }
                    />
                  </div>
                </div>

                <div className="grid gap-3.5 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      Price (₹) *
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      value={productForm.price}
                      onChange={(e) =>
                        setProductForm((prev) => ({
                          ...prev,
                          price: e.target.value,
                        }))
                      }
                      className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      Tax (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={28}
                      value={productForm.taxRate}
                      onChange={(e) =>
                        setProductForm((prev) => ({
                          ...prev,
                          taxRate: e.target.value,
                        }))
                      }
                      className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      Shipping (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={productForm.shippingFee}
                      onChange={(e) =>
                        setProductForm((prev) => ({
                          ...prev,
                          shippingFee: e.target.value,
                        }))
                      }
                      className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      Stock Qty *
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={productForm.stockQty}
                      onChange={(e) =>
                        setProductForm((prev) => ({
                          ...prev,
                          stockQty: e.target.value,
                        }))
                      }
                      className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                    Image URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={productForm.imageUrl}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        imageUrl: e.target.value,
                      }))
                    }
                    placeholder="https://..."
                    className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                    Description
                  </label>
                  <textarea
                    rows={3}
                    value={productForm.description}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        description: e.target.value,
                      }))
                    }
                    placeholder="Key specs, warranty, and compatibility..."
                    className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-zinc-900">
                  <input
                    type="checkbox"
                    checked={productForm.isActive}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        isActive: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 border-[#09090b] accent-[#09090b]"
                  />
                  Publish immediately on the customer marketplace
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-zinc-200 bg-[#f5f6f2] px-6 py-4">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="border border-[#09090b] bg-white px-4 py-2 text-xs font-bold uppercase tracking-wider text-zinc-900 hover:bg-zinc-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProduct}
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-5 py-2 text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                >
                  {savingProduct && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  {editingProductId ? "Save Changes" : "Create Product"}
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* External Courier Ship Modal */}
      <AnimatePresence>
        {shipModalOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShipModalOrder(null)}
              className="fixed inset-0 bg-zinc-950/70"
            />

            <motion.form
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              onSubmit={handleConfirmShipModal}
              className="relative z-10 w-full max-w-md space-y-4 border-2 border-[#09090b] bg-white p-6 shadow-[8px_8px_0px_#b3fc00]"
            >
              <div className="flex items-start justify-between border-b border-zinc-200 pb-3">
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#486500]">
                    EXTERNAL LOGISTICS
                  </p>
                  <h2 className="mt-0.5 text-base font-extrabold text-zinc-950">
                    Ship {shipModalOrder.orderNumber}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShipModalOrder(null)}
                  className="border border-zinc-300 p-1.5 text-zinc-600 hover:border-[#09090b] hover:bg-[#f7ffe6] hover:text-[#09090b]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                    Courier / Logistics Partner
                  </label>
                  <input
                    type="text"
                    value={courierName}
                    onChange={(e) => setCourierName(e.target.value)}
                    placeholder="e.g., Delhivery, BlueDart, India Post"
                    className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                    Tracking Number / AWB
                  </label>
                  <input
                    type="text"
                    value={trackingNumber}
                    onChange={(e) => setTrackingNumber(e.target.value)}
                    placeholder="Enter tracking ID"
                    className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4">
                <button
                  type="button"
                  onClick={() => setShipModalOrder(null)}
                  className="border border-[#09090b] bg-white px-4 py-2 text-xs font-bold uppercase tracking-wider text-zinc-900 hover:bg-[#f5f6f2]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyKey === `ord-${shipModalOrder.id}`}
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                >
                  {busyKey === `ord-${shipModalOrder.id}` && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  Mark as Shipped
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Cancel Order Modal */}
      <AnimatePresence>
        {cancelModalOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCancelModalOrder(null)}
              className="fixed inset-0 bg-zinc-950/70"
            />

            <motion.form
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              onSubmit={handleConfirmCancelModal}
              className="relative z-10 w-full max-w-md space-y-4 border-2 border-red-600 bg-white p-6 shadow-[8px_8px_0px_#09090b]"
            >
              <div className="flex items-start justify-between border-b border-zinc-200 pb-3">
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-red-600">
                    ORDER CANCELLATION
                  </p>
                  <h2 className="mt-0.5 text-base font-extrabold text-zinc-950">
                    Cancel Order {cancelModalOrder.orderNumber}?
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setCancelModalOrder(null)}
                  className="border border-zinc-300 p-1.5 text-zinc-600 hover:border-[#09090b] hover:text-[#09090b]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="text-xs leading-relaxed text-zinc-600">
                Stock quantities will be restored, any unpaid invoice will be
                voided, and any assigned delivery partner slot will be freed.
              </p>

              <textarea
                rows={3}
                required
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason for cancellation (sent to customer)..."
                className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 focus:border-red-600 focus:outline-none focus:ring-2 focus:ring-red-200"
              />

              <div className="flex justify-end gap-2 border-t border-zinc-200 pt-4">
                <button
                  type="button"
                  onClick={() => setCancelModalOrder(null)}
                  className="border border-[#09090b] bg-white px-4 py-2 text-xs font-bold uppercase tracking-wider text-zinc-900 hover:bg-[#f5f6f2]"
                >
                  Keep Order
                </button>
                <button
                  type="submit"
                  disabled={busyKey === `ord-${cancelModalOrder.id}`}
                  className="inline-flex items-center gap-1.5 border border-red-700 bg-red-600 px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-red-700 disabled:opacity-55"
                >
                  {busyKey === `ord-${cancelModalOrder.id}` && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  Confirm Cancellation
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Location-Ranked Smart Order Dispatch Modal */}
      <SmartOrderDispatchModal
        open={Boolean(dispatchOrderId)}
        businessId={businessId}
        orderId={dispatchOrderId}
        onClose={() => setDispatchOrderId(null)}
        onDispatched={(msg) => {
          setNotice(msg);
          loadOrders();
        }}
      />
    </div>
  );
}
