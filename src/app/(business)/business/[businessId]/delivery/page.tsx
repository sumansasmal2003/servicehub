"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Ban,
  Bike,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  Loader2,
  MapPin,
  Package,
  Radar,
  RefreshCw,
  ShieldCheck,
  Star,
  Truck,
  UserCheck,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import {
  AnimatedDropdown,
  type DropdownOption,
} from "@/components/ui/AnimatedDropdown";
import { SmartOrderDispatchModal } from "@/components/business/SmartOrderDispatchModal";

interface FleetSummary {
  total: number;
  pending: number;
  approved: number;
  onlineNow: number;
  rejected: number;
  suspended: number;
}

interface FleetPartner {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  isEmailVerified: boolean;
  approvalStatus: "pending" | "approved" | "rejected" | "suspended";
  rejectionReason: string;
  approvedAt: string | null;
  kyc: {
    panMasked: string;
    aadhaarMasked: string;
    drivingLicenseNumber: string;
    dateOfBirth: string;
  };
  vehicle: {
    vehicleType: string;
    vehicleNumber: string;
    vehicleModel: string;
  };
  bankDetails: {
    accountHolderName: string;
    bankName: string;
    accountNumberMasked: string;
    ifscCode: string;
    upiId: string;
    preferredMethod: "bank_transfer" | "upi";
  };
  address: {
    line1: string;
    city: string;
    state: string;
    pincode: string;
  };
  servicePincodes: string[];
  maxRadiusKm: number;
  hasLocation: boolean;
  locationUpdatedAt: string | null;
  gpsFresh: boolean;
  availabilityStatus: "online" | "busy" | "offline";
  activeOrderCount: number;
  maxConcurrentOrders: number;
  payoutType: "fixed_per_delivery" | "base_plus_km";
  basePayoutAmount: number;
  perKmRate: number;
  walletBalance: number;
  totalDeliveriesCompleted: number;
  ratingAvg: number;
  ratingCount: number;
  createdAt: string;
}

interface DecryptedPartnerDetail {
  id: string;
  name: string;
  email: string;
  phone: string;
  isEmailVerified: boolean;
  approvalStatus: "pending" | "approved" | "rejected" | "suspended";
  rejectionReason: string;
  kyc: {
    panNumber: string;
    panMasked: string;
    aadhaarNumber: string;
    aadhaarMasked: string;
    drivingLicenseNumber: string;
    dateOfBirth: string;
  };
  vehicle: {
    vehicleType: string;
    vehicleNumber: string;
    vehicleModel: string;
  };
  bankDetails: {
    accountHolderName: string;
    bankName: string;
    accountNumber: string;
    accountNumberMasked: string;
    ifscCode: string;
    upiId: string;
    preferredMethod: "bank_transfer" | "upi";
  };
  address: {
    line1: string;
    city: string;
    state: string;
    pincode: string;
  };
  servicePincodes: string[];
  maxRadiusKm: number;
  availabilityStatus: string;
  activeOrderCount: number;
  maxConcurrentOrders: number;
  payoutType: "fixed_per_delivery" | "base_plus_km";
  basePayoutAmount: number;
  perKmRate: number;
  walletBalance: number;
  totalDeliveriesCompleted: number;
  createdAt: string;
}

interface ActiveOrderRow {
  id: string;
  orderNumber: string;
  fulfillmentStatus: string;
  deliveryStatus: string;
  deliveryDistanceKm: number;
  deliveryPayoutAmount: number;
  paymentMethod: string;
  pricing: { grandTotal: number };
  shippingAddress: {
    line1: string;
    city: string;
    state: string;
    pincode: string;
  };
  customer: {
    name: string;
    phone: string;
  };
  deliveryPartner: {
    profileId: string;
    name: string;
    phone: string;
    vehicleType: string;
    vehicleNumber: string;
  } | null;
  items: Array<{ title: string; quantity: number }>;
  createdAt: string;
}

const STATUS_FILTER_OPTIONS: DropdownOption[] = [
  { value: "all", label: "All Partners" },
  { value: "pending", label: "Pending Approval" },
  { value: "approved", label: "Approved Fleet" },
  { value: "rejected", label: "Rejected" },
  { value: "suspended", label: "Suspended" },
];

const PAYOUT_TYPE_OPTIONS: DropdownOption[] = [
  { value: "fixed_per_delivery", label: "Flat Rate per Delivery (₹)" },
  { value: "base_plus_km", label: "Base Pay + Per-Km Rate" },
];

function approvalBadgeClass(status: string): string {
  switch (status) {
    case "approved":
      return "border-[#09090b] bg-[#b3fc00] text-[#09090b]";
    case "pending":
      return "border-amber-600 bg-amber-50 text-amber-900";
    case "rejected":
      return "border-red-600 bg-red-50 text-red-700";
    default:
      return "border-zinc-400 bg-zinc-200 text-zinc-700";
  }
}

function deliveryStatusBadge(status: string): string {
  switch (status) {
    case "delivered":
      return "border-[#09090b] bg-[#b3fc00] text-[#09090b]";
    case "out_for_delivery":
    case "picked_up":
      return "border-[#09090b] bg-[#09090b] text-[#b3fc00]";
    case "assigned":
    case "accepted":
      return "border-[#09090b] bg-[#f7ffe6] text-[#121900]";
    default:
      return "border-amber-600 bg-amber-50 text-amber-900";
  }
}

export default function BusinessDeliveryFleetPage() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;

  const [activeTab, setActiveTab] = useState<"fleet" | "dispatch">("fleet");
  const [statusFilter, setStatusFilter] = useState("all");

  const [summary, setSummary] = useState<FleetSummary>({
    total: 0,
    pending: 0,
    approved: 0,
    onlineNow: 0,
    rejected: 0,
    suspended: 0,
  });
  const [partners, setPartners] = useState<FleetPartner[]>([]);
  const [orders, setOrders] = useState<ActiveOrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Inspection Drawer State
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [detail, setDetail] = useState<DecryptedPartnerDetail | null>(null);
  const [revealSecrets, setRevealSecrets] = useState(false);
  const [drawerBusy, setDrawerBusy] = useState(false);
  const [drawerError, setDrawerError] = useState("");

  // Approval / Terms Form State inside Drawer
  const [payoutType, setPayoutType] = useState<
    "fixed_per_delivery" | "base_plus_km"
  >("fixed_per_delivery");
  const [basePayoutAmount, setBasePayoutAmount] = useState("40");
  const [perKmRate, setPerKmRate] = useState("6");
  const [maxConcurrentOrders, setMaxConcurrentOrders] = useState("3");
  const [maxRadiusKm, setMaxRadiusKm] = useState("12");
  const [pincodesInput, setPincodesInput] = useState("");
  const [actionReason, setActionReason] = useState("");

  // Smart Dispatch Modal State
  const [dispatchOrderId, setDispatchOrderId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [fleetRes, ordersRes] = await Promise.all([
        fetch(
          `/api/v1/business/${businessId}/delivery-partners?status=${statusFilter}`,
          { cache: "no-store" }
        ),
        fetch(`/api/v1/business/${businessId}/orders?status=active`, {
          cache: "no-store",
        }),
      ]);

      const [fleetJson, ordersJson] = await Promise.all([
        fleetRes.json(),
        ordersRes.json(),
      ]);

      if (!fleetRes.ok || !fleetJson.success) {
        setError(fleetJson.message || "Failed to load delivery fleet.");
        return;
      }

      setSummary(fleetJson.data.summary);
      setPartners(fleetJson.data.partners || []);

      if (ordersRes.ok && ordersJson.success) {
        setOrders(ordersJson.data.orders || []);
      }
    } catch {
      setError("Network error while loading fleet console.");
    } finally {
      setLoading(false);
    }
  }, [businessId, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function openInspectDrawer(partnerId: string) {
    setInspectId(partnerId);
    setInspectLoading(true);
    setDetail(null);
    setRevealSecrets(false);
    setDrawerError("");
    setActionReason("");

    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/delivery-partners/${partnerId}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setDrawerError(json.message || "Could not load partner KYC details.");
        return;
      }
      const p: DecryptedPartnerDetail = json.data.partner;
      setDetail(p);
      setPayoutType(p.payoutType);
      setBasePayoutAmount(String(p.basePayoutAmount));
      setPerKmRate(String(p.perKmRate));
      setMaxConcurrentOrders(String(p.maxConcurrentOrders));
      setMaxRadiusKm(String(p.maxRadiusKm));
      setPincodesInput((p.servicePincodes || []).join(", "));
    } catch {
      setDrawerError("Network error while decrypting partner details.");
    } finally {
      setInspectLoading(false);
    }
  }

  async function runPartnerAction(
    action: "approve" | "reject" | "suspend" | "reactivate" | "update_terms"
  ) {
    if (!detail) return;
    setDrawerError("");

    if (
      (action === "reject" || action === "suspend") &&
      actionReason.trim().length < 4
    ) {
      setDrawerError("Enter a clear reason (at least 4 characters).");
      return;
    }

    const parsedPins = pincodesInput
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter((s) => /^\d{6}$/.test(s));

    let payload: Record<string, unknown> = { action };
    if (action === "approve") {
      payload = {
        action: "approve",
        payoutType,
        basePayoutAmount: Number(basePayoutAmount) || 40,
        perKmRate: Number(perKmRate) || 6,
        maxConcurrentOrders: Number(maxConcurrentOrders) || 3,
        maxRadiusKm: Number(maxRadiusKm) || 12,
      };
    } else if (action === "reject" || action === "suspend") {
      payload = { action, reason: actionReason.trim() };
    } else if (action === "update_terms") {
      payload = {
        action: "update_terms",
        payoutType,
        basePayoutAmount: Number(basePayoutAmount) || 40,
        perKmRate: Number(perKmRate) || 6,
        maxConcurrentOrders: Number(maxConcurrentOrders) || 3,
        maxRadiusKm: Number(maxRadiusKm) || 12,
        ...(parsedPins.length > 0 ? { servicePincodes: parsedPins } : {}),
      };
    }

    setDrawerBusy(true);
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/delivery-partners/${detail.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setDrawerError(json.message || "Action failed.");
        return;
      }

      setNotice(json.data.message);
      setInspectId(null);
      setDetail(null);
      await loadData();
    } catch {
      setDrawerError("Network error while updating delivery partner.");
    } finally {
      setDrawerBusy(false);
    }
  }

  function handleCopyInviteLink() {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/register/delivery?businessId=${businessId}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2500);
    });
  }

  const unassignedOrdersCount = orders.filter(
    (o) => !o.deliveryPartner || o.deliveryStatus === "unassigned"
  ).length;

  return (
    <div className="space-y-6">
      {/* Header & Invite Link */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            HYPERLOCAL LOGISTICS
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Delivery Fleet &amp; Smart Dispatch
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Verify partner KYC and bank details, configure per-order payouts,
            and dispatch product orders by live GPS proximity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleCopyInviteLink}
            className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
          >
            {copiedInvite ? (
              <Check className="h-3.5 w-3.5 stroke-[2.5]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copiedInvite ? "Signup Link Copied" : "Copy Rider Signup Link"}
          </button>

          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2.5 text-xs font-bold uppercase tracking-wider text-zinc-950 hover:bg-[#f7ffe6]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Pending KYC Approvals
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-amber-600 bg-amber-50 text-amber-800">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-amber-700">
            {summary.pending}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Awaiting verification</p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Approved Fleet
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f5f6f2] text-[#09090b]">
              <UserCheck className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {summary.approved}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {summary.total} total applications
          </p>
        </div>

        <div className="border border-[#09090b] bg-[#09090b] p-5 text-white">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Online Right Now
            </p>
            <span className="flex h-8 w-8 items-center justify-center bg-[#b3fc00] text-[#09090b]">
              <Radar className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-[#b3fc00]">
            {summary.onlineNow}
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            Ready for smart dispatch
          </p>
        </div>

        <div className="border border-[#09090b] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Orders Awaiting Rider
            </p>
            <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#f7ffe6] text-[#364c00]">
              <Package className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold text-zinc-950">
            {unassignedOrdersCount}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {orders.length} active product orders
          </p>
        </div>
      </div>

      {/* Feedback Alerts */}
      {error && (
        <div className="flex items-start gap-2.5 border border-red-600 bg-red-50 p-3.5 text-xs font-semibold text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start justify-between gap-2.5 border border-[#09090b] bg-[#f7ffe6] p-3.5 text-xs font-semibold text-[#121900]">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#486500]" />
            {notice}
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

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#09090b] pb-3.5">
        <div className="inline-flex border border-[#09090b] bg-white p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab("fleet")}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-extrabold uppercase tracking-wider transition-colors ${
              activeTab === "fleet"
                ? "bg-[#b3fc00] text-[#09090b]"
                : "text-zinc-600 hover:text-zinc-950"
            }`}
          >
            <Bike className="h-3.5 w-3.5" />
            Fleet &amp; Approvals
            {summary.pending > 0 && (
              <span
                className={`px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                  activeTab === "fleet"
                    ? "bg-[#09090b] text-[#b3fc00]"
                    : "bg-amber-100 text-amber-900"
                }`}
              >
                {summary.pending}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("dispatch")}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-extrabold uppercase tracking-wider transition-colors ${
              activeTab === "dispatch"
                ? "bg-[#b3fc00] text-[#09090b]"
                : "text-zinc-600 hover:text-zinc-950"
            }`}
          >
            <Truck className="h-3.5 w-3.5" />
            Order Dispatch Queue
            {unassignedOrdersCount > 0 && (
              <span
                className={`px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                  activeTab === "dispatch"
                    ? "bg-[#09090b] text-[#b3fc00]"
                    : "bg-zinc-200 text-zinc-900"
                }`}
              >
                {unassignedOrdersCount}
              </span>
            )}
          </button>
        </div>

        {activeTab === "fleet" && (
          <div className="w-56">
            <AnimatedDropdown
              options={STATUS_FILTER_OPTIONS}
              value={statusFilter}
              onChange={setStatusFilter}
            />
          </div>
        )}
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
          Loading delivery operations...
        </div>
      ) : activeTab === "fleet" ? (
        partners.length === 0 ? (
          <div className="border-2 border-dashed border-[#09090b] bg-white p-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
              <Bike className="h-6 w-6" />
            </div>
            <p className="mt-4 text-sm font-extrabold text-zinc-950">
              No delivery partners found
            </p>
            <p className="mt-1 text-xs text-zinc-600">
              Share your rider signup link above so delivery partners can apply
              with their KYC, vehicle, and bank payout details.
            </p>
            <button
              type="button"
              onClick={handleCopyInviteLink}
              className="mt-4 inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] hover:bg-[#a1e300]"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy Rider Signup Link
            </button>
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {partners.map((p) => (
              <div
                key={p.id}
                className="flex flex-col justify-between border border-[#09090b] bg-white p-5 transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[4px_4px_0px_#09090b]"
              >
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-extrabold text-zinc-950">
                          {p.name}
                        </h3>
                        <span
                          className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${approvalBadgeClass(
                            p.approvalStatus
                          )}`}
                        >
                          {p.approvalStatus}
                        </span>
                        {p.approvalStatus === "approved" && (
                          <span
                            className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                              p.availabilityStatus === "online"
                                ? "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
                                : p.availabilityStatus === "busy"
                                ? "border-amber-600 bg-amber-50 text-amber-900"
                                : "border-zinc-300 bg-zinc-100 text-zinc-600"
                            }`}
                          >
                            {p.availabilityStatus}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-zinc-600">
                        {p.email} · <span className="font-mono">{p.phone}</span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => openInspectDrawer(p.id)}
                      className={`inline-flex items-center gap-1.5 border border-[#09090b] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase transition-colors ${
                        p.approvalStatus === "pending"
                          ? "bg-[#b3fc00] text-[#09090b] hover:bg-[#a1e300]"
                          : "bg-white text-zinc-950 hover:bg-[#f7ffe6]"
                      }`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {p.approvalStatus === "pending"
                        ? "Review & Approve"
                        : "Inspect / Edit"}
                    </button>
                  </div>

                  {/* Masked Details Grid */}
                  <div className="mt-4 grid grid-cols-2 gap-3 border border-zinc-300 bg-[#f5f6f2] p-3.5 text-xs">
                    <div>
                      <span className="font-mono text-[9px] font-bold uppercase text-zinc-500">
                        Vehicle
                      </span>
                      <p className="mt-0.5 font-bold capitalize text-zinc-950">
                        {p.vehicle.vehicleType.replace(/_/g, " ")}{" "}
                        {p.vehicle.vehicleNumber && (
                          <span className="font-mono text-[11px] text-zinc-600">
                            ({p.vehicle.vehicleNumber})
                          </span>
                        )}
                      </p>
                    </div>

                    <div>
                      <span className="font-mono text-[9px] font-bold uppercase text-zinc-500">
                        KYC (Encrypted)
                      </span>
                      <p className="mt-0.5 font-mono text-[11px] font-bold text-zinc-900">
                        PAN {p.kyc.panMasked}
                      </p>
                    </div>

                    <div>
                      <span className="font-mono text-[9px] font-bold uppercase text-zinc-500">
                        Bank Payout
                      </span>
                      <p className="mt-0.5 truncate font-bold text-zinc-950">
                        {p.bankDetails.bankName} (
                        {p.bankDetails.accountNumberMasked})
                      </p>
                    </div>

                    <div>
                      <span className="font-mono text-[9px] font-bold uppercase text-zinc-500">
                        Payout Terms
                      </span>
                      <p className="mt-0.5 font-mono font-extrabold text-[#364c00]">
                        {p.payoutType === "base_plus_km"
                          ? `₹${p.basePayoutAmount} + ₹${p.perKmRate}/km`
                          : `₹${p.basePayoutAmount} / delivery`}
                      </p>
                    </div>
                  </div>

                  {/* Zones & Live GPS */}
                  <div className="mt-3.5 flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 border border-zinc-300 bg-[#f5f6f2] px-2.5 py-1 font-mono text-[10px] font-bold text-zinc-800">
                      <MapPin className="h-3 w-3 text-[#486500]" />
                      {p.servicePincodes.slice(0, 4).join(", ")}
                      {p.servicePincodes.length > 4
                        ? ` +${p.servicePincodes.length - 4}`
                        : ""}
                    </span>
                    <span className="border border-zinc-300 bg-white px-2.5 py-1 font-mono text-[10px] font-bold text-zinc-700">
                      RADIUS: {p.maxRadiusKm} KM
                    </span>
                    {p.gpsFresh && (
                      <span className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#f7ffe6] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-[#121900]">
                        <span className="h-2 w-2 bg-[#09090b]" />
                        Live GPS
                      </span>
                    )}
                  </div>
                </div>

                {/* Footer Stats */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-3 font-mono text-[11px] text-zinc-600">
                  <div className="flex items-center gap-3.5">
                    <span>
                      Active:{" "}
                      <strong className="text-zinc-950">
                        {p.activeOrderCount}/{p.maxConcurrentOrders}
                      </strong>
                    </span>
                    <span>
                      Delivered:{" "}
                      <strong className="text-zinc-950">
                        {p.totalDeliveriesCompleted}
                      </strong>
                    </span>
                    {p.ratingAvg > 0 && (
                      <span className="inline-flex items-center gap-0.5 font-extrabold text-amber-700">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                        {p.ratingAvg.toFixed(1)}
                      </span>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 font-extrabold text-zinc-950">
                    <Wallet className="h-3.5 w-3.5 text-[#486500]" />
                    ₹{p.walletBalance.toLocaleString("en-IN")}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )
      ) : orders.length === 0 ? (
        <div className="border-2 border-dashed border-[#09090b] bg-white p-14 text-center">
          <Package className="mx-auto h-8 w-8 text-zinc-400" />
          <p className="mt-3 text-sm font-extrabold text-zinc-950">
            No active product orders to dispatch
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Incoming customer product orders will appear here for 1-click
            location-based rider assignment.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {orders.map((order) => {
            const canReassign =
              order.deliveryStatus === "unassigned" ||
              order.deliveryStatus === "assigned" ||
              order.deliveryStatus === "accepted";

            return (
              <div
                key={order.id}
                className="flex flex-wrap items-center justify-between gap-4 border border-[#09090b] bg-white p-5 transition-shadow hover:shadow-[4px_4px_0px_#09090b]"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-xs font-extrabold text-zinc-950">
                      {order.orderNumber}
                    </span>
                    <span className="border border-zinc-300 bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-zinc-700">
                      {order.fulfillmentStatus}
                    </span>
                    <span
                      className={`border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${deliveryStatusBadge(
                        order.deliveryStatus
                      )}`}
                    >
                      {order.deliveryStatus.replace(/_/g, " ")}
                    </span>
                  </div>

                  <p className="text-xs text-zinc-600">
                    <strong className="text-zinc-950">
                      {order.customer.name}
                    </strong>{" "}
                    (<span className="font-mono">{order.customer.phone}</span>)
                    · {order.items.length} item
                    {order.items.length === 1 ? "" : "s"} ·{" "}
                    <strong className="font-mono text-zinc-950">
                      ₹{order.pricing.grandTotal.toLocaleString("en-IN")}
                    </strong>{" "}
                    ({order.paymentMethod.toUpperCase()})
                  </p>

                  <p className="flex items-center gap-1.5 text-xs text-zinc-700">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#486500]" />
                    {order.shippingAddress.line1}, {order.shippingAddress.city}{" "}
                    —{" "}
                    <span className="font-mono font-bold text-zinc-950">
                      {order.shippingAddress.pincode}
                    </span>
                  </p>

                  {order.deliveryPartner && (
                    <div className="inline-flex flex-wrap items-center gap-2 border border-[#09090b] bg-[#f7ffe6] px-3 py-1 font-mono text-[11px] text-[#121900]">
                      <Bike className="h-3.5 w-3.5 text-[#486500]" />
                      <span>
                        Rider: <strong>{order.deliveryPartner.name}</strong> (
                        {order.deliveryPartner.phone})
                      </span>
                      {order.deliveryDistanceKm > 0 && (
                        <span>· ~{order.deliveryDistanceKm} km</span>
                      )}
                      {order.deliveryPayoutAmount > 0 && (
                        <span className="font-extrabold text-[#364c00]">
                          · Payout ₹{order.deliveryPayoutAmount}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={!canReassign}
                    onClick={() => setDispatchOrderId(order.id)}
                    className={`inline-flex items-center gap-1.5 border border-[#09090b] px-4 py-2.5 font-mono text-xs font-extrabold uppercase transition-all disabled:cursor-not-allowed disabled:opacity-45 ${
                      order.deliveryPartner
                        ? "bg-white text-zinc-950 hover:bg-[#f7ffe6]"
                        : "bg-[#b3fc00] text-[#09090b] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
                    }`}
                  >
                    <Radar className="h-3.5 w-3.5" />
                    {order.deliveryPartner
                      ? "Reassign Rider"
                      : "Smart Dispatch"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* KYC & Bank Inspection Slide-Over Drawer */}
      <AnimatePresence>
        {inspectId && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setInspectId(null)}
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
              <div className="flex items-center justify-between border-b-2 border-[#b3fc00] bg-[#09090b] px-6 py-4 text-white">
                <div>
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#b3fc00]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Encrypted KYC &amp; Bank Vault
                  </span>
                  <h2 className="mt-0.5 text-lg font-extrabold text-white">
                    {detail?.name || "Inspect Delivery Partner"}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectId(null)}
                  className="border border-zinc-700 bg-zinc-900 p-2 text-zinc-300 hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
                {drawerError && (
                  <div className="flex items-start gap-2 border border-red-600 bg-red-50 p-3 text-xs font-semibold text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{drawerError}</span>
                  </div>
                )}

                {inspectLoading || !detail ? (
                  <div className="flex items-center justify-center py-20 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
                    Decrypting partner vault...
                  </div>
                ) : (
                  <>
                    {/* Identity Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border border-[#09090b] bg-[#f5f6f2] p-4">
                      <div>
                        <p className="text-sm font-extrabold text-zinc-950">
                          {detail.name}
                        </p>
                        <p className="text-xs text-zinc-600">
                          {detail.email} ·{" "}
                          <span className="font-mono">{detail.phone}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`border px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase ${approvalBadgeClass(
                            detail.approvalStatus
                          )}`}
                        >
                          {detail.approvalStatus}
                        </span>
                        <button
                          type="button"
                          onClick={() => setRevealSecrets((prev) => !prev)}
                          className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase text-zinc-950 hover:bg-[#b3fc00]"
                        >
                          {revealSecrets ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5" />
                              Mask IDs
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" />
                              Reveal
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* KYC Details */}
                    <div className="space-y-3 border border-[#09090b] bg-white p-4">
                      <p className="border-b border-zinc-200 pb-2 font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-600">
                        KYC &amp; Vehicle Verification
                      </p>
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <span className="font-mono text-[10px] uppercase text-zinc-500">
                            PAN Number
                          </span>
                          <p className="mt-0.5 font-mono font-extrabold text-zinc-950">
                            {revealSecrets
                              ? detail.kyc.panNumber
                              : detail.kyc.panMasked}
                          </p>
                        </div>
                        <div>
                          <span className="font-mono text-[10px] uppercase text-zinc-500">
                            Aadhaar Number
                          </span>
                          <p className="mt-0.5 font-mono font-extrabold text-zinc-950">
                            {revealSecrets
                              ? detail.kyc.aadhaarNumber
                              : detail.kyc.aadhaarMasked}
                          </p>
                        </div>
                        <div>
                          <span className="font-mono text-[10px] uppercase text-zinc-500">
                            Driving License
                          </span>
                          <p className="mt-0.5 font-mono font-bold text-zinc-900">
                            {detail.kyc.drivingLicenseNumber || "Not provided"}
                          </p>
                        </div>
                        <div>
                          <span className="font-mono text-[10px] uppercase text-zinc-500">
                            Vehicle
                          </span>
                          <p className="mt-0.5 font-bold capitalize text-zinc-900">
                            {detail.vehicle.vehicleType.replace(/_/g, " ")}{" "}
                            {detail.vehicle.vehicleNumber &&
                              `(${detail.vehicle.vehicleNumber})`}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Bank Details */}
                    <div className="space-y-3 border border-[#09090b] bg-white p-4">
                      <p className="flex items-center gap-1.5 border-b border-zinc-200 pb-2 font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-600">
                        <CreditCard className="h-3.5 w-3.5 text-[#486500]" />
                        Bank Account &amp; Payout Details
                      </p>
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <span className="font-mono text-[10px] uppercase text-zinc-500">
                            Account Holder
                          </span>
                          <p className="mt-0.5 font-bold text-zinc-950">
                            {detail.bankDetails.accountHolderName}
                          </p>
                        </div>
                        <div>
                          <span className="font-mono text-[10px] uppercase text-zinc-500">
                            Bank Name
                          </span>
                          <p className="mt-0.5 font-bold text-zinc-950">
                            {detail.bankDetails.bankName}
                          </p>
                        </div>
                        <div>
                          <span className="font-mono text-[10px] uppercase text-zinc-500">
                            Account Number
                          </span>
                          <p className="mt-0.5 font-mono font-extrabold text-zinc-950">
                            {revealSecrets
                              ? detail.bankDetails.accountNumber
                              : detail.bankDetails.accountNumberMasked}
                          </p>
                        </div>
                        <div>
                          <span className="font-mono text-[10px] uppercase text-zinc-500">
                            IFSC Code
                          </span>
                          <p className="mt-0.5 font-mono font-extrabold text-zinc-950">
                            {detail.bankDetails.ifscCode}
                          </p>
                        </div>
                        <div className="col-span-2">
                          <span className="font-mono text-[10px] uppercase text-zinc-500">
                            UPI / Preferred Method
                          </span>
                          <p className="mt-0.5 font-semibold text-zinc-900">
                            {detail.bankDetails.upiId || "No UPI"} · Preferred:{" "}
                            <span className="font-mono font-extrabold uppercase text-[#364c00]">
                              {detail.bankDetails.preferredMethod.replace(
                                /_/g,
                                " "
                              )}
                            </span>
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Payout & Zone Configuration */}
                    <div className="space-y-3.5 border border-[#09090b] bg-[#f5f6f2] p-4">
                      <p className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-800">
                        Payout Rates &amp; Coverage Limits
                      </p>

                      <div>
                        <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                          Payout Structure
                        </label>
                        <AnimatedDropdown
                          options={PAYOUT_TYPE_OPTIONS}
                          value={payoutType}
                          onChange={(val) =>
                            setPayoutType(
                              val as "fixed_per_delivery" | "base_plus_km"
                            )
                          }
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                            {payoutType === "base_plus_km"
                              ? "Base Pay (₹)"
                              : "Flat Payout / Delivery (₹)"}
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={basePayoutAmount}
                            onChange={(e) =>
                              setBasePayoutAmount(e.target.value)
                            }
                            className="w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                          />
                        </div>

                        {payoutType === "base_plus_km" && (
                          <div>
                            <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                              Per-Km Rate (₹)
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={perKmRate}
                              onChange={(e) => setPerKmRate(e.target.value)}
                              className="w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                            />
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                            Max Concurrent Orders
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={15}
                            value={maxConcurrentOrders}
                            onChange={(e) =>
                              setMaxConcurrentOrders(e.target.value)
                            }
                            className="w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                            Max Radius (km)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={60}
                            value={maxRadiusKm}
                            onChange={(e) => setMaxRadiusKm(e.target.value)}
                            className="w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                          Service Pincodes (comma-separated)
                        </label>
                        <input
                          type="text"
                          value={pincodesInput}
                          onChange={(e) => setPincodesInput(e.target.value)}
                          className="w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                        />
                      </div>
                    </div>

                    {/* Rejection / Suspension Reason Input */}
                    {(detail.approvalStatus === "pending" ||
                      detail.approvalStatus === "approved") && (
                      <div>
                        <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                          {detail.approvalStatus === "pending"
                            ? "Rejection Reason (only if rejecting)"
                            : "Suspension Reason (only if pausing access)"}
                        </label>
                        <textarea
                          rows={2}
                          value={actionReason}
                          onChange={(e) => setActionReason(e.target.value)}
                          placeholder="Enter a clear note for the delivery partner..."
                          className="w-full border border-zinc-300 bg-white px-3.5 py-2.5 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
                        />
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Drawer Footer Actions */}
              {detail && (
                <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#09090b] bg-[#f5f6f2] px-6 py-4">
                  {detail.approvalStatus === "pending" && (
                    <>
                      <button
                        type="button"
                        disabled={drawerBusy}
                        onClick={() => runPartnerAction("reject")}
                        className="inline-flex items-center gap-1.5 border border-red-600 bg-white px-4 py-2.5 font-mono text-xs font-extrabold uppercase text-red-600 hover:bg-red-50 disabled:opacity-55"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </button>
                      <button
                        type="button"
                        disabled={drawerBusy}
                        onClick={() => runPartnerAction("approve")}
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-5 py-2.5 font-mono text-xs font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                      >
                        {drawerBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Approve Partner
                      </button>
                    </>
                  )}

                  {detail.approvalStatus === "approved" && (
                    <>
                      <button
                        type="button"
                        disabled={drawerBusy}
                        onClick={() => runPartnerAction("suspend")}
                        className="inline-flex items-center gap-1.5 border border-red-600 bg-white px-4 py-2.5 font-mono text-xs font-extrabold uppercase text-red-600 hover:bg-red-50 disabled:opacity-55"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        Suspend
                      </button>
                      <button
                        type="button"
                        disabled={drawerBusy}
                        onClick={() => runPartnerAction("update_terms")}
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-5 py-2.5 font-mono text-xs font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                      >
                        {drawerBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                        )}
                        Save Terms
                      </button>
                    </>
                  )}

                  {(detail.approvalStatus === "suspended" ||
                    detail.approvalStatus === "rejected") && (
                    <button
                      type="button"
                      disabled={drawerBusy}
                      onClick={() =>
                        runPartnerAction(
                          detail.approvalStatus === "rejected"
                            ? "approve"
                            : "reactivate"
                        )
                      }
                      className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-5 py-2.5 font-mono text-xs font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                    >
                      {drawerBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      {detail.approvalStatus === "rejected"
                        ? "Approve Now"
                        : "Reactivate Partner"}
                    </button>
                  )}
                </div>
              )}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Smart Order Dispatch Modal */}
      <SmartOrderDispatchModal
        open={Boolean(dispatchOrderId)}
        businessId={businessId}
        orderId={dispatchOrderId}
        onClose={() => setDispatchOrderId(null)}
        onDispatched={(msg) => {
          setNotice(msg);
          loadData();
        }}
      />
    </div>
  );
}
