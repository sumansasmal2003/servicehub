import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { round2 } from "@/lib/billing-math";

export interface GrowthInvoicePdfInput {
  kind: "sponsored_campaign" | "business_subscription";
  invoiceNumber: string;
  referenceNumber: string; // BST-... or SUB-...
  sacCode: string;
  issuedAt: Date | string;
  paymentId: string;
  paymentMethod: string;
  business: {
    name: string;
    contactEmail: string;
    contactPhone: string;
    gstNumber?: string;
    addressLine: string;
    state: string;
  };
  lineDescription: string;
  periodSummary: string;
  baseAmount: number;
  discountOrCreditLabel?: string;
  discountOrCreditAmount: number;
  taxableAmount: number;
  taxRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  grandTotal: number;
  isInterstate: boolean;
}

function cleanPdf(raw: string): string {
  return (raw || "")
    .replace(/₹/g, "INR ")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function fmtInr(amount: number): string {
  return `INR ${round2(amount).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtDate(d: Date | string): string {
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return "-";
  return dt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export async function generateGrowthInvoicePdfBuffer(
  input: GrowthInvoicePdfInput
): Promise<Uint8Array> {
  const platformName = (
    process.env.PLATFORM_LEGAL_NAME || "ServiceHub Technologies Pvt Ltd"
  ).trim();
  const platformGstin = (process.env.PLATFORM_GSTIN || "UNREGISTERED").trim();
  const platformAddress = (
    process.env.PLATFORM_ADDRESS || "Kolkata, West Bengal, India"
  ).trim();
  const platformState = (process.env.PLATFORM_STATE || "West Bengal").trim();

  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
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
  const contentW = width - margin * 2;

  const drawRight = (
    text: string,
    rightX: number,
    y: number,
    size: number,
    font: PDFFont,
    color = obsidian
  ) => {
    const safe = cleanPdf(text);
    const w = font.widthOfTextAtSize(safe, size);
    page.drawText(safe, { x: rightX - w, y, size, font, color });
  };

  // Header Banner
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

  page.drawText(cleanPdf(platformName.toUpperCase()), {
    x: margin,
    y: height - 32,
    size: 13,
    font: bold,
    color: white,
  });
  page.drawText(
    cleanPdf(`GSTIN: ${platformGstin} | State: ${platformState}`),
    {
      x: margin,
      y: height - 48,
      size: 8.5,
      font: bold,
      color: acidLime,
    }
  );
  page.drawText(cleanPdf(platformAddress), {
    x: margin,
    y: height - 64,
    size: 8,
    font: regular,
    color: rgb(0.75, 0.75, 0.78),
  });

  drawRight("TAX INVOICE (B2B)", width - margin, height - 34, 14, bold, acidLime);
  drawRight(
    input.kind === "sponsored_campaign"
      ? "SPONSORED LISTING AD"
      : "PRO SELLER SUBSCRIPTION",
    width - margin,
    height - 50,
    8.5,
    bold,
    white
  );
  drawRight(
    "STATUS: PAID",
    width - margin,
    height - 65,
    8,
    bold,
    acidLime
  );

  // Two-column billed-to & invoice metadata
  let y = height - headerH - 26;
  const colGap = 16;
  const leftW = contentW * 0.54;
  const rightW = contentW - leftW - colGap;
  const boxH = 112;

  page.drawRectangle({
    x: margin,
    y: y - boxH,
    width: leftW,
    height: boxH,
    color: surface,
    borderColor: obsidian,
    borderWidth: 1,
  });
  page.drawText("BILLED TO (BUSINESS PARTNER)", {
    x: margin + 12,
    y: y - 18,
    size: 7.5,
    font: bold,
    color: muted,
  });
  page.drawText(cleanPdf(input.business.name), {
    x: margin + 12,
    y: y - 35,
    size: 11,
    font: bold,
    color: obsidian,
  });
  page.drawText(
    cleanPdf(`GSTIN: ${input.business.gstNumber || "Unregistered"}`),
    {
      x: margin + 12,
      y: y - 50,
      size: 8.5,
      font: bold,
      color: obsidian,
    }
  );
  page.drawText(cleanPdf(input.business.addressLine).slice(0, 56), {
    x: margin + 12,
    y: y - 66,
    size: 8,
    font: regular,
    color: muted,
  });
  page.drawText(
    cleanPdf(`Place of Supply: ${input.business.state || platformState}`),
    {
      x: margin + 12,
      y: y - 81,
      size: 8,
      font: bold,
      color: obsidian,
    }
  );
  page.drawText(
    cleanPdf(
      `${input.business.contactEmail} | ${input.business.contactPhone}`
    ).slice(0, 54),
    {
      x: margin + 12,
      y: y - 96,
      size: 7.5,
      font: regular,
      color: muted,
    }
  );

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
    ["Invoice No.", input.invoiceNumber],
    ["Reference #", input.referenceNumber],
    ["Invoice Date", fmtDate(input.issuedAt)],
    ["SAC Code", input.sacCode],
    ["Razorpay ID", input.paymentId || "Settled"],
  ];

  metaRows.forEach(([label, val], idx) => {
    const ry = y - 20 - idx * 19;
    page.drawText(label, {
      x: rightX + 10,
      y: ry,
      size: 8,
      font: regular,
      color: muted,
    });
    drawRight(val, rightX + rightW - 10, ry, 8, bold, obsidian);
  });

  // Item Table
  y = y - boxH - 26;
  const thH = 26;
  page.drawRectangle({
    x: margin,
    y: y - thH,
    width: contentW,
    height: thH,
    color: obsidian,
  });
  page.drawText("DESCRIPTION OF SERVICE", {
    x: margin + 12,
    y: y - 16,
    size: 8,
    font: bold,
    color: acidLime,
  });
  drawRight("SAC", width - margin - 110, y - 16, 8, bold, acidLime);
  drawRight("AMOUNT (INR)", width - margin - 12, y - 16, 8, bold, acidLime);

  y -= thH;
  const itemH = 44;
  page.drawRectangle({
    x: margin,
    y: y - itemH,
    width: contentW,
    height: itemH,
    color: white,
    borderColor: obsidian,
    borderWidth: 0.75,
  });
  page.drawText(cleanPdf(input.lineDescription).slice(0, 68), {
    x: margin + 12,
    y: y - 18,
    size: 9,
    font: bold,
    color: obsidian,
  });
  page.drawText(cleanPdf(input.periodSummary).slice(0, 76), {
    x: margin + 12,
    y: y - 33,
    size: 7.5,
    font: regular,
    color: muted,
  });
  drawRight(input.sacCode, width - margin - 110, y - 22, 8.5, regular, muted);
  drawRight(fmtInr(input.baseAmount), width - margin - 12, y - 22, 9, bold, obsidian);
  y -= itemH;

  // Tax & Grand Total Summary
  const summaryRows: Array<[string, string, boolean]> = [];
  if (input.discountOrCreditAmount > 0) {
    summaryRows.push([
      input.discountOrCreditLabel || "Discount / Proration Credit",
      `-${fmtInr(input.discountOrCreditAmount)}`,
      false,
    ]);
  }
  summaryRows.push(["Taxable Value", fmtInr(input.taxableAmount), false]);

  if (input.isInterstate) {
    summaryRows.push([
      `IGST (${input.taxRate}%)`,
      fmtInr(input.igstAmount),
      false,
    ]);
  } else {
    const halfRate = round2(input.taxRate / 2);
    summaryRows.push([
      `CGST (${halfRate}%)`,
      fmtInr(input.cgstAmount),
      false,
    ]);
    summaryRows.push([
      `SGST (${halfRate}%)`,
      fmtInr(input.sgstAmount),
      false,
    ]);
  }
  summaryRows.push(["TOTAL PAID (INCL. GST)", fmtInr(input.grandTotal), true]);

  summaryRows.forEach(([label, val, highlight]) => {
    const h = highlight ? 32 : 24;
    page.drawRectangle({
      x: margin,
      y: y - h,
      width: contentW,
      height: h,
      color: highlight ? obsidian : surface,
      borderColor: obsidian,
      borderWidth: 0.75,
    });
    page.drawText(label, {
      x: margin + 12,
      y: y - (highlight ? 20 : 15),
      size: highlight ? 9.5 : 8.5,
      font: highlight ? bold : regular,
      color: highlight ? white : obsidian,
    });
    drawRight(
      val,
      width - margin - 12,
      y - (highlight ? 20 : 15),
      highlight ? 10.5 : 8.5,
      bold,
      highlight ? acidLime : obsidian
    );
    y -= h;
  });

  // Footer
  page.drawLine({
    start: { x: margin, y: 64 },
    end: { x: width - margin, y: 64 },
    thickness: 0.75,
    color: border,
  });
  page.drawText(
    cleanPdf(
      `Payment Method: ${(input.paymentMethod || "Razorpay Online").toUpperCase()} | Electronically generated B2B Tax Invoice — No signature required.`
    ),
    { x: margin, y: 46, size: 7.5, font: regular, color: muted }
  );

  return doc.save();
}
