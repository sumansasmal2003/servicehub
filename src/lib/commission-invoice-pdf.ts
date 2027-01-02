import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { round2 } from "@/lib/billing-math";
import {
  PLATFORM_COMMISSION_GST_RATE,
  type BusinessCommissionSummaryRow,
} from "@/lib/gst-export";

export interface CommissionInvoicePdfInput {
  month: string; // YYYY-MM
  periodLabel: string;
  businessSummary: BusinessCommissionSummaryRow;
  businessAddressLine?: string;
}

function getPlatformSupplierConfig() {
  const gstin = (process.env.PLATFORM_GSTIN || "UNREGISTERED")
    .trim()
    .toUpperCase();
  const stateCode = (
    process.env.PLATFORM_STATE_CODE ||
    (/^\d{2}/.test(gstin) ? gstin.slice(0, 2) : "19")
  ).trim();
  const stateName = (process.env.PLATFORM_STATE_NAME || "West Bengal").trim();

  return {
    legalName: (
      process.env.PLATFORM_LEGAL_NAME || "ServiceHub Marketplace"
    ).trim(),
    gstin,
    stateCode,
    stateName,
    address: (
      process.env.PLATFORM_ADDRESS || "Kolkata, West Bengal, India"
    ).trim(),
    email: (process.env.PLATFORM_EMAIL || "billing@servicehub.local").trim(),
  };
}

function resolveRecipientStateCode(
  gstin: string,
  stateName: string,
  fallbackCode: string
): string {
  const cleanGstin = (gstin || "").trim().toUpperCase();
  if (/^\d{2}[A-Z]{5}\d{4}[A-Z]/.test(cleanGstin)) {
    return cleanGstin.slice(0, 2);
  }
  const normalized = (stateName || "").trim().toLowerCase();
  const quickLookup: Record<string, string> = {
    "west bengal": "19",
    maharashtra: "27",
    karnataka: "29",
    delhi: "07",
    "tamil nadu": "33",
    gujarat: "24",
    "uttar pradesh": "09",
    telangana: "36",
    kerala: "32",
    rajasthan: "08",
    haryana: "06",
    punjab: "03",
    odisha: "21",
    bihar: "10",
    jharkhand: "20",
    assam: "18",
    "madhya pradesh": "23",
    "andhra pradesh": "37",
  };
  return quickLookup[normalized] || fallbackCode;
}

function formatInr(amount: number): string {
  return `INR ${round2(amount).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function monthEndDateString(month: string): string {
  const [yStr, mStr] = month.split("-");
  const lastDay = new Date(Date.UTC(Number(yStr), Number(mStr), 0));
  return lastDay.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function sanitizePdfText(text: string): string {
  return (text || "")
    .replace(/₹/g, "INR ")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function wrapLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const words = sanitizePdfText(text).split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function buildCommissionInvoiceNumber(
  month: string,
  businessId: string
): string {
  const compactMonth = month.replace("-", "");
  const bizSuffix = businessId.slice(-6).toUpperCase();
  return `SH-COMM-${compactMonth}-${bizSuffix}`;
}

export async function generateCommissionInvoicePdfBuffer(
  input: CommissionInvoicePdfInput
): Promise<{
  bytes: Uint8Array;
  invoiceNumber: string;
  grandTotal: number;
}> {
  const supplier = getPlatformSupplierConfig();
  const biz = input.businessSummary;

  const recipientStateCode = resolveRecipientStateCode(
    biz.businessGstin,
    biz.state,
    supplier.stateCode
  );
  const isInterState = recipientStateCode !== supplier.stateCode;

  const taxableCommission = round2(biz.platformCommission);
  const totalGst = round2(
    (taxableCommission * PLATFORM_COMMISSION_GST_RATE) / 100
  );
  const igst = isInterState ? totalGst : 0;
  const cgst = isInterState ? 0 : round2(totalGst / 2);
  const sgst = isInterState ? 0 : round2(totalGst - cgst);
  const invoiceGrandTotal = round2(taxableCommission + totalGst);

  const invoiceNumber = buildCommissionInvoiceNumber(
    input.month,
    biz.businessId
  );
  const issueDate = monthEndDateString(input.month);

  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4 Portrait
  const { width, height } = page.getSize();

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const obsidian = rgb(9 / 255, 9 / 255, 11 / 255);
  const acidLime = rgb(179 / 255, 252 / 255, 0);
  const surface = rgb(245 / 255, 246 / 255, 242 / 255);
  const muted = rgb(90 / 255, 90 / 255, 98 / 255);
  const border = rgb(205 / 255, 205 / 255, 210 / 255);
  const white = rgb(1, 1, 1);

  const margin = 42;
  const contentWidth = width - margin * 2;

  const drawRight = (
    text: string,
    rightX: number,
    y: number,
    size: number,
    font: PDFFont,
    color = obsidian
  ) => {
    const clean = sanitizePdfText(text);
    const w = font.widthOfTextAtSize(clean, size);
    page.drawText(clean, { x: rightX - w, y, size, font, color });
  };

  // Top Obsidian Header Banner
  const headerH = 88;
  page.drawRectangle({
    x: 0,
    y: height - headerH,
    width,
    height: headerH,
    color: obsidian,
  });
  page.drawRectangle({
    x: 0,
    y: height - headerH - 4,
    width,
    height: 4,
    color: acidLime,
  });

  page.drawText(sanitizePdfText(supplier.legalName.toUpperCase()), {
    x: margin,
    y: height - 34,
    size: 14,
    font: bold,
    color: white,
  });
  page.drawText(
    sanitizePdfText(`GSTIN: ${supplier.gstin} | State Code: ${supplier.stateCode}`),
    {
      x: margin,
      y: height - 52,
      size: 8.5,
      font: regular,
      color: acidLime,
    }
  );
  page.drawText(sanitizePdfText(`${supplier.address} | ${supplier.email}`), {
    x: margin,
    y: height - 67,
    size: 8,
    font: regular,
    color: rgb(0.75, 0.75, 0.78),
  });

  drawRight("TAX INVOICE", width - margin, height - 36, 15, bold, acidLime);
  drawRight(
    "ORIGINAL FOR RECIPIENT (ITC COPY)",
    width - margin,
    height - 52,
    7.5,
    bold,
    white
  );
  drawRight(
    `SAC 998599 - Marketplace Facilitation`,
    width - margin,
    height - 66,
    7.5,
    regular,
    rgb(0.75, 0.75, 0.78)
  );

  // Metadata + Recipient Two-Column Strip
  let y = height - headerH - 26;
  const colGap = 16;
  const leftW = contentWidth * 0.56;
  const rightW = contentWidth - leftW - colGap;
  const boxH = 104;

  // Left box: Billed To (Business)
  page.drawRectangle({
    x: margin,
    y: y - boxH,
    width: leftW,
    height: boxH,
    color: surface,
    borderColor: obsidian,
    borderWidth: 1,
  });
  page.drawText("BILLED TO (REGISTERED SELLER / BUSINESS)", {
    x: margin + 12,
    y: y - 18,
    size: 7.5,
    font: bold,
    color: muted,
  });
  page.drawText(sanitizePdfText(biz.businessName), {
    x: margin + 12,
    y: y - 34,
    size: 11,
    font: bold,
    color: obsidian,
  });
  page.drawText(sanitizePdfText(`GSTIN: ${biz.businessGstin}`), {
    x: margin + 12,
    y: y - 49,
    size: 8.5,
    font: bold,
    color: obsidian,
  });

  const recipientAddr =
    input.businessAddressLine ||
    [biz.city, biz.state].filter(Boolean).join(", ") ||
    "India";
  const addrLines = wrapLines(recipientAddr, regular, 8.5, leftW - 24).slice(
    0,
    2
  );
  addrLines.forEach((line, idx) => {
    page.drawText(line, {
      x: margin + 12,
      y: y - 64 - idx * 12,
      size: 8.5,
      font: regular,
      color: muted,
    });
  });
  page.drawText(
    sanitizePdfText(
      `Place of Supply: ${recipientStateCode} - ${biz.state || supplier.stateName} (${
        isInterState ? "Inter-State IGST" : "Intra-State CGST+SGST"
      })`
    ),
    {
      x: margin + 12,
      y: y - 92,
      size: 7.5,
      font: bold,
      color: obsidian,
    }
  );

  // Right box: Invoice Details
  const rightX = margin + leftW + colGap;
  page.drawRectangle({
    x: rightX,
    y: y - boxH,
    width: rightW,
    height: boxH,
    color: white,
    borderColor: obsidian,
    borderWidth: 1,
  });

  const metaRows: Array<[string, string]> = [
    ["Invoice No.", invoiceNumber],
    ["Invoice Date", issueDate],
    ["Billing Period", input.periodLabel],
    ["Reverse Charge", "No"],
    ["Status", "Settled via Payouts"],
  ];
  metaRows.forEach(([label, val], idx) => {
    const ry = y - 20 - idx * 17;
    page.drawText(label, {
      x: rightX + 10,
      y: ry,
      size: 8,
      font: regular,
      color: muted,
    });
    drawRight(val, rightX + rightW - 10, ry, 8, bold, obsidian);
  });

  // Activity Volume Strip
  y = y - boxH - 18;
  page.drawRectangle({
    x: margin,
    y: y - 34,
    width: contentWidth,
    height: 34,
    color: surface,
    borderColor: border,
    borderWidth: 0.75,
  });
  page.drawText(
    sanitizePdfText(
      `Period Activity Summary:  ${biz.ordersCount} Product Orders  |  ${biz.bookingsCount} Service Bookings  |  ${biz.amcCount} AMC Contracts  |  Gross GMV: ${formatInr(biz.grossGmv)}`
    ),
    {
      x: margin + 12,
      y: y - 21,
      size: 8.5,
      font: bold,
      color: obsidian,
    }
  );

  // Tax Line Items Table Header
  y = y - 54;
  const tableHeaderH = 26;
  page.drawRectangle({
    x: margin,
    y: y - tableHeaderH,
    width: contentWidth,
    height: tableHeaderH,
    color: obsidian,
  });

  const colDesc = margin + 10;
  const colSac = margin + 230;
  const colTaxableR = margin + 350;
  const colGstR = margin + 425;
  const colTotalR = width - margin - 10;

  page.drawText("DESCRIPTION OF SERVICE", {
    x: colDesc,
    y: y - 16,
    size: 7.5,
    font: bold,
    color: acidLime,
  });
  page.drawText("SAC", {
    x: colSac,
    y: y - 16,
    size: 7.5,
    font: bold,
    color: acidLime,
  });
  drawRight("TAXABLE VALUE", colTaxableR, y - 16, 7.5, bold, acidLime);
  drawRight(
    `GST (${PLATFORM_COMMISSION_GST_RATE}%)`,
    colGstR,
    y - 16,
    7.5,
    bold,
    acidLime
  );
  drawRight("TOTAL", colTotalR, y - 16, 7.5, bold, acidLime);

  // Main Line Row
  y -= tableHeaderH;
  const rowH = 54;
  page.drawRectangle({
    x: margin,
    y: y - rowH,
    width: contentWidth,
    height: rowH,
    color: white,
    borderColor: obsidian,
    borderWidth: 1,
  });

  page.drawText("Monthly Platform Facilitation & Commission Fee", {
    x: colDesc,
    y: y - 20,
    size: 9.5,
    font: bold,
    color: obsidian,
  });
  page.drawText(
    sanitizePdfText(
      `Marketplace lead, dispatch & payment commission for ${input.periodLabel}`
    ),
    {
      x: colDesc,
      y: y - 35,
      size: 7.5,
      font: regular,
      color: muted,
    }
  );
  page.drawText("998599", {
    x: colSac,
    y: y - 22,
    size: 9,
    font: bold,
    color: obsidian,
  });
  drawRight(formatInr(taxableCommission), colTaxableR, y - 22, 9, regular);
  drawRight(formatInr(totalGst), colGstR, y - 22, 9, regular);
  drawRight(formatInr(invoiceGrandTotal), colTotalR, y - 22, 9.5, bold);

  // Tax Breakup & Totals Box (Right-aligned)
  y = y - rowH - 22;
  const totalsW = 245;
  const totalsX = width - margin - totalsW;

  const summaryRows: Array<[string, string, boolean]> = [
    ["Taxable Commission Value", formatInr(taxableCommission), false],
    ...(isInterState
      ? [
          [
            `IGST @ ${PLATFORM_COMMISSION_GST_RATE}%`,
            formatInr(igst),
            false,
          ] as [string, string, boolean],
        ]
      : [
          [
            `CGST @ ${PLATFORM_COMMISSION_GST_RATE / 2}%`,
            formatInr(cgst),
            false,
          ] as [string, string, boolean],
          [
            `SGST @ ${PLATFORM_COMMISSION_GST_RATE / 2}%`,
            formatInr(sgst),
            false,
          ] as [string, string, boolean],
        ]),
    ["Total Invoice Value (ITC Eligible)", formatInr(invoiceGrandTotal), true],
  ];

  // Left side: Sec 52 TCS Reconciliation Box
  const tcsBoxW = contentWidth - totalsW - 18;
  const tcsBoxH = 98;
  page.drawRectangle({
    x: margin,
    y: y - tcsBoxH,
    width: tcsBoxW,
    height: tcsBoxH,
    color: surface,
    borderColor: border,
    borderWidth: 1,
  });
  page.drawText("RECONCILIATION NOTES (NON-INVOICE ITEMS)", {
    x: margin + 10,
    y: y - 16,
    size: 7.5,
    font: bold,
    color: obsidian,
  });

  const noteLines = [
    `1. Indicative E-Com TCS (Sec 52 @ 0.5%): ${formatInr(biz.ecomTcsAmount)}`,
    `2. Net Seller Settlement for Period: ${formatInr(biz.businessNetSettlement)}`,
    `3. Input Tax Credit (ITC) of ${formatInr(totalGst)} may be claimed`,
    `   in GSTR-3B upon reflection in GSTR-2B (subject to GST rules).`,
  ];
  noteLines.forEach((line, idx) => {
    page.drawText(sanitizePdfText(line), {
      x: margin + 10,
      y: y - 34 - idx * 14,
      size: 7.5,
      font: regular,
      color: muted,
    });
  });

  // Right side: Totals rows
  let ty = y;
  summaryRows.forEach(([label, value, highlight]) => {
    const h = highlight ? 28 : 22;
    page.drawRectangle({
      x: totalsX,
      y: ty - h,
      width: totalsW,
      height: h,
      color: highlight ? obsidian : white,
      borderColor: obsidian,
      borderWidth: 0.75,
    });
    page.drawText(label, {
      x: totalsX + 10,
      y: ty - (highlight ? 17 : 14),
      size: highlight ? 8.5 : 8,
      font: highlight ? bold : regular,
      color: highlight ? white : muted,
    });
    drawRight(
      value,
      totalsX + totalsW - 10,
      ty - (highlight ? 17 : 14),
      highlight ? 9.5 : 8.5,
      bold,
      highlight ? acidLime : obsidian
    );
    ty -= h;
  });

  // Footer
  page.drawLine({
    start: { x: margin, y: 62 },
    end: { x: width - margin, y: 62 },
    thickness: 0.75,
    color: border,
  });
  page.drawText(
    "This is a computer-generated GST Tax Invoice issued under SAC 998599 and does not require a physical signature.",
    {
      x: margin,
      y: 46,
      size: 7.5,
      font: regular,
      color: muted,
    }
  );
  drawRight(
    `Generated on ${new Date().toLocaleDateString("en-IN")}`,
    width - margin,
    46,
    7.5,
    regular,
    muted
  );

  const bytes = await doc.save();
  return { bytes, invoiceNumber, grandTotal: invoiceGrandTotal };
}
