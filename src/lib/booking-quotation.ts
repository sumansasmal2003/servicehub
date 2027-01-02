import mongoose from "mongoose";
import { z } from "zod";
import {
  computeBillingTotals,
  generateNextDocumentNumber,
} from "@/lib/billing-math";
import { emailQuotationPdf } from "@/lib/billing-service";
import { notifyUser } from "@/lib/notifications";
import { normalizePhone } from "@/lib/portal";
import { Booking } from "@/models/Booking";
import { Business } from "@/models/Business";
import { BusinessCustomer } from "@/models/BusinessCustomer";
import { Quotation } from "@/models/Quotation";
import { User } from "@/models/User";

export const inspectionLineItemSchema = z.object({
  description: z
    .string()
    .trim()
    .min(2, "Item description is required")
    .max(240),
  itemType: z.enum(["service", "product", "labor", "other"]).default("labor"),
  quantity: z.coerce.number().min(0.01, "Qty must be greater than 0"),
  unitPrice: z.coerce.number().min(0, "Price cannot be negative"),
  taxRate: z.coerce.number().min(0).max(28).default(18),
});

export const createBookingQuoteSchema = z.object({
  title: z.string().trim().min(3, "Quotation title is required").max(160),
  lineItems: z
    .array(inspectionLineItemSchema)
    .min(1, "Add at least one spare part or labor item"),
  discountAmount: z.coerce.number().min(0).optional().default(0),
  validUntil: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Valid expiry date required")
    .optional(),
  notes: z.string().trim().max(1000).optional().default(""),
  terms: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .default(
      "Approve this inspection quote to unlock promos and pay online or upon completion."
    ),
});

export type CreateBookingQuoteInput = z.infer<typeof createBookingQuoteSchema>;

function defaultValidUntilDate(daysAhead = 7): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

export async function getBookingQuotationContext(bookingId: string) {
  const [booking, quotations] = await Promise.all([
    Booking.findById(bookingId)
      .select(
        "_id bookingNumber businessId customerId serviceSnapshot status paymentStatus pricing"
      )
      .lean(),
    Quotation.find({ bookingId })
      .sort({ createdAt: -1 })
      .limit(10)
      .lean(),
  ]);

  if (!booking) return null;

  const business = await Business.findById(booking.businessId)
    .select("taxConfig.isGstRegistered taxConfig.defaultTaxRate")
    .lean();

  const taxCfg = (business?.taxConfig || {}) as {
    isGstRegistered?: boolean;
    defaultTaxRate?: number;
  };

  return {
    booking: {
      id: booking._id.toString(),
      bookingNumber: booking.bookingNumber,
      serviceTitle: booking.serviceSnapshot?.title || "Service Inspection",
      pricingType: booking.serviceSnapshot?.pricingType || "quote",
      status: booking.status,
      paymentStatus: booking.paymentStatus,
    },
    defaultTaxRate: taxCfg.isGstRegistered
      ? Number(taxCfg.defaultTaxRate ?? 18)
      : 0,
    quotations: quotations.map((q) => ({
      id: q._id.toString(),
      quoteNumber: q.quoteNumber,
      title: q.title,
      lineItems: q.lineItems,
      subtotal: q.subtotal,
      discountAmount: q.discountAmount,
      taxTotal: q.taxTotal,
      grandTotal: q.grandTotal,
      couponCode: q.couponCode || "",
      couponDiscount: Number(q.couponDiscount || 0),
      referralCreditUsed: Number(q.referralCreditUsed || 0),
      finalPayableAmount: Number(q.finalPayableAmount || q.grandTotal),
      validUntil: q.validUntil,
      notes: q.notes,
      terms: q.terms,
      status: q.status,
      issuedByRole: q.issuedByRole || "business",
      customerFeedback: q.customerFeedback,
      createdAt: q.createdAt,
    })),
  };
}

export async function issueBookingInspectionQuotation(params: {
  bookingId: string;
  businessId: mongoose.Types.ObjectId;
  issuedByRole: "business" | "technician";
  issuedByUserId: string;
  issuedByName: string;
  input: CreateBookingQuoteInput;
}) {
  const booking = await Booking.findOne({
    _id: params.bookingId,
    businessId: params.businessId,
  });

  if (!booking) {
    return { ok: false as const, status: 404, message: "Booking not found." };
  }

  if (booking.status === "cancelled" || booking.status === "completed") {
    return {
      ok: false as const,
      status: 409,
      message: `Cannot issue a quotation for a ${booking.status} booking.`,
    };
  }

  // Prevent overwriting an already approved or invoiced quote
  const finalizedQuote = await Quotation.findOne({
    bookingId: booking._id,
    status: { $in: ["approved", "converted"] },
  })
    .select("quoteNumber status")
    .lean();

  if (finalizedQuote) {
    return {
      ok: false as const,
      status: 409,
      message: `Quotation ${finalizedQuote.quoteNumber} is already ${finalizedQuote.status} for this booking.`,
    };
  }

  const [business, customerUser] = await Promise.all([
    Business.findById(booking.businessId),
    User.findById(booking.customerId).select("name email phone").lean(),
  ]);

  if (!business) {
    return { ok: false as const, status: 404, message: "Business not found." };
  }
  if (!customerUser) {
    return {
      ok: false as const,
      status: 404,
      message: "Customer account not found.",
    };
  }

  const normEmail = (customerUser.email || "").trim().toLowerCase();
  const normPhone = normalizePhone(booking.customerPhone || customerUser.phone);

  const crmCustomer = await BusinessCustomer.findOne({
    businessId: business._id,
    $or: [
      { customerUserId: customerUser._id },
      ...(normEmail ? [{ email: normEmail }] : []),
    ],
  })
    .select("_id gstNumber")
    .lean();

  // Supersede any older open/revision quotes so only the newest quote awaits customer approval
  await Quotation.updateMany(
    {
      bookingId: booking._id,
      status: { $in: ["draft", "sent", "revision_requested"] },
    },
    {
      $set: {
        status: "rejected",
        customerFeedback: "Superseded by revised on-site inspection quotation.",
      },
    }
  );

  const totals = computeBillingTotals(
    params.input.lineItems,
    params.input.discountAmount
  );

  const quoteNumber = await generateNextDocumentNumber(
    business._id.toString(),
    "quotation"
  );

  const addressStr = [
    booking.address?.line1,
    booking.address?.line2,
    booking.address?.city,
    booking.address?.state,
    booking.address?.pincode,
  ]
    .filter(Boolean)
    .join(", ");

  const quotation = await Quotation.create({
    quoteNumber,
    businessId: business._id,
    bookingId: booking._id,
    crmCustomerId: crmCustomer?._id ?? null,
    customerUserId: customerUser._id,
    customerSnapshot: {
      name: customerUser.name || "Customer",
      email: normEmail || "customer@servicehub.local",
      phone: normPhone,
      address: addressStr,
      gstNumber: crmCustomer?.gstNumber || "",
    },
    title: params.input.title,
    lineItems: totals.lineItems,
    subtotal: totals.subtotal,
    discountAmount: totals.discountAmount,
    taxTotal: totals.taxTotal,
    grandTotal: totals.grandTotal,
    finalPayableAmount: totals.grandTotal,
    validUntil: params.input.validUntil || defaultValidUntilDate(7),
    notes: params.input.notes,
    terms: params.input.terms,
    status: "sent",
    sentAt: new Date(),
    issuedByRole: params.issuedByRole,
    issuedByUserId: new mongoose.Types.ObjectId(params.issuedByUserId),
  });

  // Notify customer & business owner (if technician issued it) + email PDF
  const sideEffects: Promise<unknown>[] = [
    notifyUser({
      recipientUserId: customerUser._id,
      portal: "customer",
      category: "quotation",
      title: `Inspection Quote Ready · ${booking.bookingNumber}`,
      message: `${params.issuedByName} sent quote ${quotation.quoteNumber} for ₹${quotation.grandTotal.toLocaleString("en-IN")}. Review, apply promo/credits, and approve in 1 tap.`,
      href: "/customer/bookings",
    }),
  ];

  if (params.issuedByRole === "technician" && business.ownerId) {
    sideEffects.push(
      notifyUser({
        recipientUserId: business.ownerId,
        portal: "business",
        businessId: business._id,
        category: "quotation",
        title: `Technician sent quote ${quotation.quoteNumber}`,
        message: `${params.issuedByName} issued an on-site quote of ₹${quotation.grandTotal.toLocaleString("en-IN")} on ${booking.bookingNumber}.`,
        href: `/business/${business._id.toString()}/bookings`,
      })
    );
  }

  let emailSent = false;
  try {
    const mail = await emailQuotationPdf(business, quotation, false);
    emailSent = mail.sent;
  } catch {
    emailSent = false;
  }

  await Promise.allSettled(sideEffects);

  return {
    ok: true as const,
    emailSent,
    message: emailSent
      ? `Inspection quote ${quotation.quoteNumber} (₹${quotation.grandTotal.toLocaleString("en-IN")}) sent to customer via portal & email.`
      : `Inspection quote ${quotation.quoteNumber} (₹${quotation.grandTotal.toLocaleString("en-IN")}) published to customer portal.`,
    quotation: {
      id: quotation._id.toString(),
      quoteNumber: quotation.quoteNumber,
      grandTotal: quotation.grandTotal,
      status: quotation.status,
    },
  };
}
