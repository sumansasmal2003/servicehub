import ExcelJS from "exceljs";
import mongoose from "mongoose";
import { round2 } from "@/lib/billing-math";
import { AmcSubscription } from "@/models/AmcSubscription";
import { Booking } from "@/models/Booking";
import { Business } from "@/models/Business";
import { CreditNote } from "@/models/CreditNote";
import { Invoice } from "@/models/Invoice";
import { Order } from "@/models/Order";

export const PLATFORM_COMMISSION_GST_RATE = 18; // SAC 998599 (18% GST on marketplace fee)
export const ECOM_TCS_RATE = 0.5; // Sec 52 CGST Act (0.5% total: 0.25% CGST + 0.25% SGST or 0.5% IGST)
export const B2CL_THRESHOLD_INR = 250000;

const GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

const STATE_CODE_MAP: Record<string, string> = {
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra",
  "28": "Andhra Pradesh (Old)",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman and Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh",
  "38": "Ladakh",
};

const STATE_NAME_TO_CODE = new Map<string, string>(
  Object.entries(STATE_CODE_MAP).map(([code, name]) => [
    name.toLowerCase(),
    code,
  ])
);
STATE_NAME_TO_CODE.set("orissa", "21");
STATE_NAME_TO_CODE.set("wb", "19");
STATE_NAME_TO_CODE.set("mh", "27");
STATE_NAME_TO_CODE.set("ka", "29");
STATE_NAME_TO_CODE.set("tn", "33");
STATE_NAME_TO_CODE.set("dl", "07");
STATE_NAME_TO_CODE.set("up", "09");
STATE_NAME_TO_CODE.set("gj", "24");

export function resolveMonthWindow(monthParam?: string | null): {
  month: string;
  start: Date;
  end: Date;
  label: string;
} {
  const now = new Date();
  const fallback = `${now.getUTCFullYear()}-${String(
    now.getUTCMonth() + 1
  ).padStart(2, "0")}`;
  const month =
    monthParam && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam.trim())
      ? monthParam.trim()
      : fallback;

  const [yearStr, monthStr] = month.split("-");
  const year = Number(yearStr);
  const mIdx = Number(monthStr) - 1;

  const start = new Date(Date.UTC(year, mIdx, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, mIdx + 1, 1, 0, 0, 0, 0));
  const label = start.toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  return { month, start, end, label };
}

function normalizeGstin(raw?: string | null): string {
  const clean = (raw || "").trim().toUpperCase().replace(/\s+/g, "");
  return GSTIN_REGEX.test(clean) ? clean : "";
}

function detectStateCode(params: {
  gstin?: string | null;
  stateName?: string | null;
  addressText?: string | null;
  fallbackCode?: string;
}): string {
  const validGstin = normalizeGstin(params.gstin);
  if (validGstin) {
    const prefix = validGstin.slice(0, 2);
    if (STATE_CODE_MAP[prefix]) return prefix;
  }

  const cleanState = (params.stateName || "").trim().toLowerCase();
  if (cleanState && STATE_NAME_TO_CODE.has(cleanState)) {
    return STATE_NAME_TO_CODE.get(cleanState)!;
  }

  const addr = (params.addressText || "").toLowerCase();
  if (addr) {
    for (const [name, code] of STATE_NAME_TO_CODE.entries()) {
      if (name.length >= 4 && addr.includes(name)) {
        return code;
      }
    }
  }

  return params.fallbackCode || "19";
}

function formatPlaceOfSupply(stateCode: string): string {
  return `${stateCode}-${STATE_CODE_MAP[stateCode] || "Other Territory"}`;
}

function formatGstDate(dateValue: Date | string): string {
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return "";
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${dd}-${months[d.getUTCMonth()]}-${d.getUTCFullYear()}`;
}

export function sanitizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function rowsToCsv(
  headers: string[],
  rows: Array<Array<string | number>>
): string {
  const lines = [
    headers.map(sanitizeCsvCell).join(","),
    ...rows.map((r) => r.map(sanitizeCsvCell).join(",")),
  ];
  // UTF-8 BOM ensures Excel parses ₹ and Unicode cleanly
  return `\uFEFF${lines.join("\r\n")}`;
}

// ============================================================================
// GSTR-1 DATA STRUCTURES & GENERATOR (BUSINESS PORTAL)
// ============================================================================

export interface Gstr1B2bRow {
  recipientGstin: string;
  receiverName: string;
  invoiceNumber: string;
  invoiceDate: string;
  invoiceValue: number;
  placeOfSupply: string;
  reverseCharge: "N";
  invoiceType: "Regular B2B";
  taxRate: number;
  taxableValue: number;
  igstAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  cessAmount: number;
}

export interface Gstr1B2clRow {
  invoiceNumber: string;
  invoiceDate: string;
  invoiceValue: number;
  placeOfSupply: string;
  taxRate: number;
  taxableValue: number;
  igstAmount: number;
  cessAmount: number;
}

export interface Gstr1B2csRow {
  supplyType: "OE";
  placeOfSupply: string;
  taxRate: number;
  taxableValue: number;
  igstAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  cessAmount: number;
  invoiceCount: number;
}

export interface Gstr1CdnrRow {
  recipientGstin: string;
  receiverName: string;
  noteNumber: string;
  noteDate: string;
  noteType: "C";
  placeOfSupply: string;
  reverseCharge: "N";
  noteSupplyType: "Regular B2B";
  noteValue: number;
  taxRate: number;
  taxableValue: number;
  igstAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  cessAmount: number;
}

export interface Gstr1CdnurRow {
  urType: "B2CL";
  noteNumber: string;
  noteDate: string;
  noteType: "C";
  placeOfSupply: string;
  noteValue: number;
  taxRate: number;
  taxableValue: number;
  igstAmount: number;
  cessAmount: number;
}

export interface Gstr1HsnRow {
  hsnCode: string;
  description: string;
  uqc: string;
  totalQuantity: number;
  totalValue: number;
  taxRate: number;
  taxableValue: number;
  igstAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  cessAmount: number;
}

export interface Gstr1Report {
  month: string;
  periodLabel: string;
  business: {
    id: string;
    name: string;
    gstin: string;
    stateCode: string;
    placeOfSupply: string;
    isGstRegistered: boolean;
  };
  summary: {
    totalInvoices: number;
    voidInvoices: number;
    b2bCount: number;
    b2clCount: number;
    b2csInvoiceCount: number;
    cdnrCount: number;
    cdnurCount: number;
    totalCreditNoteValue: number;
    totalTaxableValue: number;
    totalIgst: number;
    totalCgst: number;
    totalSgst: number;
    totalTax: number;
    totalInvoiceValue: number;
  };
  b2b: Gstr1B2bRow[];
  b2cl: Gstr1B2clRow[];
  b2cs: Gstr1B2csRow[];
  cdnr: Gstr1CdnrRow[];
  cdnur: Gstr1CdnurRow[];
  hsn: Gstr1HsnRow[];
  docsIssued: {
    natureOfDocument: string;
    srNoFrom: string;
    srNoTo: string;
    totalNumber: number;
    cancelled: number;
    netIssued: number;
  };
}

export async function generateBusinessGstr1Report(
  businessId: string | mongoose.Types.ObjectId,
  monthParam?: string | null
): Promise<Gstr1Report> {
  const { month, start, end, label } = resolveMonthWindow(monthParam);

  const [business, allInvoices, periodCreditNotes] = await Promise.all([
    Business.findById(businessId)
      .select("name address taxConfig")
      .lean(),
    Invoice.find({
      businessId,
      createdAt: { $gte: start, $lt: end },
    })
      .sort({ createdAt: 1, invoiceNumber: 1 })
      .lean(),
    CreditNote.find({
      businessId,
      issuedAt: { $gte: start, $lt: end },
    })
      .sort({ issuedAt: 1 })
      .lean(),
  ]);

  if (!business) {
    throw new Error("Business not found.");
  }

  const taxCfg = (business.taxConfig || {}) as {
    isGstRegistered?: boolean;
    gstNumber?: string;
    gstin?: string;
  };
  const supplierGstin = normalizeGstin(taxCfg.gstNumber || taxCfg.gstin || "");
  const supplierStateCode = detectStateCode({
    gstin: supplierGstin,
    stateName: business.address?.state,
    fallbackCode: "19",
  });

  const voidInvoices = allInvoices.filter((inv) => inv.status === "void");
  const validInvoices = allInvoices.filter((inv) => inv.status !== "void");

  const b2b: Gstr1B2bRow[] = [];
  const b2cl: Gstr1B2clRow[] = [];
  const b2csMap = new Map<string, Gstr1B2csRow>();
  const hsnMap = new Map<string, Gstr1HsnRow>();
  const cdnr: Gstr1CdnrRow[] = [];
  const cdnur: Gstr1CdnurRow[] = [];

  let totalTaxableValue = 0;
  let totalIgst = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalInvoiceValue = 0;
  let totalCreditNoteValue = 0;
  let b2csInvoiceCount = 0;

  for (const inv of validInvoices) {
    const custSnap = inv.customerSnapshot || {
      name: "Customer",
      address: "",
      gstNumber: "",
    };
    const recipientGstin = normalizeGstin(custSnap.gstNumber);
    const posCode = detectStateCode({
      gstin: recipientGstin,
      addressText: custSnap.address,
      fallbackCode: supplierStateCode,
    });
    const placeOfSupply = formatPlaceOfSupply(posCode);
    const isInterState = posCode !== supplierStateCode;

    const invGrandTotal = round2(Number(inv.grandTotal || 0));
    const invDiscount = round2(Number(inv.discountAmount || 0));
    const lineItems = Array.isArray(inv.lineItems) ? inv.lineItems : [];

    // Compute pre-discount line sum to allocate invoice-level discount proportionally across tax rates
    const rawLineBaseSum = round2(
      lineItems.reduce(
        (sum, li) =>
          sum + round2(Number(li.quantity || 1) * Number(li.unitPrice || 0)),
        0
      )
    );

    // Group invoice lines by taxRate for B2B / B2CL / B2CS
    const rateBuckets = new Map<
      number,
      { taxable: number; igst: number; cgst: number; sgst: number }
    >();

    for (const li of lineItems) {
      const qty = Number(li.quantity || 1);
      const unitPrice = Number(li.unitPrice || 0);
      const rate = round2(Number(li.taxRate || 0));
      const rawBase = round2(qty * unitPrice);
      const discountShare =
        rawLineBaseSum > 0 && invDiscount > 0
          ? round2((invDiscount * rawBase) / rawLineBaseSum)
          : 0;
      const taxable = round2(Math.max(0, rawBase - discountShare));
      const taxAmt = round2((taxable * rate) / 100);
      const igst = isInterState ? taxAmt : 0;
      const cgst = isInterState ? 0 : round2(taxAmt / 2);
      const sgst = isInterState ? 0 : round2(taxAmt - cgst);

      const b = rateBuckets.get(rate) ?? {
        taxable: 0,
        igst: 0,
        cgst: 0,
        sgst: 0,
      };
      b.taxable = round2(b.taxable + taxable);
      b.igst = round2(b.igst + igst);
      b.cgst = round2(b.cgst + cgst);
      b.sgst = round2(b.sgst + sgst);
      rateBuckets.set(rate, b);

      // HSN / SAC bucket
      const isProduct = li.itemType === "product";
      const hsnCode = isProduct ? "84159000" : "998729";
      const hsnDesc = isProduct
        ? "Parts, Hardware & Goods"
        : "Repair, Maintenance & Installation Services";
      const uqc = isProduct ? "NOS-NUMBERS" : "OTH-OTHERS";
      const hsnKey = `${hsnCode}__${rate}`;

      const hsnRow = hsnMap.get(hsnKey) ?? {
        hsnCode,
        description: hsnDesc,
        uqc,
        totalQuantity: 0,
        totalValue: 0,
        taxRate: rate,
        taxableValue: 0,
        igstAmount: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        cessAmount: 0,
      };
      hsnRow.totalQuantity = round2(hsnRow.totalQuantity + qty);
      hsnRow.taxableValue = round2(hsnRow.taxableValue + taxable);
      hsnRow.igstAmount = round2(hsnRow.igstAmount + igst);
      hsnRow.cgstAmount = round2(hsnRow.cgstAmount + cgst);
      hsnRow.sgstAmount = round2(hsnRow.sgstAmount + sgst);
      hsnRow.totalValue = round2(hsnRow.totalValue + taxable + taxAmt);
      hsnMap.set(hsnKey, hsnRow);
    }

    // Fallback if invoice had no lineItems array
    if (rateBuckets.size === 0) {
      const taxable = round2(
        Math.max(0, Number(inv.subtotal || 0) - invDiscount)
      );
      const taxAmt = round2(Number(inv.taxTotal || 0));
      const inferredRate =
        taxable > 0 ? round2((taxAmt / taxable) * 100) : 0;
      const igst = isInterState ? taxAmt : 0;
      const cgst = isInterState ? 0 : round2(taxAmt / 2);
      const sgst = isInterState ? 0 : round2(taxAmt - cgst);
      rateBuckets.set(inferredRate, { taxable, igst, cgst, sgst });
    }

    totalInvoiceValue = round2(totalInvoiceValue + invGrandTotal);
    const invDateStr = formatGstDate(inv.createdAt);

    if (recipientGstin) {
      for (const [rate, bucket] of rateBuckets.entries()) {
        b2b.push({
          recipientGstin,
          receiverName: custSnap.name || "Registered Customer",
          invoiceNumber: inv.invoiceNumber,
          invoiceDate: invDateStr,
          invoiceValue: invGrandTotal,
          placeOfSupply,
          reverseCharge: "N",
          invoiceType: "Regular B2B",
          taxRate: rate,
          taxableValue: bucket.taxable,
          igstAmount: bucket.igst,
          cgstAmount: bucket.cgst,
          sgstAmount: bucket.sgst,
          cessAmount: 0,
        });
        totalTaxableValue = round2(totalTaxableValue + bucket.taxable);
        totalIgst = round2(totalIgst + bucket.igst);
        totalCgst = round2(totalCgst + bucket.cgst);
        totalSgst = round2(totalSgst + bucket.sgst);
      }
    } else if (isInterState && invGrandTotal > B2CL_THRESHOLD_INR) {
      for (const [rate, bucket] of rateBuckets.entries()) {
        b2cl.push({
          invoiceNumber: inv.invoiceNumber,
          invoiceDate: invDateStr,
          invoiceValue: invGrandTotal,
          placeOfSupply,
          taxRate: rate,
          taxableValue: bucket.taxable,
          igstAmount: bucket.igst,
          cessAmount: 0,
        });
        totalTaxableValue = round2(totalTaxableValue + bucket.taxable);
        totalIgst = round2(totalIgst + bucket.igst);
      }
    } else {
      b2csInvoiceCount += 1;
      for (const [rate, bucket] of rateBuckets.entries()) {
        const key = `${placeOfSupply}__${rate}`;
        const existing = b2csMap.get(key) ?? {
          supplyType: "OE" as const,
          placeOfSupply,
          taxRate: rate,
          taxableValue: 0,
          igstAmount: 0,
          cgstAmount: 0,
          sgstAmount: 0,
          cessAmount: 0,
          invoiceCount: 0,
        };
        existing.taxableValue = round2(existing.taxableValue + bucket.taxable);
        existing.igstAmount = round2(existing.igstAmount + bucket.igst);
        existing.cgstAmount = round2(existing.cgstAmount + bucket.cgst);
        existing.sgstAmount = round2(existing.sgstAmount + bucket.sgst);
        existing.invoiceCount += 1;
        b2csMap.set(key, existing);

        totalTaxableValue = round2(totalTaxableValue + bucket.taxable);
        totalIgst = round2(totalIgst + bucket.igst);
        totalCgst = round2(totalCgst + bucket.cgst);
        totalSgst = round2(totalSgst + bucket.sgst);
      }
    }
  }

  // Apply Section 34 Credit Notes (CDNR, CDNUR, and B2CS net adjustment)
  for (const cn of periodCreditNotes) {
    const cnNoteVal = round2(Number(cn.noteValue || 0));
    const cnTaxable = round2(Number(cn.taxableValue || 0));
    const cnIgst = round2(Number(cn.igstAmount || 0));
    const cnCgst = round2(Number(cn.cgstAmount || 0));
    const cnSgst = round2(Number(cn.sgstAmount || 0));
    const cnRate = round2(Number(cn.taxRate || 0));

    totalCreditNoteValue = round2(totalCreditNoteValue + cnNoteVal);
    const noteDate = formatGstDate(cn.issuedAt);

    if (cn.gstr1Bucket === "CDNR" && cn.recipientGstin) {
      cdnr.push({
        recipientGstin: cn.recipientGstin,
        receiverName: cn.recipientName,
        noteNumber: cn.creditNoteNumber,
        noteDate,
        noteType: "C",
        placeOfSupply: cn.placeOfSupply,
        reverseCharge: "N",
        noteSupplyType: "Regular B2B",
        noteValue: cnNoteVal,
        taxRate: cnRate,
        taxableValue: cnTaxable,
        igstAmount: cnIgst,
        cgstAmount: cnCgst,
        sgstAmount: cnSgst,
        cessAmount: round2(Number(cn.cessAmount || 0)),
      });
    } else if (cn.gstr1Bucket === "CDNUR") {
      cdnur.push({
        urType: "B2CL",
        noteNumber: cn.creditNoteNumber,
        noteDate,
        noteType: "C",
        placeOfSupply: cn.placeOfSupply,
        noteValue: cnNoteVal,
        taxRate: cnRate,
        taxableValue: cnTaxable,
        igstAmount: cnIgst,
        cessAmount: round2(Number(cn.cessAmount || 0)),
      });
    } else {
      // B2CS_ADJ: per GST rules, unregistered B2CS credit notes net directly against B2CS
      const key = `${cn.placeOfSupply}__${cnRate}`;
      const bucket = b2csMap.get(key) ?? {
        supplyType: "OE" as const,
        placeOfSupply: cn.placeOfSupply,
        taxRate: cnRate,
        taxableValue: 0,
        igstAmount: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        cessAmount: 0,
        invoiceCount: 0,
      };
      bucket.taxableValue = round2(bucket.taxableValue - cnTaxable);
      bucket.igstAmount = round2(bucket.igstAmount - cnIgst);
      bucket.cgstAmount = round2(bucket.cgstAmount - cnCgst);
      bucket.sgstAmount = round2(bucket.sgstAmount - cnSgst);
      b2csMap.set(key, bucket);
    }

    // Reduce net output tax summary by issued credit notes
    totalTaxableValue = round2(totalTaxableValue - cnTaxable);
    totalIgst = round2(totalIgst - cnIgst);
    totalCgst = round2(totalCgst - cnCgst);
    totalSgst = round2(totalSgst - cnSgst);
  }

  const b2cs = Array.from(b2csMap.values()).sort(
    (a, b) =>
      a.placeOfSupply.localeCompare(b.placeOfSupply) || a.taxRate - b.taxRate
  );
  const hsn = Array.from(hsnMap.values()).sort(
    (a, b) => a.hsnCode.localeCompare(b.hsnCode) || a.taxRate - b.taxRate
  );

  return {
    month,
    periodLabel: label,
    business: {
      id: business._id.toString(),
      name: business.name,
      gstin: supplierGstin || "UNREGISTERED",
      stateCode: supplierStateCode,
      placeOfSupply: formatPlaceOfSupply(supplierStateCode),
      isGstRegistered: Boolean(taxCfg.isGstRegistered || supplierGstin),
    },
    summary: {
      totalInvoices: validInvoices.length,
      voidInvoices: voidInvoices.length,
      b2bCount: b2b.length,
      b2clCount: b2cl.length,
      b2csInvoiceCount,
      cdnrCount: cdnr.length,
      cdnurCount: cdnur.length,
      totalCreditNoteValue,
      totalTaxableValue,
      totalIgst,
      totalCgst,
      totalSgst,
      totalTax: round2(totalIgst + totalCgst + totalSgst),
      totalInvoiceValue,
    },
    b2b,
    b2cl,
    b2cs,
    cdnr,
    cdnur,
    hsn,
    docsIssued: {
      natureOfDocument: "Invoices for outward supply",
      srNoFrom: allInvoices[0]?.invoiceNumber || "—",
      srNoTo: allInvoices[allInvoices.length - 1]?.invoiceNumber || "—",
      totalNumber: allInvoices.length,
      cancelled: voidInvoices.length,
      netIssued: validInvoices.length,
    },
  };
}

// ============================================================================
// MONTHLY COMMISSION STATEMENT GENERATOR (BUSINESS & ADMIN)
// ============================================================================

export interface CommissionLedgerRow {
  date: string;
  sourceType: "order" | "booking" | "amc";
  referenceNumber: string;
  businessId: string;
  businessName: string;
  businessGstin: string;
  paymentStatus: string;
  grossAmount: number;
  taxCollected: number;
  promoDiscount: number;
  commissionRate: number;
  platformCommission: number;
  gstOnCommission: number;
  ecomTcsAmount: number;
  technicianPayout: number;
  businessNetSettlement: number;
}

export interface BusinessCommissionSummaryRow {
  businessId: string;
  businessName: string;
  businessGstin: string;
  city: string;
  state: string;
  ordersCount: number;
  bookingsCount: number;
  amcCount: number;
  grossGmv: number;
  taxCollected: number;
  promoDiscount: number;
  platformCommission: number;
  gstOnCommission: number;
  ecomTcsAmount: number;
  technicianPayout: number;
  businessNetSettlement: number;
}

export interface MonthlyCommissionStatement {
  month: string;
  periodLabel: string;
  totals: {
    transactionsCount: number;
    ordersCount: number;
    bookingsCount: number;
    amcCount: number;
    grossGmv: number;
    taxCollected: number;
    promoDiscount: number;
    platformCommission: number;
    gstOnCommission: number;
    totalPlatformRevenueWithGst: number;
    ecomTcsAmount: number;
    technicianPayout: number;
    businessNetSettlement: number;
  };
  byBusiness: BusinessCommissionSummaryRow[];
  transactions: CommissionLedgerRow[];
}

export async function generateMonthlyCommissionStatement(params: {
  month?: string | null;
  businessId?: string | mongoose.Types.ObjectId;
}): Promise<MonthlyCommissionStatement> {
  const { month, start, end, label } = resolveMonthWindow(params.month);

  const bizMatch = params.businessId
    ? { businessId: new mongoose.Types.ObjectId(params.businessId.toString()) }
    : {};

  const [orders, bookings, amcs, businesses] = await Promise.all([
    Order.find({
      ...bizMatch,
      createdAt: { $gte: start, $lt: end },
      fulfillmentStatus: { $ne: "cancelled" },
    })
      .sort({ createdAt: 1 })
      .lean(),
    Booking.find({
      ...bizMatch,
      createdAt: { $gte: start, $lt: end },
      status: { $ne: "cancelled" },
    })
      .sort({ createdAt: 1 })
      .lean(),
    AmcSubscription.find({
      ...bizMatch,
      createdAt: { $gte: start, $lt: end },
      paymentStatus: "paid",
    })
      .sort({ createdAt: 1 })
      .lean(),
    Business.find(params.businessId ? { _id: params.businessId } : {})
      .select("name address taxConfig")
      .lean(),
  ]);

  const bizInfoMap = new Map(
    businesses.map((b) => {
      const taxCfg = (b.taxConfig || {}) as {
        gstNumber?: string;
        gstin?: string;
      };
      return [
        b._id.toString(),
        {
          name: b.name,
          gstin:
            normalizeGstin(taxCfg.gstNumber || taxCfg.gstin || "") ||
            "UNREGISTERED",
          city: b.address?.city || "",
          state: b.address?.state || "",
        },
      ];
    })
  );

  const transactions: CommissionLedgerRow[] = [];
  const byBusinessMap = new Map<string, BusinessCommissionSummaryRow>();

  const ensureBizBucket = (bId: string) => {
    const existing = byBusinessMap.get(bId);
    if (existing) return existing;
    const info = bizInfoMap.get(bId);
    const created: BusinessCommissionSummaryRow = {
      businessId: bId,
      businessName: info?.name || "Business",
      businessGstin: info?.gstin || "UNREGISTERED",
      city: info?.city || "",
      state: info?.state || "",
      ordersCount: 0,
      bookingsCount: 0,
      amcCount: 0,
      grossGmv: 0,
      taxCollected: 0,
      promoDiscount: 0,
      platformCommission: 0,
      gstOnCommission: 0,
      ecomTcsAmount: 0,
      technicianPayout: 0,
      businessNetSettlement: 0,
    };
    byBusinessMap.set(bId, created);
    return created;
  };

  for (const o of orders) {
    const bId = o.businessId.toString();
    const bucket = ensureBizBucket(bId);
    const gross = round2(Number(o.pricing?.grandTotal || 0));
    const tax = round2(Number(o.pricing?.taxTotal || 0));
    const subtotal = round2(Number(o.pricing?.subtotal || 0));
    const promo = round2(
      Number(o.pricing?.couponDiscount || 0) +
        Number(o.pricing?.referralCreditUsed || 0)
    );
    const commRate = Number(o.pricing?.platformCommissionRate || 0);
    const comm = round2(Number(o.pricing?.platformCommissionAmount || 0));
    const gstOnComm = round2((comm * PLATFORM_COMMISSION_GST_RATE) / 100);
    const tcsBase = round2(
      Math.max(0, subtotal - Number(o.pricing?.couponDiscount || 0))
    );
    const tcs = round2((tcsBase * ECOM_TCS_RATE) / 100);
    const net = round2(Number(o.pricing?.businessNetAmount || 0));

    bucket.ordersCount += 1;
    bucket.grossGmv = round2(bucket.grossGmv + gross);
    bucket.taxCollected = round2(bucket.taxCollected + tax);
    bucket.promoDiscount = round2(bucket.promoDiscount + promo);
    bucket.platformCommission = round2(bucket.platformCommission + comm);
    bucket.gstOnCommission = round2(bucket.gstOnCommission + gstOnComm);
    bucket.ecomTcsAmount = round2(bucket.ecomTcsAmount + tcs);
    bucket.businessNetSettlement = round2(bucket.businessNetSettlement + net);

    transactions.push({
      date: formatGstDate(o.createdAt),
      sourceType: "order",
      referenceNumber: o.orderNumber,
      businessId: bId,
      businessName: bucket.businessName,
      businessGstin: bucket.businessGstin,
      paymentStatus: o.paymentStatus,
      grossAmount: gross,
      taxCollected: tax,
      promoDiscount: promo,
      commissionRate: commRate,
      platformCommission: comm,
      gstOnCommission: gstOnComm,
      ecomTcsAmount: tcs,
      technicianPayout: 0,
      businessNetSettlement: net,
    });
  }

  for (const b of bookings) {
    const bId = b.businessId.toString();
    const bucket = ensureBizBucket(bId);
    const gross = round2(Number(b.pricing?.totalAmount || 0));
    const tax = round2(Number(b.pricing?.taxAmount || 0));
    const serviceBase = round2(Number(b.pricing?.serviceAmount || 0));
    const promo = round2(
      Number(b.pricing?.couponDiscount || 0) +
        Number(b.pricing?.referralCreditUsed || 0)
    );
    const commRate = Number(b.pricing?.platformCommissionRate || 0);
    const comm = round2(Number(b.pricing?.platformCommissionAmount || 0));
    const gstOnComm = round2((comm * PLATFORM_COMMISSION_GST_RATE) / 100);
    const tcsBase = round2(
      Math.max(0, serviceBase - Number(b.pricing?.couponDiscount || 0))
    );
    const tcs = round2((tcsBase * ECOM_TCS_RATE) / 100);
    const techPay = round2(Number(b.pricing?.technicianPayoutAmount || 0));
    const net = round2(Number(b.pricing?.businessNetAmount || 0));

    bucket.bookingsCount += 1;
    bucket.grossGmv = round2(bucket.grossGmv + gross);
    bucket.taxCollected = round2(bucket.taxCollected + tax);
    bucket.promoDiscount = round2(bucket.promoDiscount + promo);
    bucket.platformCommission = round2(bucket.platformCommission + comm);
    bucket.gstOnCommission = round2(bucket.gstOnCommission + gstOnComm);
    bucket.ecomTcsAmount = round2(bucket.ecomTcsAmount + tcs);
    bucket.technicianPayout = round2(bucket.technicianPayout + techPay);
    bucket.businessNetSettlement = round2(bucket.businessNetSettlement + net);

    transactions.push({
      date: formatGstDate(b.createdAt),
      sourceType: "booking",
      referenceNumber: b.bookingNumber,
      businessId: bId,
      businessName: bucket.businessName,
      businessGstin: bucket.businessGstin,
      paymentStatus: b.paymentStatus,
      grossAmount: gross,
      taxCollected: tax,
      promoDiscount: promo,
      commissionRate: commRate,
      platformCommission: comm,
      gstOnCommission: gstOnComm,
      ecomTcsAmount: tcs,
      technicianPayout: techPay,
      businessNetSettlement: net,
    });
  }

  for (const a of amcs) {
    const bId = a.businessId.toString();
    const bucket = ensureBizBucket(bId);
    const gross = round2(Number(a.pricing?.grandTotal || 0));
    const tax = round2(Number(a.pricing?.taxAmount || 0));
    const base = round2(Number(a.pricing?.basePrice || 0));
    const commRate = Number(a.pricing?.platformCommissionRate || 0);
    const comm = round2(Number(a.pricing?.platformCommissionAmount || 0));
    const gstOnComm = round2((comm * PLATFORM_COMMISSION_GST_RATE) / 100);
    const tcs = round2((base * ECOM_TCS_RATE) / 100);
    const net = round2(Number(a.pricing?.businessNetAmount || 0));

    bucket.amcCount += 1;
    bucket.grossGmv = round2(bucket.grossGmv + gross);
    bucket.taxCollected = round2(bucket.taxCollected + tax);
    bucket.platformCommission = round2(bucket.platformCommission + comm);
    bucket.gstOnCommission = round2(bucket.gstOnCommission + gstOnComm);
    bucket.ecomTcsAmount = round2(bucket.ecomTcsAmount + tcs);
    bucket.businessNetSettlement = round2(bucket.businessNetSettlement + net);

    transactions.push({
      date: formatGstDate(a.activatedAt || a.createdAt),
      sourceType: "amc",
      referenceNumber: a.subscriptionNumber,
      businessId: bId,
      businessName: bucket.businessName,
      businessGstin: bucket.businessGstin,
      paymentStatus: a.paymentStatus,
      grossAmount: gross,
      taxCollected: tax,
      promoDiscount: 0,
      commissionRate: commRate,
      platformCommission: comm,
      gstOnCommission: gstOnComm,
      ecomTcsAmount: tcs,
      technicianPayout: 0,
      businessNetSettlement: net,
    });
  }

  const byBusiness = Array.from(byBusinessMap.values()).sort(
    (a, b) => b.grossGmv - a.grossGmv
  );

  const totals = byBusiness.reduce(
    (acc, row) => ({
      transactionsCount:
        acc.transactionsCount +
        row.ordersCount +
        row.bookingsCount +
        row.amcCount,
      ordersCount: acc.ordersCount + row.ordersCount,
      bookingsCount: acc.bookingsCount + row.bookingsCount,
      amcCount: acc.amcCount + row.amcCount,
      grossGmv: round2(acc.grossGmv + row.grossGmv),
      taxCollected: round2(acc.taxCollected + row.taxCollected),
      promoDiscount: round2(acc.promoDiscount + row.promoDiscount),
      platformCommission: round2(
        acc.platformCommission + row.platformCommission
      ),
      gstOnCommission: round2(acc.gstOnCommission + row.gstOnCommission),
      totalPlatformRevenueWithGst: round2(
        acc.totalPlatformRevenueWithGst +
          row.platformCommission +
          row.gstOnCommission
      ),
      ecomTcsAmount: round2(acc.ecomTcsAmount + row.ecomTcsAmount),
      technicianPayout: round2(acc.technicianPayout + row.technicianPayout),
      businessNetSettlement: round2(
        acc.businessNetSettlement + row.businessNetSettlement
      ),
    }),
    {
      transactionsCount: 0,
      ordersCount: 0,
      bookingsCount: 0,
      amcCount: 0,
      grossGmv: 0,
      taxCollected: 0,
      promoDiscount: 0,
      platformCommission: 0,
      gstOnCommission: 0,
      totalPlatformRevenueWithGst: 0,
      ecomTcsAmount: 0,
      technicianPayout: 0,
      businessNetSettlement: 0,
    }
  );

  return {
    month,
    periodLabel: label,
    totals,
    byBusiness,
    transactions,
  };
}

// ============================================================================
// CSV FORMATTERS (GST PORTAL OFFLINE TOOL READY)
// ============================================================================

export function buildGstr1SectionCsv(
  report: Gstr1Report,
  section: "b2b" | "b2cl" | "b2cs" | "cdnr" | "cdnur" | "hsn" | "docs"
): string {
  if (section === "b2b") {
    return rowsToCsv(
      [
        "GSTIN/UIN of Recipient",
        "Receiver Name",
        "Invoice Number",
        "Invoice Date",
        "Invoice Value",
        "Place Of Supply",
        "Reverse Charge",
        "Invoice Type",
        "Rate",
        "Taxable Value",
        "Integrated Tax Amount",
        "Central Tax Amount",
        "State/UT Tax Amount",
        "Cess Amount",
      ],
      report.b2b.map((r) => [
        r.recipientGstin,
        r.receiverName,
        r.invoiceNumber,
        r.invoiceDate,
        r.invoiceValue,
        r.placeOfSupply,
        r.reverseCharge,
        r.invoiceType,
        r.taxRate,
        r.taxableValue,
        r.igstAmount,
        r.cgstAmount,
        r.sgstAmount,
        r.cessAmount,
      ])
    );
  }

  if (section === "b2cl") {
    return rowsToCsv(
      [
        "Invoice Number",
        "Invoice Date",
        "Invoice Value",
        "Place Of Supply",
        "Rate",
        "Taxable Value",
        "Integrated Tax Amount",
        "Cess Amount",
      ],
      report.b2cl.map((r) => [
        r.invoiceNumber,
        r.invoiceDate,
        r.invoiceValue,
        r.placeOfSupply,
        r.taxRate,
        r.taxableValue,
        r.igstAmount,
        r.cessAmount,
      ])
    );
  }

  if (section === "b2cs") {
    return rowsToCsv(
      [
        "Type",
        "Place Of Supply",
        "Rate",
        "Taxable Value",
        "Integrated Tax Amount",
        "Central Tax Amount",
        "State/UT Tax Amount",
        "Cess Amount",
      ],
      report.b2cs.map((r) => [
        r.supplyType,
        r.placeOfSupply,
        r.taxRate,
        r.taxableValue,
        r.igstAmount,
        r.cgstAmount,
        r.sgstAmount,
        r.cessAmount,
      ])
    );
  }

  if (section === "cdnr") {
    return rowsToCsv(
      [
        "GSTIN/UIN of Recipient",
        "Receiver Name",
        "Note Number",
        "Note Date",
        "Note Type",
        "Place Of Supply",
        "Reverse Charge",
        "Note Supply Type",
        "Note Value",
        "Rate",
        "Taxable Value",
        "Integrated Tax Amount",
        "Central Tax Amount",
        "State/UT Tax Amount",
        "Cess Amount",
      ],
      report.cdnr.map((r) => [
        r.recipientGstin,
        r.receiverName,
        r.noteNumber,
        r.noteDate,
        r.noteType,
        r.placeOfSupply,
        r.reverseCharge,
        r.noteSupplyType,
        r.noteValue,
        r.taxRate,
        r.taxableValue,
        r.igstAmount,
        r.cgstAmount,
        r.sgstAmount,
        r.cessAmount,
      ])
    );
  }

  if (section === "cdnur") {
    return rowsToCsv(
      [
        "UR Type",
        "Note Number",
        "Note Date",
        "Note Type",
        "Place Of Supply",
        "Note Value",
        "Rate",
        "Taxable Value",
        "Integrated Tax Amount",
        "Cess Amount",
      ],
      report.cdnur.map((r) => [
        r.urType,
        r.noteNumber,
        r.noteDate,
        r.noteType,
        r.placeOfSupply,
        r.noteValue,
        r.taxRate,
        r.taxableValue,
        r.igstAmount,
        r.cessAmount,
      ])
    );
  }

  if (section === "hsn") {
    return rowsToCsv(
      [
        "HSN/SAC",
        "Description",
        "UQC",
        "Total Quantity",
        "Total Value",
        "Rate",
        "Taxable Value",
        "Integrated Tax Amount",
        "Central Tax Amount",
        "State/UT Tax Amount",
        "Cess Amount",
      ],
      report.hsn.map((r) => [
        r.hsnCode,
        r.description,
        r.uqc,
        r.totalQuantity,
        r.totalValue,
        r.taxRate,
        r.taxableValue,
        r.igstAmount,
        r.cgstAmount,
        r.sgstAmount,
        r.cessAmount,
      ])
    );
  }

  const d = report.docsIssued;
  return rowsToCsv(
    [
      "Nature of Document",
      "Sr. No. From",
      "Sr. No. To",
      "Total Number",
      "Cancelled",
      "Net Issued",
    ],
    [
      [
        d.natureOfDocument,
        d.srNoFrom,
        d.srNoTo,
        d.totalNumber,
        d.cancelled,
        d.netIssued,
      ],
    ]
  );
}

export function buildCommissionStatementCsv(
  statement: MonthlyCommissionStatement,
  mode: "transactions" | "businesses"
): string {
  if (mode === "businesses") {
    return rowsToCsv(
      [
        "Business Name",
        "GSTIN",
        "City",
        "State",
        "Orders",
        "Bookings",
        "AMC Plans",
        "Gross GMV (INR)",
        "Tax Collected (INR)",
        "Promo Discounts (INR)",
        "Platform Commission (INR)",
        "GST on Commission 18% (INR)",
        "E-Com TCS 0.5% (INR)",
        "Technician Payouts (INR)",
        "Business Net Settlement (INR)",
      ],
      statement.byBusiness.map((b) => [
        b.businessName,
        b.businessGstin,
        b.city,
        b.state,
        b.ordersCount,
        b.bookingsCount,
        b.amcCount,
        b.grossGmv,
        b.taxCollected,
        b.promoDiscount,
        b.platformCommission,
        b.gstOnCommission,
        b.ecomTcsAmount,
        b.technicianPayout,
        b.businessNetSettlement,
      ])
    );
  }

  return rowsToCsv(
    [
      "Date",
      "Source",
      "Reference Number",
      "Business Name",
      "Business GSTIN",
      "Payment Status",
      "Gross Amount (INR)",
      "Tax Collected (INR)",
      "Promo Discount (INR)",
      "Commission Rate (%)",
      "Platform Commission (INR)",
      "GST on Commission 18% (INR)",
      "E-Com TCS 0.5% (INR)",
      "Technician Payout (INR)",
      "Business Net Settlement (INR)",
    ],
    statement.transactions.map((t) => [
      t.date,
      t.sourceType.toUpperCase(),
      t.referenceNumber,
      t.businessName,
      t.businessGstin,
      t.paymentStatus.toUpperCase(),
      t.grossAmount,
      t.taxCollected,
      t.promoDiscount,
      t.commissionRate,
      t.platformCommission,
      t.gstOnCommission,
      t.ecomTcsAmount,
      t.technicianPayout,
      t.businessNetSettlement,
    ])
  );
}

// ============================================================================
// MULTI-SHEET EXCEL (.XLSX) BUILDERS
// ============================================================================

function styleHeaderRow(sheet: ExcelJS.Worksheet) {
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFB3FC00" }, size: 10 };
  header.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF09090B" },
  };
  header.alignment = { vertical: "middle", horizontal: "left" };
  header.height = 24;
  sheet.views = [{ state: "frozen", ySplit: 1 }];
}

export async function buildGstr1ExcelBuffer(
  report: Gstr1Report
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "ServiceHub GST Engine";
  wb.created = new Date();

  // Sheet 1: Summary
  const summarySheet = wb.addWorksheet("Summary");
  summarySheet.columns = [
    { header: "Field", key: "field", width: 34 },
    { header: "Value", key: "value", width: 36 },
  ];
  styleHeaderRow(summarySheet);
  summarySheet.addRows([
    { field: "Return Period", value: `${report.periodLabel} (${report.month})` },
    { field: "Supplier Legal / Trade Name", value: report.business.name },
    { field: "Supplier GSTIN", value: report.business.gstin },
    { field: "Place of Supply (Home State)", value: report.business.placeOfSupply },
    { field: "Total Valid Invoices", value: report.summary.totalInvoices },
    { field: "Void / Cancelled Invoices", value: report.summary.voidInvoices },
    { field: "Credit Notes Issued (CDNR)", value: report.summary.cdnrCount },
    { field: "Credit Notes Issued (CDNUR)", value: report.summary.cdnurCount },
    {
      field: "Total Credit Note Value (INR)",
      value: report.summary.totalCreditNoteValue,
    },
    {
      field: "Net Taxable Value After CN (INR)",
      value: report.summary.totalTaxableValue,
    },
    { field: "Net IGST (INR)", value: report.summary.totalIgst },
    { field: "Net CGST (INR)", value: report.summary.totalCgst },
    { field: "Net SGST (INR)", value: report.summary.totalSgst },
    { field: "Net GST Output Tax (INR)", value: report.summary.totalTax },
    { field: "Gross Invoice Value (INR)", value: report.summary.totalInvoiceValue },
  ]);

  // Sheet 2: B2B
  const b2bSheet = wb.addWorksheet("B2B");
  b2bSheet.columns = [
    { header: "GSTIN/UIN of Recipient", key: "recipientGstin", width: 22 },
    { header: "Receiver Name", key: "receiverName", width: 26 },
    { header: "Invoice Number", key: "invoiceNumber", width: 20 },
    { header: "Invoice Date", key: "invoiceDate", width: 15 },
    { header: "Invoice Value", key: "invoiceValue", width: 15 },
    { header: "Place Of Supply", key: "placeOfSupply", width: 22 },
    { header: "Reverse Charge", key: "reverseCharge", width: 14 },
    { header: "Invoice Type", key: "invoiceType", width: 15 },
    { header: "Rate (%)", key: "taxRate", width: 10 },
    { header: "Taxable Value", key: "taxableValue", width: 16 },
    { header: "IGST", key: "igstAmount", width: 14 },
    { header: "CGST", key: "cgstAmount", width: 14 },
    { header: "SGST", key: "sgstAmount", width: 14 },
    { header: "Cess", key: "cessAmount", width: 10 },
  ];
  styleHeaderRow(b2bSheet);
  b2bSheet.addRows(report.b2b);

  // Sheet 3: B2CL
  const b2clSheet = wb.addWorksheet("B2CL");
  b2clSheet.columns = [
    { header: "Invoice Number", key: "invoiceNumber", width: 20 },
    { header: "Invoice Date", key: "invoiceDate", width: 15 },
    { header: "Invoice Value", key: "invoiceValue", width: 15 },
    { header: "Place Of Supply", key: "placeOfSupply", width: 22 },
    { header: "Rate (%)", key: "taxRate", width: 10 },
    { header: "Taxable Value", key: "taxableValue", width: 16 },
    { header: "IGST", key: "igstAmount", width: 14 },
    { header: "Cess", key: "cessAmount", width: 10 },
  ];
  styleHeaderRow(b2clSheet);
  b2clSheet.addRows(report.b2cl);

  // Sheet 4: B2CS
  const b2csSheet = wb.addWorksheet("B2CS");
  b2csSheet.columns = [
    { header: "Type", key: "supplyType", width: 10 },
    { header: "Place Of Supply", key: "placeOfSupply", width: 24 },
    { header: "Rate (%)", key: "taxRate", width: 10 },
    { header: "Taxable Value", key: "taxableValue", width: 16 },
    { header: "IGST", key: "igstAmount", width: 14 },
    { header: "CGST", key: "cgstAmount", width: 14 },
    { header: "SGST", key: "sgstAmount", width: 14 },
    { header: "Cess", key: "cessAmount", width: 10 },
    { header: "Invoice Count", key: "invoiceCount", width: 14 },
  ];
  styleHeaderRow(b2csSheet);
  b2csSheet.addRows(report.b2cs);

  // Sheet 5: CDNR (Credit Notes - Registered)
  const cdnrSheet = wb.addWorksheet("CDNR");
  cdnrSheet.columns = [
    { header: "GSTIN/UIN of Recipient", key: "recipientGstin", width: 22 },
    { header: "Receiver Name", key: "receiverName", width: 24 },
    { header: "Note Number", key: "noteNumber", width: 20 },
    { header: "Note Date", key: "noteDate", width: 14 },
    { header: "Note Type", key: "noteType", width: 10 },
    { header: "Place Of Supply", key: "placeOfSupply", width: 22 },
    { header: "Reverse Charge", key: "reverseCharge", width: 14 },
    { header: "Note Supply Type", key: "noteSupplyType", width: 16 },
    { header: "Note Value", key: "noteValue", width: 14 },
    { header: "Rate (%)", key: "taxRate", width: 10 },
    { header: "Taxable Value", key: "taxableValue", width: 15 },
    { header: "IGST", key: "igstAmount", width: 13 },
    { header: "CGST", key: "cgstAmount", width: 13 },
    { header: "SGST", key: "sgstAmount", width: 13 },
    { header: "Cess", key: "cessAmount", width: 10 },
  ];
  styleHeaderRow(cdnrSheet);
  cdnrSheet.addRows(report.cdnr);

  // Sheet 6: CDNUR (Credit Notes - Unregistered B2CL)
  const cdnurSheet = wb.addWorksheet("CDNUR");
  cdnurSheet.columns = [
    { header: "UR Type", key: "urType", width: 12 },
    { header: "Note Number", key: "noteNumber", width: 20 },
    { header: "Note Date", key: "noteDate", width: 14 },
    { header: "Note Type", key: "noteType", width: 10 },
    { header: "Place Of Supply", key: "placeOfSupply", width: 22 },
    { header: "Note Value", key: "noteValue", width: 14 },
    { header: "Rate (%)", key: "taxRate", width: 10 },
    { header: "Taxable Value", key: "taxableValue", width: 15 },
    { header: "IGST", key: "igstAmount", width: 13 },
    { header: "Cess", key: "cessAmount", width: 10 },
  ];
  styleHeaderRow(cdnurSheet);
  cdnurSheet.addRows(report.cdnur);

  // Sheet 7: HSN Summary
  const hsnSheet = wb.addWorksheet("HSN_Summary");
  hsnSheet.columns = [
    { header: "HSN/SAC", key: "hsnCode", width: 14 },
    { header: "Description", key: "description", width: 38 },
    { header: "UQC", key: "uqc", width: 16 },
    { header: "Total Quantity", key: "totalQuantity", width: 14 },
    { header: "Total Value", key: "totalValue", width: 16 },
    { header: "Rate (%)", key: "taxRate", width: 10 },
    { header: "Taxable Value", key: "taxableValue", width: 16 },
    { header: "IGST", key: "igstAmount", width: 14 },
    { header: "CGST", key: "cgstAmount", width: 14 },
    { header: "SGST", key: "sgstAmount", width: 14 },
    { header: "Cess", key: "cessAmount", width: 10 },
  ];
  styleHeaderRow(hsnSheet);
  hsnSheet.addRows(report.hsn);

  // Sheet 8: Docs Issued
  const docsSheet = wb.addWorksheet("Docs_Issued");
  docsSheet.columns = [
    { header: "Nature of Document", key: "natureOfDocument", width: 30 },
    { header: "Sr. No. From", key: "srNoFrom", width: 22 },
    { header: "Sr. No. To", key: "srNoTo", width: 22 },
    { header: "Total Number", key: "totalNumber", width: 14 },
    { header: "Cancelled", key: "cancelled", width: 12 },
    { header: "Net Issued", key: "netIssued", width: 14 },
  ];
  styleHeaderRow(docsSheet);
  docsSheet.addRow(report.docsIssued);

  const raw = await wb.xlsx.writeBuffer();
  return new Uint8Array(raw as ArrayBuffer);
}

export async function buildCommissionExcelBuffer(
  statement: MonthlyCommissionStatement,
  titlePrefix = "ServiceHub"
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = `${titlePrefix} Tax & Finance`;
  wb.created = new Date();

  // Sheet 1: Executive Summary
  const summarySheet = wb.addWorksheet("Executive_Summary");
  summarySheet.columns = [
    { header: "Metric", key: "metric", width: 38 },
    { header: "Amount / Count", key: "value", width: 24 },
  ];
  styleHeaderRow(summarySheet);
  summarySheet.addRows([
    {
      metric: "Statement Period",
      value: `${statement.periodLabel} (${statement.month})`,
    },
    { metric: "Total Transactions", value: statement.totals.transactionsCount },
    { metric: "Product Orders", value: statement.totals.ordersCount },
    { metric: "Service Bookings", value: statement.totals.bookingsCount },
    { metric: "AMC Subscriptions", value: statement.totals.amcCount },
    { metric: "Gross GMV (INR)", value: statement.totals.grossGmv },
    {
      metric: "GST Collected on Supplies (INR)",
      value: statement.totals.taxCollected,
    },
    {
      metric: "Promo & Credit Discounts (INR)",
      value: statement.totals.promoDiscount,
    },
    {
      metric: "Platform Commission Excl. GST (INR)",
      value: statement.totals.platformCommission,
    },
    {
      metric: "GST on Platform Commission @18% SAC 998599 (INR)",
      value: statement.totals.gstOnCommission,
    },
    {
      metric: "Total Commission Invoice Value Incl. GST (INR)",
      value: statement.totals.totalPlatformRevenueWithGst,
    },
    {
      metric: "Indicative E-Commerce TCS @0.5% Sec 52 (INR)",
      value: statement.totals.ecomTcsAmount,
    },
    {
      metric: "Technician Payouts (INR)",
      value: statement.totals.technicianPayout,
    },
    {
      metric: "Net Business Settlement (INR)",
      value: statement.totals.businessNetSettlement,
    },
  ]);

  // Sheet 2: Per-Business Breakdown
  const bizSheet = wb.addWorksheet("Business_Breakdown");
  bizSheet.columns = [
    { header: "Business Name", key: "businessName", width: 26 },
    { header: "GSTIN", key: "businessGstin", width: 20 },
    { header: "City", key: "city", width: 16 },
    { header: "State", key: "state", width: 18 },
    { header: "Orders", key: "ordersCount", width: 10 },
    { header: "Bookings", key: "bookingsCount", width: 10 },
    { header: "AMCs", key: "amcCount", width: 10 },
    { header: "Gross GMV", key: "grossGmv", width: 15 },
    { header: "Tax Collected", key: "taxCollected", width: 15 },
    { header: "Promos", key: "promoDiscount", width: 14 },
    { header: "Commission", key: "platformCommission", width: 15 },
    { header: "GST on Comm (18%)", key: "gstOnCommission", width: 18 },
    { header: "TCS (0.5%)", key: "ecomTcsAmount", width: 14 },
    { header: "Tech Payouts", key: "technicianPayout", width: 15 },
    { header: "Net Settlement", key: "businessNetSettlement", width: 16 },
  ];
  styleHeaderRow(bizSheet);
  bizSheet.addRows(statement.byBusiness);

  // Sheet 3: Transaction Ledger
  const txSheet = wb.addWorksheet("Transaction_Ledger");
  txSheet.columns = [
    { header: "Date", key: "date", width: 14 },
    { header: "Source", key: "sourceType", width: 12 },
    { header: "Reference #", key: "referenceNumber", width: 22 },
    { header: "Business Name", key: "businessName", width: 24 },
    { header: "Business GSTIN", key: "businessGstin", width: 20 },
    { header: "Payment Status", key: "paymentStatus", width: 14 },
    { header: "Gross Amount", key: "grossAmount", width: 15 },
    { header: "Tax Collected", key: "taxCollected", width: 14 },
    { header: "Promo Discount", key: "promoDiscount", width: 14 },
    { header: "Comm Rate (%)", key: "commissionRate", width: 14 },
    { header: "Platform Commission", key: "platformCommission", width: 18 },
    { header: "GST on Comm (18%)", key: "gstOnCommission", width: 18 },
    { header: "TCS (0.5%)", key: "ecomTcsAmount", width: 13 },
    { header: "Tech Payout", key: "technicianPayout", width: 14 },
    { header: "Business Net", key: "businessNetSettlement", width: 16 },
  ];
  styleHeaderRow(txSheet);
  txSheet.addRows(statement.transactions);

  const raw = await wb.xlsx.writeBuffer();
  return new Uint8Array(raw as ArrayBuffer);
}
