"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  FileText,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Search,
  UserPlus,
  Users,
} from "lucide-react";

interface CrmCustomer {
  id: string;
  name: string;
  email: string;
  phone: string;
  companyName: string;
  gstNumber: string;
  address: {
    line1: string;
    city: string;
    state: string;
    pincode: string;
  };
  source: "marketplace" | "manual";
  tags: string[];
  notes: string;
  totalBilled: number;
  outstanding: number;
  invoiceCount: number;
  createdAt: string;
}

export default function BusinessCustomersPage() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;

  const [customers, setCustomers] = useState<CrmCustomer[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Add Customer Form State
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [gstNumber, setGstNumber] = useState("");
  const [line1, setLine1] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [pincode, setPincode] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [notes, setNotes] = useState("");

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/v1/business/${businessId}/customers`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Failed to load CRM customers.");
        return;
      }
      setCustomers(json.data.customers);
    } catch {
      setError("Network error while loading customers.");
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    if (businessId) loadCustomers();
  }, [businessId, loadCustomers]);

  async function handleAddCustomer(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);

    const tags = tagsInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    try {
      const res = await fetch(`/api/v1/business/${businessId}/customers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          phone,
          companyName,
          gstNumber,
          address: { line1, city, state: stateName, pincode },
          tags,
          notes,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not add customer.");
        return;
      }

      setNotice(`Added "${json.data.customer.name}" to your CRM.`);
      setName("");
      setEmail("");
      setPhone("");
      setCompanyName("");
      setGstNumber("");
      setLine1("");
      setCity("");
      setStateName("");
      setPincode("");
      setTagsInput("");
      setNotes("");
      await loadCustomers();
    } catch {
      setError("Network error while adding customer.");
    } finally {
      setSaving(false);
    }
  }

  const filtered = customers.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      c.name.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      c.companyName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            CLIENT CRM
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Customer Directory (CRM)
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Automatically syncs marketplace &amp; storefront clients and lets
            you track walk-in customers, GST info, and billing balances.
          </p>
        </div>

        <Link
          href={`/business/${businessId}/billing`}
          className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
        >
          <FileText className="h-4 w-4" />
          Quotations &amp; Invoices
        </Link>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 border border-red-600 bg-red-50 p-3.5 text-xs font-semibold text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2.5 border border-[#09090b] bg-[#f7ffe6] p-3.5 text-xs font-semibold text-[#121900]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#486500]" />
          <span>{notice}</span>
        </div>
      )}

      {/* Add Manual / Walk-in Customer Form */}
      <form
        onSubmit={handleAddCustomer}
        className="border border-[#09090b] bg-white p-5 sm:p-6"
      >
        <div className="mb-5 flex items-center gap-2.5 border-b border-zinc-200 pb-3.5">
          <span className="flex h-8 w-8 items-center justify-center border border-[#09090b] bg-[#b3fc00] text-[#09090b]">
            <UserPlus className="h-4 w-4" />
          </span>
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-zinc-950">
            Add Walk-in / Commercial Client
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Customer Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Anirban Roy"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Email Address *
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="client@example.com"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Phone Number
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Company Name (Optional)
            </label>
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Roy Commercial Complex"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Customer GSTIN (Optional)
            </label>
            <input
              type="text"
              value={gstNumber}
              onChange={(e) => setGstNumber(e.target.value)}
              placeholder="19ABCDE1234F1Z5"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm uppercase text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-2">
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Street Address
            </label>
            <input
              type="text"
              value={line1}
              onChange={(e) => setLine1(e.target.value)}
              placeholder="Flat 4B, Lake View Residency"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              City / Pincode
            </label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="City"
                className="w-full border border-zinc-300 bg-white px-2.5 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
              <input
                type="text"
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                placeholder="PIN"
                className="w-full border border-zinc-300 bg-white px-2.5 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              State
            </label>
            <input
              type="text"
              value={stateName}
              onChange={(e) => setStateName(e.target.value)}
              placeholder="West Bengal"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Tags (comma separated)
            </label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="AMC, Commercial, VIP"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-700">
              Internal Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., 4 Split ACs under annual maintenance, prefers weekend mornings"
              className="w-full border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end border-t border-zinc-200 pt-4">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 border border-[#09090b] bg-[#b3fc00] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b] disabled:translate-x-0 disabled:translate-y-0 disabled:opacity-55 disabled:shadow-none"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Customer to CRM
          </button>
        </div>
      </form>

      {/* Search & Customer Directory */}
      <div className="border border-[#09090b] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#09090b] bg-[#f5f6f2] px-5 py-4">
          <h2 className="font-mono text-xs font-extrabold uppercase tracking-wider text-zinc-950">
            All Customers ({filtered.length})
          </h2>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, phone..."
              className="w-full border border-zinc-300 bg-white py-2 pl-9 pr-3 text-xs text-zinc-950 focus:border-[#09090b] focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-14 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
            Syncing customer directory...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <Users className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
            <p className="text-sm font-bold text-zinc-800">
              No customers found.
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Add your first customer above or wait for storefront &amp;
              marketplace bookings to sync automatically.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-200">
            {filtered.map((cust) => (
              <div
                key={cust.id}
                className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-[#f7ffe6]/50 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-zinc-950">
                      {cust.name}
                    </span>
                    <span
                      className={`border px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase ${
                        cust.source === "marketplace"
                          ? "border-[#09090b] bg-[#b3fc00] text-[#09090b]"
                          : "border-zinc-300 bg-[#f5f6f2] text-zinc-700"
                      }`}
                    >
                      {cust.source}
                    </span>
                    {cust.companyName && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600">
                        <Building2 className="h-3 w-3 text-[#486500]" />
                        {cust.companyName}
                      </span>
                    )}
                  </div>

                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600">
                    <span className="inline-flex items-center gap-1">
                      <Mail className="h-3 w-3 text-zinc-400" />
                      {cust.email}
                    </span>
                    {cust.phone && (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                        <Phone className="h-3 w-3 text-zinc-400" />
                        {cust.phone}
                      </span>
                    )}
                    {cust.address?.city && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-zinc-400" />
                        {cust.address.city}
                        {cust.address.pincode
                          ? ` (${cust.address.pincode})`
                          : ""}
                      </span>
                    )}
                  </div>

                  {cust.notes && (
                    <p className="mt-1.5 text-xs text-zinc-700">{cust.notes}</p>
                  )}

                  {cust.tags.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {cust.tags.map((tag) => (
                        <span
                          key={tag}
                          className="border border-zinc-300 bg-[#f5f6f2] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-zinc-700"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-5 border-t border-zinc-200 pt-3 sm:border-t-0 sm:pt-0">
                  <div className="text-right">
                    <p className="font-mono text-[10px] font-bold uppercase text-zinc-500">
                      Billed ({cust.invoiceCount})
                    </p>
                    <p className="font-mono text-sm font-extrabold text-zinc-950">
                      ₹{cust.totalBilled.toLocaleString("en-IN")}
                    </p>
                  </div>
                  <div className="border-l border-zinc-200 pl-5 text-right">
                    <p className="font-mono text-[10px] font-bold uppercase text-zinc-500">
                      Outstanding
                    </p>
                    <p
                      className={`font-mono text-sm font-extrabold ${
                        cust.outstanding > 0
                          ? "text-amber-700"
                          : "text-[#364c00]"
                      }`}
                    >
                      ₹{cust.outstanding.toLocaleString("en-IN")}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
