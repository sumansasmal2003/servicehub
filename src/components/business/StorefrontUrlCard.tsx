"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Pencil,
  Share2,
  Sparkles,
} from "lucide-react";

interface StorefrontUrlCardProps {
  businessId: string;
}

export function StorefrontUrlCard({ businessId }: StorefrontUrlCardProps) {
  const [origin, setOrigin] = useState("");
  const [loading, setLoading] = useState(true);
  const [slug, setSlug] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [isLive, setIsLive] = useState(false);
  const [kycStatus, setKycStatus] = useState("pending");

  const [editing, setEditing] = useState(false);
  const [draftSlug, setDraftSlug] = useState("");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const loadStorefrontMeta = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/storefront-url`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (res.ok && json.success) {
        setSlug(json.data.slug);
        setDraftSlug(json.data.slug);
        setBusinessName(json.data.businessName);
        setIsLive(Boolean(json.data.isLive));
        setKycStatus(json.data.kycStatus);
      }
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    loadStorefrontMeta();
  }, [loadStorefrontMeta]);

  const publicPath = slug ? `/store/${slug}` : "";
  const fullUrl = origin && publicPath ? `${origin}${publicPath}` : publicPath;

  function handleCopy() {
    if (!fullUrl || typeof navigator === "undefined") return;
    navigator.clipboard.writeText(fullUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    });
  }

  function handleShareWhatsApp() {
    if (!fullUrl) return;
    const text = `Book our services or order genuine products directly from ${businessName}'s official website: ${fullUrl}`;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener,noreferrer"
    );
  }

  async function handleSaveSlug(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const res = await fetch(
        `/api/v1/business/${businessId}/storefront-url`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug: draftSlug }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not update website URL.");
        return;
      }
      setSlug(json.data.slug);
      setDraftSlug(json.data.slug);
      setEditing(false);
      setNotice(json.data.message);
    } catch {
      setError("Network error while saving custom URL.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="border-2 border-[#09090b] bg-white shadow-[6px_6px_0px_#09090b]">
      {/* Obsidian Top Header Strip */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#b3fc00] bg-[#09090b] p-5 text-white">
        <div className="flex items-start gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center bg-[#b3fc00] text-[#09090b]">
            <Globe className="h-5 w-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-white">
                Your Free Business Website
              </h2>
              <span className="inline-flex items-center gap-1 bg-[#b3fc00] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#09090b]">
                <Sparkles className="h-3 w-3" />
                Included Free
              </span>
              <span
                className={`border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
                  isLive
                    ? "border-[#b3fc00] bg-zinc-900 text-[#b3fc00]"
                    : "border-amber-500 bg-amber-950/60 text-amber-300"
                }`}
              >
                {isLive ? "Live & Public" : `KYC ${kycStatus}`}
              </span>
            </div>
            <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-zinc-400">
              Share this unique link on WhatsApp, Instagram, or visiting cards.
              Outside customers can browse your services &amp; products, sign in
              securely, book or order, and automatically appear in your Clients
              CRM.
            </p>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="p-5">
        {loading ? (
          <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase text-zinc-600">
            <Loader2 className="h-4 w-4 animate-spin text-[#09090b]" />
            Loading your website URL...
          </div>
        ) : (
          <div className="space-y-4">
            {!isLive && (
              <div className="flex items-start gap-2.5 border-2 border-amber-600 bg-amber-50 p-3 text-xs font-medium text-amber-950">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span>
                  Your website link is reserved, and will automatically go
                  public as soon as your business KYC is approved by Admin.
                </span>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2.5 border border-red-600 bg-red-50 p-3 text-xs font-semibold text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div className="flex items-start gap-2.5 border border-[#09090b] bg-[#f7ffe6] p-3 text-xs font-semibold text-[#121900]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#486500]" />
                <span>{notice}</span>
              </div>
            )}

            {!editing ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border border-[#09090b] bg-[#f5f6f2] p-4">
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-500">
                    Public Website URL
                  </p>
                  <p className="mt-1 truncate font-mono text-sm font-extrabold text-[#364c00]">
                    {fullUrl}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-2 font-mono text-[11px] font-bold uppercase text-zinc-950 hover:bg-[#f7ffe6]"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-[#486500]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copied ? "Copied!" : "Copy Link"}
                  </button>

                  <button
                    type="button"
                    onClick={handleShareWhatsApp}
                    className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-2 font-mono text-[11px] font-bold uppercase text-zinc-950 hover:bg-[#f7ffe6]"
                  >
                    <Share2 className="h-3.5 w-3.5 text-[#486500]" />
                    Share
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDraftSlug(slug);
                      setError("");
                      setNotice("");
                      setEditing(true);
                    }}
                    className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-2 font-mono text-[11px] font-bold uppercase text-zinc-950 hover:bg-[#f7ffe6]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Customize URL
                  </button>

                  {isLive && (
                    <a
                      href={publicPath}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] transition-all hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[#a1e300] hover:shadow-[3px_3px_0px_#09090b]"
                    >
                      Open Website
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSaveSlug}
                className="space-y-3 border border-[#09090b] bg-[#f7ffe6] p-4"
              >
                <label className="block font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#121900]">
                  Customize Your Free Storefront Slug
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex min-w-[240px] flex-1 items-center border border-[#09090b] bg-white focus-within:ring-2 focus-within:ring-[#b3fc00]">
                    <span className="border-r border-zinc-300 bg-[#f5f6f2] px-3 py-2.5 font-mono text-xs font-semibold text-zinc-600">
                      {origin || ""}/store/
                    </span>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={60}
                      value={draftSlug}
                      onChange={(e) =>
                        setDraftSlug(
                          e.target.value
                            .toLowerCase()
                            .replace(/[^a-z0-9-]/g, "-")
                            .replace(/-+/g, "-")
                        )
                      }
                      placeholder="your-business-name"
                      className="w-full border-0 px-3 py-2.5 font-mono text-sm font-bold text-zinc-950 focus:shadow-none focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-4 py-2.5 font-mono text-xs font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300] disabled:opacity-55"
                  >
                    {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Save URL
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(false);
                      setDraftSlug(slug);
                      setError("");
                    }}
                    className="border border-[#09090b] bg-white px-3.5 py-2.5 font-mono text-xs font-bold uppercase text-zinc-900 hover:bg-[#f5f6f2]"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
