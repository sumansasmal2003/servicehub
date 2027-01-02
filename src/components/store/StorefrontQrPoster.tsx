"use client";

import { useEffect, useRef } from "react";
import QRCode from "qrcode";

export type ShareChannel =
  | "copy_link"
  | "whatsapp"
  | "native_share"
  | "qr_download";

export function trackStorefrontEvent(
  slug: string,
  payload:
    | { eventType: "view" }
    | { eventType: "share"; channel: ShareChannel }
) {
  if (!slug || typeof window === "undefined") return;
  fetch(`/api/v1/store/${encodeURIComponent(slug)}/events`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => {});
}

export function buildWhatsAppShareUrl(params: {
  businessName: string;
  sectorName?: string;
  city?: string;
  storeUrl: string;
}): string {
  const location = params.city ? ` in ${params.city}` : "";
  const sector = params.sectorName ? `${params.sectorName} · ` : "";
  const message = [
    `Book verified services & shop genuine parts from *${params.businessName}*${location}!`,
    `${sector}OTP-protected visits & instant GST invoices.`,
    "",
    params.storeUrl,
  ].join("\n");
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export async function copyTextSafely(text: string): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }

  try {
    const el = document.createElement("textarea");
    el.value = text;
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.focus();
    el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

function triggerDownload(dataUrl: string, filename: string) {
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) break;
    }
  }
  lines.push(current);

  const usedWords = lines.join(" ").split(/\s+/).length;
  if (usedWords < words.length && lines.length > 0) {
    lines[lines.length - 1] = `${lines[lines.length - 1].slice(0, 30)}...`;
  }
  return lines.slice(0, maxLines);
}

export async function downloadRawQrPng(storeUrl: string, slug: string) {
  const dataUrl = await QRCode.toDataURL(storeUrl, {
    width: 1024,
    margin: 2,
    errorCorrectionLevel: "M",
    color: {
      dark: "#09090b",
      light: "#ffffff",
    },
  });
  triggerDownload(dataUrl, `${slug}-storefront-qr.png`);
}

export async function downloadBrandedQrPosterPng(params: {
  storeUrl: string;
  slug: string;
  businessName: string;
  sectorName?: string;
  city?: string;
  partnerBadgeLabel?: string;
}) {
  const W = 800;
  const H = 1040;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Obsidian Background + Acid Lime Top Bar
  ctx.fillStyle = "#09090b";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#b3fc00";
  ctx.fillRect(0, 0, W, 18);

  // Inner sharp frame
  ctx.strokeStyle = "#27272a";
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 48, W - 72, H - 84);

  // Badges
  let badgeX = 64;
  ctx.font = "900 18px ui-monospace, SFMono-Regular, Menlo, monospace";
  const kycLabel = "KYC VERIFIED";
  const kycW = ctx.measureText(kycLabel).width + 32;
  ctx.fillStyle = "#b3fc00";
  ctx.fillRect(badgeX, 78, kycW, 38);
  ctx.fillStyle = "#09090b";
  ctx.textBaseline = "middle";
  ctx.fillText(kycLabel, badgeX + 16, 98);
  badgeX += kycW + 14;

  if (params.partnerBadgeLabel) {
    const pLabel = params.partnerBadgeLabel.toUpperCase();
    const pW = ctx.measureText(pLabel).width + 30;
    ctx.strokeStyle = "#b3fc00";
    ctx.lineWidth = 2;
    ctx.strokeRect(badgeX, 78, pW, 38);
    ctx.fillStyle = "#b3fc00";
    ctx.fillText(pLabel, badgeX + 15, 98);
  }

  // Right watermark
  ctx.fillStyle = "#a1a1aa";
  ctx.textAlign = "right";
  ctx.font = "800 18px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("SERVICEHUB", W - 64, 98);

  // Business Name & Subtitle
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 44px system-ui, -apple-system, sans-serif";
  const nameLines = wrapCanvasText(ctx, params.businessName, W - 130, 2);
  let textY = 178;
  for (const line of nameLines) {
    ctx.fillText(line, W / 2, textY);
    textY += 54;
  }

  const subtitle = [params.sectorName, params.city]
    .filter(Boolean)
    .join(" · ")
    .toUpperCase();
  if (subtitle) {
    ctx.fillStyle = "#b3fc00";
    ctx.font = "700 18px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(subtitle.slice(0, 48), W / 2, textY + 12);
  }

  // Crisp White QR Card with Offset Lime Shadow
  const qrBoxSize = 460;
  const qrBoxX = (W - qrBoxSize) / 2;
  const qrBoxY = 308;

  ctx.fillStyle = "#b3fc00";
  ctx.fillRect(qrBoxX + 12, qrBoxY + 12, qrBoxSize, qrBoxSize);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);
  ctx.strokeStyle = "#09090b";
  ctx.lineWidth = 4;
  ctx.strokeRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);

  const qrCanvas = document.createElement("canvas");
  await QRCode.toCanvas(qrCanvas, params.storeUrl, {
    width: 404,
    margin: 1,
    errorCorrectionLevel: "M",
    color: { dark: "#09090b", light: "#ffffff" },
  });
  ctx.drawImage(qrCanvas, qrBoxX + 28, qrBoxY + 28, 404, 404);

  // Scan Callout
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 28px system-ui, -apple-system, sans-serif";
  ctx.fillText("SCAN TO BOOK & SHOP ONLINE", W / 2, 842);

  ctx.fillStyle = "#a1a1aa";
  ctx.font = "500 18px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    "Verified technicians · Genuine parts · GST tax invoices",
    W / 2,
    880
  );

  // Canonical URL Bar
  ctx.fillStyle = "#18181b";
  ctx.fillRect(72, 916, W - 144, 52);
  ctx.strokeStyle = "#b3fc00";
  ctx.lineWidth = 2;
  ctx.strokeRect(72, 916, W - 144, 52);

  ctx.fillStyle = "#b3fc00";
  ctx.font = "700 17px ui-monospace, SFMono-Regular, Menlo, monospace";
  const displayUrl = params.storeUrl.replace(/^https?:\/\//, "");
  ctx.fillText(
    displayUrl.length > 48 ? `${displayUrl.slice(0, 45)}...` : displayUrl,
    W / 2,
    944
  );

  triggerDownload(canvas.toDataURL("image/png"), `${params.slug}-qr-poster.png`);
}

interface StorefrontQrPreviewProps {
  url: string;
  size?: number;
  className?: string;
}

export function StorefrontQrPreview({
  url,
  size = 168,
  className = "",
}: StorefrontQrPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const node = canvasRef.current;
    if (!node || !url) return;
    QRCode.toCanvas(node, url, {
      width: size,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#09090b", light: "#ffffff" },
    }).catch(() => {});
  }, [url, size]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      className={className}
      aria-label="QR code linking to business storefront"
    />
  );
}
