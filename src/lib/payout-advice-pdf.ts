import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { round2 } from "@/lib/billing-math";
import type { IPayoutRequest } from "@/models/PayoutRequest";

export type PayoutAdviceInput = Pick<
  IPayoutRequest,
  | "payoutNumber"
  | "recipientType"
  | "recipientName"
  | "recipientEmail"
  | "amount"
  | "method"
  | "payoutDetails"
  | "status"
  | "transactionReference"
  | "adminNotes"
  | "createdAt"
  | "paidAt"
> & {
  batchCode?: string;
  tdsAmount?: number;
  netPayableAmount?: number;
  settlementChannel?: string;
};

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

function fmtDate(d?: Date | string | null): string {
  if (!d) return "-";
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return "-";
  return dt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function maskAccountNumber(acc?: string): string {
  const digits = (acc || "").replace(/\s+/g, "");
  if (!digits) return "Not Provided";
  if (digits.length <= 4) return digits;
  return `XXXX-XXXX-${digits.slice(-4)}`;
}

export async function generatePayoutAdvicePdfBuffer(
  payout: PayoutAdviceInput
): Promise<Uint8Array> {
  const platformName = (
    process.env.PLATFORM_LEGAL_NAME || "ServiceHub Technologies Pvt Ltd"
  ).trim();
  const platformGstin = (process.env.PLATFORM_GSTIN || "UNREGISTERED").trim();
  const platformAddress = (
    process.env.PLATFORM_ADDRESS || "Kolkata, West Bengal, India"
  ).trim();

  const grossAmount = round2(Number(payout.amount || 0));
  const tdsAmount = round2(Number(payout.tdsAmount || 0));
  const netPayable =
    payout.netPayableAmount && payout.netPayableAmount > 0
      ? round2(payout.netPayableAmount)
      : round2(Math.max(0, grossAmount - tdsAmount));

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

  // Top Obsidian Banner
  const headerH = 86;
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
    y: height - 34,
    size: 13.5,
    font: bold,
    color: white,
  });
  page.drawText(cleanPdf(`GSTIN: ${platformGstin}`), {
    x: margin,
    y: height - 50,
    size: 8.5,
    font: bold,
    color: acidLime,
  });
  page.drawText(cleanPdf(platformAddress), {
    x: margin,
    y: height - 65,
    size: 8,
    font: regular,
    color: rgb(0.75, 0.75, 0.78),
  });

  drawRight("PAYOUT ADVICE", width - margin, height - 36, 15, bold, acidLime);
  drawRight(
    `STATUS: ${payout.status.toUpperCase()}`,
    width - margin,
    height - 52,
    8.5,
    bold,
    white
  );
  drawRight(
    payout.batchCode ? `Batch: ${payout.batchCode}` : "Direct Settlement",
    width - margin,
    height - 66,
    7.5,
    regular,
    rgb(0.75, 0.75, 0.78)
  );

  // Two-column beneficiary & settlement metadata
  let y = height - headerH - 26;
  const colGap = 16;
  const leftW = contentW * 0.54;
  const rightW = contentW - leftW - colGap;
  const boxH = 112;

  const roleLabel =
    payout.recipientType === "business"
      ? "VERIFIED BUSINESS PARTNER"
      : payout.recipientType === "technician"
      ? "SERVICE TECHNICIAN"
      : "DELIVERY PARTNER";

  const details = payout.payoutDetails || {
    accountHolderName: payout.recipientName,
    upiId: "",
    bankName: "",
    accountNumber: "",
    ifscCode: "",
  };

  page.drawRectangle({
    x: margin,
    y: y - boxH,
    width: leftW,
    height: boxH,
    color: surface,
    borderColor: obsidian,
    borderWidth: 1,
  });
  page.drawText(`BENEFICIARY (${roleLabel})`, {
    x: margin + 12,
    y: y - 18,
    size: 7.5,
    font: bold,
    color: muted,
  });
  page.drawText(cleanPdf(payout.recipientName), {
    x: margin + 12,
    y: y - 35,
    size: 11,
    font: bold,
    color: obsidian,
  });
  page.drawText(cleanPdf(payout.recipientEmail || ""), {
    x: margin + 12,
    y: y - 50,
    size: 8,
    font: regular,
    color: muted,
  });

  if (payout.method === "upi") {
    page.drawText("Payout Mode: UPI Instant Transfer", {
      x: margin + 12,
      y: y - 70,
      size: 8.5,
      font: bold,
      color: obsidian,
    });
    page.drawText(
      cleanPdf(`Holder: ${details.accountHolderName || payout.recipientName}`),
      { x: margin + 12, y: y - 84, size: 8, font: regular, color: muted }
    );
    page.drawText(cleanPdf(`UPI ID: ${details.upiId || "-"}`), {
      x: margin + 12,
      y: y - 98,
      size: 8.5,
      font: bold,
      color: obsidian,
    });
  } else {
    page.drawText(
      cleanPdf(
        `Account Holder: ${details.accountHolderName || payout.recipientName}`
      ),
      { x: margin + 12, y: y - 68, size: 8.5, font: bold, color: obsidian }
    );
    page.drawText(
      cleanPdf(
        `Bank: ${details.bankName || "-"} | IFSC: ${details.ifscCode || "-"}`
      ),
      { x: margin + 12, y: y - 83, size: 8, font: regular, color: muted }
    );
    page.drawText(
      cleanPdf(`Account No.: ${maskAccountNumber(details.accountNumber)}`),
      { x: margin + 12, y: y - 98, size: 8.5, font: bold, color: obsidian }
    );
  }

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

  const channelLabel =
    payout.settlementChannel ||
    (payout.method === "upi" ? "UPI Transfer" : "NEFT / IMPS");

  const metaRows: Array<[string, string]> = [
    ["Payout Ref #", payout.payoutNumber],
    ["Requested On", fmtDate(payout.createdAt)],
    ["Settled On", fmtDate(payout.paidAt)],
    ["Channel", channelLabel],
    ["Bank UTR / Ref", payout.transactionReference || "Pending"],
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

  // Amount Breakdown Table
  y = y - boxH - 26;
  const thH = 26;
  page.drawRectangle({
    x: margin,
    y: y - thH,
    width: contentW,
    height: thH,
    color: obsidian,
  });
  page.drawText("SETTLEMENT COMPONENT", {
    x: margin + 12,
    y: y - 16,
    size: 8,
    font: bold,
    color: acidLime,
  });
  drawRight("AMOUNT (INR)", width - margin - 12, y - 16, 8, bold, acidLime);

  y -= thH;
  const breakdown: Array<[string, string, boolean]> = [
    ["Gross Wallet Withdrawal Requested", fmtInr(grossAmount), false],
    [
      "TDS Deducted (Sec 194-O / Applicable Tax)",
      tdsAmount > 0 ? `-${fmtInr(tdsAmount)}` : "INR 0.00",
      false,
    ],
    ["Net Amount Transferred to Beneficiary", fmtInr(netPayable), true],
  ];

  breakdown.forEach(([label, val, highlight]) => {
    const h = highlight ? 32 : 26;
    page.drawRectangle({
      x: margin,
      y: y - h,
      width: contentW,
      height: h,
      color: highlight ? obsidian : white,
      borderColor: obsidian,
      borderWidth: 0.75,
    });
    page.drawText(label, {
      x: margin + 12,
      y: y - (highlight ? 20 : 16),
      size: highlight ? 9.5 : 8.5,
      font: highlight ? bold : regular,
      color: highlight ? white : obsidian,
    });
    drawRight(
      val,
      width - margin - 12,
      y - (highlight ? 20 : 16),
      highlight ? 10.5 : 9,
      bold,
      highlight ? acidLime : obsidian
    );
    y -= h;
  });

  if (payout.adminNotes) {
    y -= 20;
    page.drawRectangle({
      x: margin,
      y: y - 42,
      width: contentW,
      height: 42,
      color: surface,
      borderColor: border,
      borderWidth: 0.75,
    });
    page.drawText("SETTLEMENT REMARKS", {
      x: margin + 12,
      y: y - 15,
      size: 7.5,
      font: bold,
      color: obsidian,
    });
    page.drawText(cleanPdf(payout.adminNotes).slice(0, 95), {
      x: margin + 12,
      y: y - 31,
      size: 8,
      font: regular,
      color: muted,
    });
  }

  // Footer
  page.drawLine({
    start: { x: margin, y: 60 },
    end: { x: width - margin, y: 60 },
    thickness: 0.75,
    color: border,
  });
  page.drawText(
    "This is an electronic Payout Advice generated by ServiceHub Settlements and requires no signature.",
    { x: margin, y: 44, size: 7.5, font: regular, color: muted }
  );

  return doc.save();
}
