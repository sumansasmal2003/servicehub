import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { round2 } from "@/lib/billing-math";
import type { ICreditNote } from "@/models/CreditNote";

export interface CreditNotePdfInput {
  creditNote: Pick<
    ICreditNote,
    | "creditNoteNumber"
    | "originalInvoiceNumber"
    | "originalInvoiceDate"
    | "referenceNumber"
    | "gstr1Bucket"
    | "supplierGstin"
    | "recipientGstin"
    | "recipientName"
    | "placeOfSupply"
    | "isInterState"
    | "reason"
    | "taxRate"
    | "taxableValue"
    | "igstAmount"
    | "cgstAmount"
    | "sgstAmount"
    | "noteValue"
    | "issuedAt"
  >;
  businessName: string;
  businessAddress: string;
  businessEmail: string;
  gatewayRefundId?: string;
  referralCreditRestored?: number;
}

function cleanText(raw: string): string {
  return (raw || "")
    .replace(/₹/g, "INR ")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatInr(amount: number): string {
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

export async function generateCreditNotePdfBuffer(
  input: CreditNotePdfInput
): Promise<Uint8Array> {
  const { creditNote: cn } = input;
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
    const safe = cleanText(text);
    const w = font.widthOfTextAtSize(safe, size);
    page.drawText(safe, { x: rightX - w, y, size, font, color });
  };

  // Top Banner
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

  page.drawText(cleanText(input.businessName.toUpperCase()), {
    x: margin,
    y: height - 34,
    size: 14,
    font: bold,
    color: white,
  });
  page.drawText(cleanText(`Supplier GSTIN: ${cn.supplierGstin}`), {
    x: margin,
    y: height - 51,
    size: 8.5,
    font: bold,
    color: acidLime,
  });
  page.drawText(
    cleanText(`${input.businessAddress} | ${input.businessEmail}`),
    {
      x: margin,
      y: height - 66,
      size: 8,
      font: regular,
      color: rgb(0.75, 0.75, 0.78),
    }
  );

  drawRight("GST CREDIT NOTE", width - margin, height - 36, 15, bold, acidLime);
  drawRight(
    `GSTR-1 SECTION: ${cn.gstr1Bucket}`,
    width - margin,
    height - 52,
    8,
    bold,
    white
  );
  drawRight(
    "Issued u/s 34 of CGST Act, 2017",
    width - margin,
    height - 66,
    7.5,
    regular,
    rgb(0.75, 0.75, 0.78)
  );

  // Two-column metadata block
  let y = height - headerH - 26;
  const colGap = 16;
  const leftW = contentW * 0.54;
  const rightW = contentW - leftW - colGap;
  const boxH = 104;

  page.drawRectangle({
    x: margin,
    y: y - boxH,
    width: leftW,
    height: boxH,
    color: surface,
    borderColor: obsidian,
    borderWidth: 1,
  });
  page.drawText("ISSUED TO (RECIPIENT)", {
    x: margin + 12,
    y: y - 18,
    size: 7.5,
    font: bold,
    color: muted,
  });
  page.drawText(cleanText(cn.recipientName), {
    x: margin + 12,
    y: y - 35,
    size: 11,
    font: bold,
    color: obsidian,
  });
  page.drawText(
    cleanText(`Recipient GSTIN: ${cn.recipientGstin || "UNREGISTERED (B2C)"}`),
    {
      x: margin + 12,
      y: y - 51,
      size: 8.5,
      font: bold,
      color: obsidian,
    }
  );
  page.drawText(cleanText(`Place of Supply: ${cn.placeOfSupply}`), {
    x: margin + 12,
    y: y - 67,
    size: 8.5,
    font: regular,
    color: muted,
  });
  page.drawText(
    cleanText(
      `Tax Regime: ${cn.isInterState ? "Inter-State (IGST)" : "Intra-State (CGST + SGST)"}`
    ),
    {
      x: margin + 12,
      y: y - 84,
      size: 8,
      font: bold,
      color: obsidian,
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
    ["Credit Note #", cn.creditNoteNumber],
    ["Issue Date", fmtDate(cn.issuedAt)],
    ["Original Invoice #", cn.originalInvoiceNumber],
    ["Original Inv Date", fmtDate(cn.originalInvoiceDate)],
    ["Order / Booking #", cn.referenceNumber],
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

  // Table Header
  y = y - boxH - 24;
  const thH = 26;
  page.drawRectangle({
    x: margin,
    y: y - thH,
    width: contentW,
    height: thH,
    color: obsidian,
  });

  const colDesc = margin + 10;
  const colRateR = margin + 275;
  const colTaxableR = margin + 365;
  const colTaxR = margin + 435;
  const colTotalR = width - margin - 10;

  page.drawText("ADJUSTMENT REASON / DESCRIPTION", {
    x: colDesc,
    y: y - 16,
    size: 7.5,
    font: bold,
    color: acidLime,
  });
  drawRight("GST RATE", colRateR, y - 16, 7.5, bold, acidLime);
  drawRight("TAXABLE VALUE", colTaxableR, y - 16, 7.5, bold, acidLime);
  drawRight("TAX REVERSED", colTaxR, y - 16, 7.5, bold, acidLime);
  drawRight("CREDIT TOTAL", colTotalR, y - 16, 7.5, bold, acidLime);

  // Main Row
  y -= thH;
  const rowH = 56;
  page.drawRectangle({
    x: margin,
    y: y - rowH,
    width: contentW,
    height: rowH,
    color: white,
    borderColor: obsidian,
    borderWidth: 1,
  });

  const totalTax = round2(cn.igstAmount + cn.cgstAmount + cn.sgstAmount);
  page.drawText("Refund / Post-Supply Credit Adjustment", {
    x: colDesc,
    y: y - 20,
    size: 9.5,
    font: bold,
    color: obsidian,
  });
  page.drawText(cleanText(cn.reason).slice(0, 62), {
    x: colDesc,
    y: y - 36,
    size: 7.5,
    font: regular,
    color: muted,
  });
  drawRight(`${cn.taxRate}%`, colRateR, y - 24, 9, regular);
  drawRight(formatInr(cn.taxableValue), colTaxableR, y - 24, 9, regular);
  drawRight(formatInr(totalTax), colTaxR, y - 24, 9, regular);
  drawRight(formatInr(cn.noteValue), colTotalR, y - 24, 9.5, bold);

  // Totals & Refund Settlement Notes
  y = y - rowH - 22;
  const totalsW = 240;
  const totalsX = width - margin - totalsW;

  const leftNoteW = contentW - totalsW - 18;
  page.drawRectangle({
    x: margin,
    y: y - 92,
    width: leftNoteW,
    height: 92,
    color: surface,
    borderColor: border,
    borderWidth: 1,
  });
  page.drawText("SETTLEMENT & REFUND REFERENCE", {
    x: margin + 10,
    y: y - 16,
    size: 7.5,
    font: bold,
    color: obsidian,
  });
  const settleLines = [
    `Gateway Refund ID: ${input.gatewayRefundId || "Settled / Adjusted"}`,
    `Referral Credits Restored: ${formatInr(input.referralCreditRestored || 0)}`,
    "Tax reversal reflected in supplier GSTR-1 CDNR/CDNUR/B2CS.",
  ];
  settleLines.forEach((line, idx) => {
    page.drawText(cleanText(line), {
      x: margin + 10,
      y: y - 34 - idx * 15,
      size: 7.5,
      font: regular,
      color: muted,
    });
  });

  const totalsRows: Array<[string, string, boolean]> = [
    ["Taxable Adjustment", formatInr(cn.taxableValue), false],
    ...(cn.isInterState
      ? [
          [`IGST @ ${cn.taxRate}%`, formatInr(cn.igstAmount), false] as [
            string,
            string,
            boolean,
          ],
        ]
      : [
          [`CGST @ ${cn.taxRate / 2}%`, formatInr(cn.cgstAmount), false] as [
            string,
            string,
            boolean,
          ],
          [`SGST @ ${cn.taxRate / 2}%`, formatInr(cn.sgstAmount), false] as [
            string,
            string,
            boolean,
          ],
        ]),
    ["Total Credit Note Value", formatInr(cn.noteValue), true],
  ];

  let ty = y;
  totalsRows.forEach(([label, val, hi]) => {
    const h = hi ? 28 : 22;
    page.drawRectangle({
      x: totalsX,
      y: ty - h,
      width: totalsW,
      height: h,
      color: hi ? obsidian : white,
      borderColor: obsidian,
      borderWidth: 0.75,
    });
    page.drawText(label, {
      x: totalsX + 10,
      y: ty - (hi ? 17 : 14),
      size: hi ? 8.5 : 8,
      font: hi ? bold : regular,
      color: hi ? white : muted,
    });
    drawRight(
      val,
      totalsX + totalsW - 10,
      ty - (hi ? 17 : 14),
      hi ? 9.5 : 8.5,
      bold,
      hi ? acidLime : obsidian
    );
    ty -= h;
  });

  // Footer
  page.drawLine({
    start: { x: margin, y: 60 },
    end: { x: width - margin, y: 60 },
    thickness: 0.75,
    color: border,
  });
  page.drawText(
    "Computer-generated GST Credit Note issued under Section 34 of the CGST Act, 2017.",
    { x: margin, y: 44, size: 7.5, font: regular, color: muted }
  );

  return doc.save();
}
