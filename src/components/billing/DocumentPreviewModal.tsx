"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  Mail,
  RefreshCw,
  X,
} from "lucide-react";

export interface PreviewDocumentTarget {
  type: "quotation" | "invoice";
  id: string;
  docNumber: string;
  title: string;
  customerName: string;
  customerEmail?: string;
  status: string;
  grandTotal: number;
  dateLabel: string;
  balanceDue?: number;
}

interface DocumentPreviewModalProps {
  target: PreviewDocumentTarget | null;
  onClose: () => void;
  onEmailPdf?: (target: PreviewDocumentTarget) => void;
  emailBusy?: boolean;
}

export function DocumentPreviewModal({
  target,
  onClose,
  onEmailPdf,
  emailBusy = false,
}: DocumentPreviewModalProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const pdfEndpoint = target
    ? `/api/v1/documents/${target.type}/${target.id}/pdf`
    : "";

  const handleRetry = useCallback(() => {
    setReloadTick((prev) => prev + 1);
  }, []);

  // Close on Escape and lock background scroll while open
  useEffect(() => {
    if (!target) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [target, onClose]);

  // Fetch PDF as a Blob so it previews inline regardless of Content-Disposition headers
  useEffect(() => {
    if (!target || !pdfEndpoint) {
      setBlobUrl(null);
      setError("");
      setLoading(false);
      return;
    }

    let cancelled = false;
    let createdObjectUrl: string | null = null;
    const controller = new AbortController();

    async function loadPdfBlob() {
      setLoading(true);
      setError("");
      setBlobUrl(null);

      try {
        const res = await fetch(pdfEndpoint, {
          cache: "no-store",
          signal: controller.signal,
        });

        if (!res.ok) {
          let message = `Could not load PDF preview (HTTP ${res.status}).`;
          try {
            const json = await res.json();
            if (json?.message) message = json.message;
          } catch {
            // Non-JSON error body
          }
          if (!cancelled) setError(message);
          return;
        }

        const contentType = res.headers.get("content-type") || "";
        if (contentType.includes("application/json")) {
          const json = await res.json();
          if (!cancelled) {
            setError(json?.message || "Unexpected JSON response instead of PDF.");
          }
          return;
        }

        const arrayBuffer = await res.arrayBuffer();
        if (cancelled) return;

        const pdfBlob = new Blob([arrayBuffer], { type: "application/pdf" });
        createdObjectUrl = URL.createObjectURL(pdfBlob);
        setBlobUrl(createdObjectUrl);
      } catch (err) {
        if (!cancelled && (err as { name?: string })?.name !== "AbortError") {
          setError("Network error while generating the document preview.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadPdfBlob();

    return () => {
      cancelled = true;
      controller.abort();
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [target, pdfEndpoint, reloadTick]);

  const isQuote = target?.type === "quotation";
  const DocIcon = isQuote ? FileSpreadsheet : FileText;

  return (
    <AnimatePresence>
      {target && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`${target.docNumber} Preview`}
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-zinc-950/75"
          />

          {/* Sharp Architectural Modal */}
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 10 }}
            transition={{ duration: 0.16 }}
            className="relative z-10 flex h-[92vh] w-full max-w-5xl flex-col border-2 border-[#09090b] bg-white shadow-[10px_10px_0px_#b3fc00]"
          >
            {/* Top Obsidian Header */}
            <div className="flex items-start justify-between gap-4 border-b-2 border-[#b3fc00] bg-[#09090b] px-5 py-4 text-white">
              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center bg-[#b3fc00] text-[#09090b]">
                  <DocIcon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="bg-[#b3fc00] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#09090b]">
                      {isQuote ? "QUOTATION PREVIEW" : "INVOICE PREVIEW"}
                    </span>
                    <span className="border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-200">
                      {target.docNumber}
                    </span>
                    <span className="border border-zinc-700 bg-zinc-950 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#b3fc00]">
                      {target.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  <h3 className="mt-1.5 truncate text-sm font-extrabold text-white sm:text-base">
                    {target.title}
                  </h3>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close preview"
                className="shrink-0 border border-zinc-700 bg-zinc-900 p-2 text-zinc-300 transition-colors hover:border-[#b3fc00] hover:bg-[#b3fc00] hover:text-[#09090b]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Metadata & Action Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#09090b] bg-[#f5f6f2] px-5 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-zinc-700">
                <span>
                  <strong className="font-mono text-[10px] uppercase text-zinc-500">
                    Client:
                  </strong>{" "}
                  <strong className="text-zinc-950">{target.customerName}</strong>
                  {target.customerEmail ? ` (${target.customerEmail})` : ""}
                </span>
                <span>
                  <strong className="font-mono text-[10px] uppercase text-zinc-500">
                    Total:
                  </strong>{" "}
                  <strong className="font-mono text-zinc-950">
                    ₹{target.grandTotal.toLocaleString("en-IN")}
                  </strong>
                </span>
                {typeof target.balanceDue === "number" && (
                  <span>
                    <strong className="font-mono text-[10px] uppercase text-zinc-500">
                      Due:
                    </strong>{" "}
                    <strong
                      className={`font-mono ${
                        target.balanceDue > 0
                          ? "text-amber-700"
                          : "text-[#364c00]"
                      }`}
                    >
                      ₹{target.balanceDue.toLocaleString("en-IN")}
                    </strong>
                  </span>
                )}
                <span className="font-mono text-[11px] text-zinc-600">
                  {target.dateLabel}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onEmailPdf && (
                  <button
                    type="button"
                    disabled={emailBusy}
                    onClick={() => onEmailPdf(target)}
                    className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900 hover:bg-[#f7ffe6] disabled:opacity-55"
                  >
                    {emailBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Mail className="h-3.5 w-3.5" />
                    )}
                    Email PDF
                  </button>
                )}

                <a
                  href={blobUrl || pdfEndpoint}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-zinc-900 hover:bg-[#f7ffe6]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Tab
                </a>

                <a
                  href={blobUrl || pdfEndpoint}
                  download={`${target.docNumber}.pdf`}
                  className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download PDF
                </a>
              </div>
            </div>

            {/* PDF Viewport */}
            <div className="relative flex-1 bg-zinc-200">
              {loading ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
                  <div className="flex items-center gap-3 border-2 border-[#09090b] bg-white px-5 py-3.5 shadow-[4px_4px_0px_#09090b]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#09090b]" />
                    <span className="font-mono text-xs font-extrabold uppercase tracking-wider text-[#09090b]">
                      Rendering {isQuote ? "Quotation" : "Invoice"} PDF Preview...
                    </span>
                  </div>
                </div>
              ) : error ? (
                <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                  <div className="max-w-md border-2 border-red-600 bg-red-50 p-6 text-left">
                    <div className="flex items-start gap-2.5 text-red-700">
                      <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                      <div>
                        <p className="font-mono text-xs font-extrabold uppercase">
                          Preview Unavailable
                        </p>
                        <p className="mt-1 text-xs font-medium">{error}</p>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleRetry}
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase text-[#09090b] hover:bg-[#a1e300]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Retry Preview
                      </button>
                      <a
                        href={pdfEndpoint}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 border border-[#09090b] bg-white px-3.5 py-2 font-mono text-[11px] font-bold uppercase text-zinc-900 hover:bg-[#f7ffe6]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open Direct PDF
                      </a>
                    </div>
                  </div>
                </div>
              ) : blobUrl ? (
                <iframe
                  src={`${blobUrl}#toolbar=1&navpanes=0&view=FitH`}
                  title={`${target.docNumber} PDF Preview`}
                  className="h-full w-full border-0 bg-white"
                />
              ) : null}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
