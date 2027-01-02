import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  type RGB,
} from "pdf-lib";
import type { IBusiness } from "@/models/Business";
import type { IBillingLineItem } from "@/models/Quotation";

export interface PdfBrandingOptions {
  enabled: boolean;
  logoUrl?: string;
  primaryColor?: string;
  accentColor?: string;
  invoiceTagline?: string;
  signatoryName?: string;
  signatoryTitle?: string;
  partnerBadgeLabel?: string;
  whiteLabelFooter?: boolean;
}

export interface PdfDocumentPayload {
  kind: "INVOICE" | "QUOTATION";
  documentNumber: string;
  title: string;
  status: string;
  issueDate: string;
  dueOrValidLabel: string;
  dueOrValidDate: string;
  business: {
    name: string;
    email: string;
    phone: string;
    address: string;
    gstNumber?: string;
  };
  branding?: PdfBrandingOptions;
  customer: {
    name: string;
    email: string;
    phone?: string;
    address?: string;
    gstNumber?: string;
  };
  lineItems: IBillingLineItem[];
  subtotal: number;
  discountAmount: number;
  taxTotal: number;
  grandTotal: number;
  amountPaid?: number;
  balanceDue?: number;
  notes?: string;
  terms?: string;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MAX_LOGO_BYTES = 1024 * 1024; // 1 MB cap
const LOGO_FETCH_TIMEOUT_MS = 3000;

/**
 * Resolves PDF branding options from a Business document.
 * Automatically gates off branding when the business is on Starter or expired past grace period.
 */
export function resolvePdfBrandingForBusiness(
  business?: Pick<IBusiness, "subscription" | "branding" | "logoUrl"> | null
): PdfBrandingOptions | undefined {
  const sub = business?.subscription;
  const isEntitled = Boolean(
    sub &&
      sub.planCode !== "starter" &&
      (sub.status === "active" || sub.status === "grace_period") &&
      sub.entitlements?.brandedPdf
  );

  if (!isEntitled) return undefined;

  const b = business?.branding;
  return {
    enabled: true,
    logoUrl: (b?.logoUrl || business?.logoUrl || "").trim(),
    primaryColor: HEX_COLOR_RE.test(b?.primaryColor || "")
      ? b!.primaryColor
      : "#09090b",
    accentColor: HEX_COLOR_RE.test(b?.accentColor || "")
      ? b!.accentColor
      : "#b3fc00",
    invoiceTagline: (b?.invoiceTagline || "").trim(),
    signatoryName: (b?.signatoryName || "").trim(),
    signatoryTitle: (b?.signatoryTitle || "").trim(),
    partnerBadgeLabel: (sub?.entitlements?.partnerBadgeLabel || "").trim(),
    whiteLabelFooter: sub?.planCode === "enterprise",
  };
}

function sanitize(text: string): string {
  return (text || "")
    .replace(/₹/g, "INR ")
    .replace(/[^\x20-\x7E\n]/g, " ")
    .trim();
}

function formatMoney(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `INR ${num.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function hexToRgbTuple(hex: string, fallback: [number, number, number]): [number, number, number] {
  if (!HEX_COLOR_RE.test(hex)) return fallback;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return [r, g, b];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function isSafeRemoteImageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith(".local")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function tryEmbedRemoteLogo(
  pdfDoc: PDFDocument,
  logoUrl?: string
): Promise<PDFImage | null> {
  const cleanUrl = (logoUrl || "").trim();
  if (!cleanUrl || !isSafeRemoteImageUrl(cleanUrl)) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), LOGO_FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(cleanUrl, {
      signal: controller.signal,
      headers: { Accept: "image/png,image/jpeg" },
    });
    if (!res.ok) return null;

    const declaredLength = Number(res.headers.get("content-length") || 0);
    if (declaredLength > MAX_LOGO_BYTES) return null;

    const buffer = await res.arrayBuffer();
    if (buffer.byteLength < 8 || buffer.byteLength > MAX_LOGO_BYTES) {
      return null;
    }

    const bytes = new Uint8Array(buffer);
    const isPng =
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47;
    const isJpeg =
      bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

    if (isPng) return await pdfDoc.embedPng(bytes);
    if (isJpeg) return await pdfDoc.embedJpg(bytes);
    return null;
  } catch {
    // Graceful fallback: never fail invoice generation if remote logo fails/times out
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function wrapLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const clean = sanitize(text);
  if (!clean) return [];
  const paragraphs = clean.split("\n");
  const result: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        result.push(current);
        current = words[i];
      }
    }
    result.push(current);
  }
  return result;
}

export async function generateBillingPdf(
  payload: PdfDocumentPayload
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28; // A4 width (pt)
  const pageHeight = 841.89; // A4 height (pt)
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;

  const isBranded = Boolean(payload.branding?.enabled);
  const primaryTuple = isBranded
    ? hexToRgbTuple(payload.branding?.primaryColor || "#09090b", [0.035, 0.035, 0.043])
    : ([0.11, 0.13, 0.18] as [number, number, number]);
  const accentTuple = isBranded
    ? hexToRgbTuple(payload.branding?.accentColor || "#b3fc00", [0.7, 0.988, 0])
    : ([0.145, 0.388, 0.922] as [number, number, number]);

  const colorText: RGB = rgb(0.09, 0.09, 0.11);
  const colorMuted: RGB = rgb(0.42, 0.44, 0.48);
  const colorPrimary: RGB = rgb(...primaryTuple);
  const colorAccent: RGB = rgb(...accentTuple);
  const colorBorder: RGB = rgb(0.87, 0.88, 0.9);
  const colorSurface: RGB = rgb(0.97, 0.97, 0.98);
  const white: RGB = rgb(1, 1, 1);

  const primaryIsDark = relativeLuminance(primaryTuple) < 0.55;
  const accentIsDark = relativeLuminance(accentTuple) < 0.55;
  const textOnPrimary: RGB = primaryIsDark ? white : colorText;
  const mutedOnPrimary: RGB = primaryIsDark
    ? rgb(0.76, 0.78, 0.82)
    : rgb(0.28, 0.3, 0.34);
  const textOnAccent: RGB = accentIsDark ? white : colorText;
  // Use primary color for colored text on white backgrounds if accent is very bright (e.g. lime)
  const readableAccentOnWhite: RGB = accentIsDark ? colorAccent : colorPrimary;

  const embeddedLogo = isBranded
    ? await tryEmbedRemoteLogo(pdfDoc, payload.branding?.logoUrl)
    : null;

  let page: PDFPage = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  function drawRightText(
    targetPage: PDFPage,
    text: string,
    rightX: number,
    yPos: number,
    font: PDFFont,
    size: number,
    color = colorText
  ) {
    const safe = sanitize(text);
    const width = font.widthOfTextAtSize(safe, size);
    targetPage.drawText(safe, {
      x: rightX - width,
      y: yPos,
      size,
      font,
      color,
    });
  }

  function ensureSpace(requiredHeight: number) {
    if (y - requiredHeight < margin + 36) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  }

  if (isBranded) {
    // Pro / Enterprise Branded Header Banner
    const headerH = 98;
    page.drawRectangle({
      x: 0,
      y: pageHeight - headerH,
      width: pageWidth,
      height: headerH,
      color: colorPrimary,
    });
    page.drawRectangle({
      x: 0,
      y: pageHeight - headerH - 4,
      width: pageWidth,
      height: 4,
      color: colorAccent,
    });

    let leftTextX = margin;
    if (embeddedLogo) {
      const dims = embeddedLogo.scaleToFit(48, 48);
      const boxSize = 54;
      const boxY = pageHeight - headerH + (headerH - boxSize) / 2;
      page.drawRectangle({
        x: margin,
        y: boxY,
        width: boxSize,
        height: boxSize,
        color: white,
      });
      page.drawImage(embeddedLogo, {
        x: margin + (boxSize - dims.width) / 2,
        y: boxY + (boxSize - dims.height) / 2,
        width: dims.width,
        height: dims.height,
      });
      leftTextX = margin + boxSize + 14;
    }

    page.drawText(sanitize(payload.business.name), {
      x: leftTextX,
      y: pageHeight - 34,
      size: 16,
      font: fontBold,
      color: textOnPrimary,
    });

    let leftY = pageHeight - 50;
    if (payload.branding?.invoiceTagline) {
      page.drawText(sanitize(payload.branding.invoiceTagline).slice(0, 62), {
        x: leftTextX,
        y: leftY,
        size: 8.5,
        font: fontBold,
        color: primaryIsDark ? colorAccent : colorPrimary,
      });
      leftY -= 13;
    }

    const bizMetaLines = [
      payload.business.address,
      `${payload.business.email}  |  ${payload.business.phone}${
        payload.business.gstNumber ? `  |  GSTIN: ${payload.business.gstNumber}` : ""
      }`,
    ].filter(Boolean);

    for (const line of bizMetaLines) {
      page.drawText(sanitize(line).slice(0, 74), {
        x: leftTextX,
        y: leftY,
        size: 8,
        font: fontRegular,
        color: mutedOnPrimary,
      });
      leftY -= 12;
    }

    // Header Right: Document Kind + Metadata
    drawRightText(
      page,
      payload.kind,
      pageWidth - margin,
      pageHeight - 34,
      fontBold,
      18,
      primaryIsDark ? colorAccent : colorPrimary
    );
    drawRightText(
      page,
      `No: ${payload.documentNumber}`,
      pageWidth - margin,
      pageHeight - 51,
      fontBold,
      9.5,
      textOnPrimary
    );
    drawRightText(
      page,
      `Issued: ${payload.issueDate} | ${payload.dueOrValidLabel}: ${payload.dueOrValidDate}`,
      pageWidth - margin,
      pageHeight - 65,
      fontRegular,
      8,
      mutedOnPrimary
    );

    const statusLabel = `STATUS: ${payload.status.replace(/_/g, " ").toUpperCase()}`;
    const badgeW = fontBold.widthOfTextAtSize(statusLabel, 7.5) + 14;
    page.drawRectangle({
      x: pageWidth - margin - badgeW,
      y: pageHeight - 86,
      width: badgeW,
      height: 15,
      color: colorAccent,
    });
    page.drawText(statusLabel, {
      x: pageWidth - margin - badgeW + 7,
      y: pageHeight - 81.5,
      size: 7.5,
      font: fontBold,
      color: textOnAccent,
    });

    y = pageHeight - headerH - 24;
  } else {
    // Standard ServiceHub Header (Starter Tier)
    page.drawRectangle({
      x: 0,
      y: pageHeight - 8,
      width: pageWidth,
      height: 8,
      color: colorAccent,
    });

    page.drawText(sanitize(payload.business.name), {
      x: margin,
      y,
      size: 18,
      font: fontBold,
      color: colorText,
    });

    drawRightText(
      page,
      payload.kind,
      pageWidth - margin,
      y,
      fontBold,
      20,
      readableAccentOnWhite
    );

    y -= 18;
    const bizLines = [
      payload.business.address,
      `${payload.business.email}  |  ${payload.business.phone}`,
      payload.business.gstNumber ? `GSTIN: ${payload.business.gstNumber}` : "",
    ].filter(Boolean);

    for (const line of bizLines) {
      page.drawText(sanitize(line), {
        x: margin,
        y,
        size: 9,
        font: fontRegular,
        color: colorMuted,
      });
      y -= 13;
    }

    const metaYStart = pageHeight - margin - 22;
    drawRightText(
      page,
      `No: ${payload.documentNumber}`,
      pageWidth - margin,
      metaYStart,
      fontBold,
      10.5,
      colorText
    );
    drawRightText(
      page,
      `Issued: ${payload.issueDate}`,
      pageWidth - margin,
      metaYStart - 14,
      fontRegular,
      9,
      colorMuted
    );
    drawRightText(
      page,
      `${payload.dueOrValidLabel}: ${payload.dueOrValidDate}`,
      pageWidth - margin,
      metaYStart - 27,
      fontRegular,
      9,
      colorMuted
    );
    drawRightText(
      page,
      `Status: ${payload.status.replace(/_/g, " ").toUpperCase()}`,
      pageWidth - margin,
      metaYStart - 40,
      fontBold,
      9,
      readableAccentOnWhite
    );

    y = Math.min(y, metaYStart - 54);

    page.drawLine({
      start: { x: margin, y },
      end: { x: pageWidth - margin, y },
      thickness: 1,
      color: colorBorder,
    });
    y -= 18;
  }

  // Bill To & Subject Card
  page.drawRectangle({
    x: margin,
    y: y - 64,
    width: contentWidth,
    height: 70,
    color: colorSurface,
    borderColor: isBranded ? colorPrimary : colorBorder,
    borderWidth: 0.75,
  });

  page.drawText("BILL TO", {
    x: margin + 12,
    y: y - 10,
    size: 8,
    font: fontBold,
    color: colorMuted,
  });
  page.drawText(sanitize(payload.customer.name), {
    x: margin + 12,
    y: y - 24,
    size: 11,
    font: fontBold,
    color: colorText,
  });
  const custMeta = [
    payload.customer.email,
    payload.customer.phone ? `| ${payload.customer.phone}` : "",
  ]
    .filter(Boolean)
    .join(" ");
  page.drawText(sanitize(custMeta), {
    x: margin + 12,
    y: y - 37,
    size: 8.5,
    font: fontRegular,
    color: colorMuted,
  });
  if (payload.customer.address) {
    page.drawText(sanitize(payload.customer.address).slice(0, 68), {
      x: margin + 12,
      y: y - 49,
      size: 8.5,
      font: fontRegular,
      color: colorMuted,
    });
  }
  if (payload.customer.gstNumber) {
    page.drawText(sanitize(`GSTIN: ${payload.customer.gstNumber}`), {
      x: margin + 12,
      y: y - 60,
      size: 8,
      font: fontBold,
      color: colorMuted,
    });
  }

  // Right side of Bill To card: Document Title / Reference
  drawRightText(
    page,
    "PROJECT / REFERENCE",
    pageWidth - margin - 12,
    y - 10,
    fontBold,
    8,
    colorMuted
  );
  const titleLines = wrapLines(payload.title, fontBold, 10, 210).slice(0, 3);
  titleLines.forEach((line, idx) => {
    drawRightText(
      page,
      line,
      pageWidth - margin - 12,
      y - 25 - idx * 13,
      fontBold,
      10,
      colorText
    );
  });

  y -= 84;

  // Table Column Coordinates
  const colDescX = margin + 8;
  const colQtyRight = margin + 295;
  const colRateRight = margin + 375;
  const colTaxRight = margin + 425;
  const colTotalRight = pageWidth - margin - 8;

  function drawTableHeader() {
    page.drawRectangle({
      x: margin,
      y: y - 22,
      width: contentWidth,
      height: 24,
      color: colorPrimary,
    });

    const textY = y - 14;
    const headerTextColor = isBranded && primaryIsDark ? colorAccent : textOnPrimary;
    page.drawText("ITEM DESCRIPTION", {
      x: colDescX,
      y: textY,
      size: 8.5,
      font: fontBold,
      color: headerTextColor,
    });
    drawRightText(page, "QTY", colQtyRight, textY, fontBold, 8.5, headerTextColor);
    drawRightText(page, "RATE", colRateRight, textY, fontBold, 8.5, headerTextColor);
    drawRightText(page, "TAX", colTaxRight, textY, fontBold, 8.5, headerTextColor);
    drawRightText(page, "AMOUNT", colTotalRight, textY, fontBold, 8.5, headerTextColor);
    y -= 26;
  }

  drawTableHeader();

  // Table Rows
  for (let i = 0; i < payload.lineItems.length; i++) {
    const item = payload.lineItems[i];
    const descLines = wrapLines(item.description, fontRegular, 9.5, 235);
    const rowHeight = Math.max(24, descLines.length * 13 + 10);

    if (y - rowHeight < margin + 50) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
      drawTableHeader();
    }

    if (i % 2 === 1) {
      page.drawRectangle({
        x: margin,
        y: y - rowHeight + 4,
        width: contentWidth,
        height: rowHeight,
        color: colorSurface,
      });
    }

    descLines.forEach((line, lineIdx) => {
      page.drawText(line, {
        x: colDescX,
        y: y - 11 - lineIdx * 13,
        size: 9.5,
        font: lineIdx === 0 ? fontBold : fontRegular,
        color: colorText,
      });
    });

    const numY = y - 11;
    drawRightText(page, String(item.quantity), colQtyRight, numY, fontRegular, 9.5);
    drawRightText(
      page,
      formatMoney(item.unitPrice),
      colRateRight,
      numY,
      fontRegular,
      9
    );
    drawRightText(page, `${item.taxRate}%`, colTaxRight, numY, fontRegular, 9);
    drawRightText(
      page,
      formatMoney(item.lineTotal),
      colTotalRight,
      numY,
      fontBold,
      9.5
    );

    y -= rowHeight;
    page.drawLine({
      start: { x: margin, y: y + 4 },
      end: { x: pageWidth - margin, y: y + 4 },
      thickness: 0.5,
      color: colorBorder,
    });
  }

  y -= 14;
  ensureSpace(135);

  // Totals Summary Block (Right-Aligned)
  const summaryLeftX = pageWidth - margin - 230;
  const summaryRows: Array<{
    label: string;
    value: string;
    bold?: boolean;
    accent?: boolean;
  }> = [{ label: "Subtotal", value: formatMoney(payload.subtotal) }];

  if (payload.discountAmount > 0) {
    summaryRows.push({
      label: "Discount",
      value: `- ${formatMoney(payload.discountAmount)}`,
    });
  }

  summaryRows.push({
    label: "Total Tax (GST)",
    value: formatMoney(payload.taxTotal),
  });
  summaryRows.push({
    label: "Grand Total",
    value: formatMoney(payload.grandTotal),
    bold: true,
    accent: true,
  });

  if (payload.kind === "INVOICE") {
    summaryRows.push({
      label: "Amount Paid",
      value: formatMoney(payload.amountPaid ?? 0),
    });
    summaryRows.push({
      label: "Balance Due",
      value: formatMoney(payload.balanceDue ?? payload.grandTotal),
      bold: true,
    });
  }

  for (const row of summaryRows) {
    if (row.accent) {
      page.drawRectangle({
        x: summaryLeftX - 8,
        y: y - 6,
        width: 238,
        height: 22,
        color: isBranded ? colorPrimary : rgb(0.93, 0.96, 1),
      });
    }

    const rowLabelColor = row.accent
      ? isBranded
        ? textOnPrimary
        : readableAccentOnWhite
      : colorText;
    const rowValueColor = row.accent
      ? isBranded
        ? primaryIsDark
          ? colorAccent
          : textOnPrimary
        : readableAccentOnWhite
      : colorText;

    page.drawText(row.label, {
      x: summaryLeftX,
      y,
      size: row.bold ? 10 : 9.5,
      font: row.bold ? fontBold : fontRegular,
      color: rowLabelColor,
    });
    drawRightText(
      page,
      row.value,
      pageWidth - margin - 6,
      y,
      row.bold ? fontBold : fontRegular,
      row.bold ? 10 : 9.5,
      rowValueColor
    );
    y -= row.accent ? 24 : 17;
  }

  // Notes & Terms
  if (payload.notes || payload.terms) {
    y -= 10;
    ensureSpace(70);

    if (payload.notes) {
      page.drawText("NOTES", {
        x: margin,
        y,
        size: 8.5,
        font: fontBold,
        color: colorMuted,
      });
      y -= 13;
      for (const line of wrapLines(payload.notes, fontRegular, 9, contentWidth)) {
        ensureSpace(16);
        page.drawText(line, {
          x: margin,
          y,
          size: 9,
          font: fontRegular,
          color: colorText,
        });
        y -= 12.5;
      }
      y -= 8;
    }

    if (payload.terms) {
      ensureSpace(30);
      page.drawText("TERMS & CONDITIONS", {
        x: margin,
        y,
        size: 8.5,
        font: fontBold,
        color: colorMuted,
      });
      y -= 13;
      for (const line of wrapLines(payload.terms, fontRegular, 9, contentWidth)) {
        ensureSpace(16);
        page.drawText(line, {
          x: margin,
          y,
          size: 9,
          font: fontRegular,
          color: colorMuted,
        });
        y -= 12.5;
      }
    }
  }

  // Pro / Enterprise Authorized Signatory Block
  if (
    isBranded &&
    (payload.branding?.signatoryName || payload.branding?.signatoryTitle)
  ) {
    y -= 18;
    ensureSpace(58);
    const sigRightX = pageWidth - margin;
    drawRightText(
      page,
      `For ${payload.business.name}`,
      sigRightX,
      y,
      fontBold,
      8.5,
      colorMuted
    );
    page.drawLine({
      start: { x: sigRightX - 150, y: y - 24 },
      end: { x: sigRightX, y: y - 24 },
      thickness: 0.75,
      color: colorPrimary,
    });
    if (payload.branding?.signatoryName) {
      drawRightText(
        page,
        payload.branding.signatoryName,
        sigRightX,
        y - 36,
        fontBold,
        9.5,
        colorText
      );
    }
    if (payload.branding?.signatoryTitle) {
      drawRightText(
        page,
        payload.branding.signatoryTitle,
        sigRightX,
        y - 48,
        fontRegular,
        8,
        colorMuted
      );
    }
  }

  // Footer on all pages
  const footerText =
    isBranded && payload.branding?.whiteLabelFooter
      ? `Official Document · ${payload.business.name}`
      : isBranded && payload.branding?.partnerBadgeLabel
      ? `${payload.business.name} (${payload.branding.partnerBadgeLabel}) · Powered by ServiceHub`
      : `Generated via ServiceHub for ${payload.business.name}`;

  const pages = pdfDoc.getPages();
  pages.forEach((p, idx) => {
    p.drawLine({
      start: { x: margin, y: 36 },
      end: { x: pageWidth - margin, y: 36 },
      thickness: 0.5,
      color: isBranded ? colorPrimary : colorBorder,
    });
    p.drawText(sanitize(footerText), {
      x: margin,
      y: 22,
      size: 8,
      font: fontRegular,
      color: colorMuted,
    });
    drawRightText(
      p,
      `Page ${idx + 1} of ${pages.length}`,
      pageWidth - margin,
      22,
      fontRegular,
      8,
      colorMuted
    );
  });

  return pdfDoc.save();
}
