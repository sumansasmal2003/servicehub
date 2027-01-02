import { randomBytes } from "crypto";
import mongoose from "mongoose";
import { normalizePhone } from "@/lib/portal";
import {
  computeBillingTotals,
  generateNextDocumentNumber,
} from "@/lib/billing-math";
import {
  generateBillingPdf,
  resolvePdfBrandingForBusiness,
} from "@/lib/pdf-generator";
import { buildInvoicePayUrl } from "@/lib/razorpay";
import { sendEmail } from "@/lib/mailer";
import { User } from "@/models/User";
import { type IBusiness, Business } from "@/models/Business";
import { Quotation, type IQuotation } from "@/models/Quotation";
import { Invoice, type IInvoice } from "@/models/Invoice";
import { Booking } from "@/models/Booking";

type PdfBusinessInput = Pick<
  IBusiness,
  "name" | "contactEmail" | "contactPhone" | "address" | "kyc"
> &
  Partial<Pick<IBusiness, "logoUrl" | "subscription" | "branding">>;

export function formatBusinessAddress(
  business: Pick<IBusiness, "address">
): string {
  return [
    business.address?.line1,
    business.address?.line2,
    business.address?.city,
    business.address?.state,
    business.address?.pincode,
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * Finds the matching Customer Portal User ID by lowercase email or normalized phone.
 */
export async function resolveCustomerUserId(
  email?: string | null,
  phone?: string | null
): Promise<mongoose.Types.ObjectId | null> {
  const cleanEmail = (email || "").trim().toLowerCase();
  const cleanPhone = normalizePhone(phone);

  const orClauses: Record<string, unknown>[] = [];
  if (cleanEmail) orClauses.push({ email: cleanEmail });
  if (cleanPhone) orClauses.push({ phone: cleanPhone });

  if (orClauses.length === 0) return null;

  const user = await User.findOne({
    portal: "customer",
    $or: orClauses,
  })
    .select("_id")
    .lean();

  return user?._id ?? null;
}

export async function emailQuotationPdf(
  business: PdfBusinessInput,
  quotation: Pick<
    IQuotation,
    | "quoteNumber"
    | "title"
    | "status"
    | "createdAt"
    | "validUntil"
    | "customerSnapshot"
    | "lineItems"
    | "subtotal"
    | "discountAmount"
    | "taxTotal"
    | "grandTotal"
    | "notes"
    | "terms"
  >,
  isResend = false
): Promise<{ sent: boolean; error?: string }> {
  const to = quotation.customerSnapshot?.email?.trim();
  if (!to) return { sent: false, error: "Customer email is missing." };

  try {
    const pdfBytes = await generateBillingPdf({
      kind: "QUOTATION",
      documentNumber: quotation.quoteNumber,
      title: quotation.title,
      status: quotation.status,
      issueDate: new Date(quotation.createdAt || Date.now())
        .toISOString()
        .slice(0, 10),
      dueOrValidLabel: "Valid Until",
      dueOrValidDate: quotation.validUntil,
      business: {
        name: business.name,
        email: business.contactEmail,
        phone: business.contactPhone,
        address: formatBusinessAddress(business),
        gstNumber: business.kyc?.gstNumber,
      },
      branding: resolvePdfBrandingForBusiness({
        logoUrl: business.logoUrl || "",
        subscription: business.subscription,
        branding: business.branding,
      }),
      customer: quotation.customerSnapshot,
      lineItems: quotation.lineItems,
      subtotal: quotation.subtotal,
      discountAmount: quotation.discountAmount,
      taxTotal: quotation.taxTotal,
      grandTotal: quotation.grandTotal,
      notes: quotation.notes,
      terms: quotation.terms,
    });

    const portalLink = `${
      process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
    }/customer/billing`;

    await sendEmail({
      to,
      subject: `${isResend ? "Reminder: " : ""}Quotation ${
        quotation.quoteNumber
      } from ${business.name}`,
      heading: `Quotation ${quotation.quoteNumber}: ${quotation.title}`,
      bodyHtml: `
        <p>Hi ${quotation.customerSnapshot.name},</p>
        <p><strong>${business.name}</strong> has sent you an itemized quotation (PDF attached).</p>
        <div style="margin: 16px 0; padding: 14px; background: #f4f4f5; border-left: 4px solid #09090b;">
          <p style="margin: 0 0 6px;"><strong>Quotation No:</strong> ${quotation.quoteNumber}</p>
          <p style="margin: 0 0 6px;"><strong>Grand Total:</strong> ₹${quotation.grandTotal.toLocaleString("en-IN")}</p>
          <p style="margin: 0;"><strong>Valid Until:</strong> ${quotation.validUntil}</p>
        </div>
        <p>Open your <a href="${portalLink}">Customer Portal</a> to review, approve, or request revisions.</p>
      `,
      attachments: [
        {
          filename: `${quotation.quoteNumber}.pdf`,
          content: pdfBytes,
          contentType: "application/pdf",
        },
      ],
    });

    return { sent: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "SMTP error";
    console.warn(`[QUOTATION_EMAIL_ERROR] ${quotation.quoteNumber}:`, err);
    return { sent: false, error: msg };
  }
}

export interface InvoiceEmailContext {
  reason:
    | "created"
    | "converted"
    | "booking_completed"
    | "payment_received"
    | "resend";
  quoteNumber?: string;
  paidAmount?: number;
  paymentMethod?: string;
  technicianName?: string;
  technicianNotes?: string;
}

export async function emailInvoicePdf(
  business: PdfBusinessInput,
  invoice: Pick<
    IInvoice,
    | "invoiceNumber"
    | "title"
    | "status"
    | "createdAt"
    | "dueDate"
    | "customerSnapshot"
    | "lineItems"
    | "subtotal"
    | "discountAmount"
    | "taxTotal"
    | "grandTotal"
    | "amountPaid"
    | "balanceDue"
    | "notes"
    | "terms"
  > & {
    _id?: mongoose.Types.ObjectId | string;
    paymentToken?: string;
  },
  ctx: InvoiceEmailContext
): Promise<{ sent: boolean; error?: string }> {
  const to = invoice.customerSnapshot?.email?.trim();
  if (!to) return { sent: false, error: "Customer email is missing." };

  try {
    const hasBalanceDue =
      invoice.balanceDue > 0 &&
      invoice.status !== "paid" &&
      invoice.status !== "void";

    // Ensure a permanent 1-click paymentToken exists for unpaid/partial invoices
    let paymentToken = invoice.paymentToken?.trim() || "";
    if (hasBalanceDue && !paymentToken && invoice._id) {
      paymentToken = randomBytes(18).toString("hex");
      await Invoice.updateOne(
        {
          _id: invoice._id,
          $or: [
            { paymentToken: { $exists: false } },
            { paymentToken: null },
            { paymentToken: "" },
          ],
        },
        { $set: { paymentToken } }
      ).catch(() => {});
    }

    const payUrl =
      hasBalanceDue && paymentToken ? buildInvoicePayUrl(paymentToken) : "";

    const baseNotes = (invoice.notes || "").trim();
    const pdfNotes =
      payUrl && !baseNotes.includes(payUrl)
        ? [baseNotes, `Pay Online (UPI / Card / NetBanking): ${payUrl}`]
            .filter(Boolean)
            .join("\n")
        : baseNotes;

    const pdfBytes = await generateBillingPdf({
      kind: "INVOICE",
      documentNumber: invoice.invoiceNumber,
      title: invoice.title,
      status: invoice.status,
      issueDate: new Date(invoice.createdAt || Date.now())
        .toISOString()
        .slice(0, 10),
      dueOrValidLabel: "Due Date",
      dueOrValidDate: invoice.dueDate,
      business: {
        name: business.name,
        email: business.contactEmail,
        phone: business.contactPhone,
        address: formatBusinessAddress(business),
        gstNumber: business.kyc?.gstNumber,
      },
      branding: resolvePdfBrandingForBusiness({
        logoUrl: business.logoUrl || "",
        subscription: business.subscription,
        branding: business.branding,
      }),
      customer: invoice.customerSnapshot,
      lineItems: invoice.lineItems,
      subtotal: invoice.subtotal,
      discountAmount: invoice.discountAmount,
      taxTotal: invoice.taxTotal,
      grandTotal: invoice.grandTotal,
      amountPaid: invoice.amountPaid,
      balanceDue: invoice.balanceDue,
      notes: pdfNotes,
      terms: invoice.terms,
    });

    const portalLink = `${
      process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
    }/customer/billing`;

    let subject = `Invoice ${invoice.invoiceNumber} from ${business.name}`;
    let heading = `Tax Invoice ${invoice.invoiceNumber}`;
    let intro = `<p>Please find your tax invoice attached as a PDF.</p>`;

    if (ctx.reason === "converted") {
      subject = `Invoice ${invoice.invoiceNumber} Generated from Quotation ${ctx.quoteNumber || ""}`;
      heading = `Quotation Converted to Invoice ${invoice.invoiceNumber}`;
      intro = `<p>Your quotation <strong>${ctx.quoteNumber || ""}</strong> has been converted into official tax invoice <strong>${invoice.invoiceNumber}</strong> by <strong>${business.name}</strong> (PDF attached).</p>`;
    } else if (ctx.reason === "booking_completed") {
      subject = `Service Completed & Invoice ${invoice.invoiceNumber} — ${business.name}`;
      heading = `Service Completed · Invoice ${invoice.invoiceNumber}`;
      intro = `
        <p>Your service <strong>${invoice.title}</strong> has been verified and completed${
          ctx.technicianName ? ` by <strong>${ctx.technicianName}</strong>` : ""
        }. Your official invoice is attached.</p>
        ${
          ctx.technicianNotes
            ? `<p><strong>Technician Notes:</strong> ${ctx.technicianNotes}</p>`
            : ""
        }
      `;
    } else if (ctx.reason === "payment_received") {
      subject = `Payment Receipt for Invoice ${invoice.invoiceNumber} — ${business.name}`;
      heading = `Payment Received · ${invoice.invoiceNumber}`;
      intro = `<p>We recorded a payment of <strong>₹${(ctx.paidAmount ?? 0).toLocaleString(
        "en-IN"
      )}</strong> (${(ctx.paymentMethod || "online").replace(
        /_/g,
        " "
      )}) on invoice <strong>${invoice.invoiceNumber}</strong>. Your updated PDF invoice is attached.</p>`;
    }

    const payNowBlock = payUrl
      ? `
        <div style="margin: 20px 0;">
          <a
            href="${payUrl}"
            style="display: inline-block; background: #b3fc00; color: #09090b; border: 2px solid #09090b; padding: 12px 22px; font-weight: 800; font-size: 13px; text-decoration: none; text-transform: uppercase; letter-spacing: 0.06em;"
          >
            Pay ₹${invoice.balanceDue.toLocaleString("en-IN")} Online Now →
          </a>
          <p style="margin: 8px 0 0; font-size: 11px; color: #52525b;">
            Secure 1-click payment link (UPI, Cards, NetBanking): <a href="${payUrl}">${payUrl}</a>
          </p>
        </div>
      `
      : "";

    await sendEmail({
      to,
      subject,
      heading,
      bodyHtml: `
        <p>Hi ${invoice.customerSnapshot.name},</p>
        ${intro}
        <div style="margin: 16px 0; padding: 14px; background: #f4f4f5; border-left: 4px solid #09090b;">
          <p style="margin: 0 0 6px;"><strong>Invoice No:</strong> ${invoice.invoiceNumber}</p>
          <p style="margin: 0 0 6px;"><strong>Grand Total:</strong> ₹${invoice.grandTotal.toLocaleString("en-IN")}</p>
          <p style="margin: 0 0 6px;"><strong>Amount Paid:</strong> ₹${invoice.amountPaid.toLocaleString("en-IN")}</p>
          <p style="margin: 0 0 6px;"><strong>Balance Due:</strong> ₹${invoice.balanceDue.toLocaleString("en-IN")}</p>
          <p style="margin: 0;"><strong>Status:</strong> ${invoice.status.toUpperCase()} · Due ${invoice.dueDate}</p>
        </div>
        ${payNowBlock}
        <p>View or download your invoice anytime in your <a href="${portalLink}">Customer Portal</a>.</p>
      `,
      attachments: [
        {
          filename: `${invoice.invoiceNumber}.pdf`,
          content: pdfBytes,
          contentType: "application/pdf",
        },
      ],
    });

    return { sent: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "SMTP error";
    console.warn(`[INVOICE_EMAIL_ERROR] ${invoice.invoiceNumber}:`, err);
    return { sent: false, error: msg };
  }
}

/**
 * Idempotently creates an Invoice from a Booking (if one does not already exist)
 * and emails the PDF to the customer.
 */
export async function ensureInvoiceForBooking(
  bookingId: string | mongoose.Types.ObjectId,
  options: {
    sendEmailNow?: boolean;
    reason?: "created" | "booking_completed";
    technicianName?: string;
    technicianNotes?: string;
  } = {}
): Promise<{
  invoice: IInvoice | null;
  alreadyExisted: boolean;
  emailSent: boolean;
  skippedZeroQuote?: boolean;
}> {
  const booking = await Booking.findById(bookingId)
    .populate("customerId", "name email phone")
    .lean();

  if (!booking) {
    return { invoice: null, alreadyExisted: false, emailSent: false };
  }

  const business = await Business.findById(booking.businessId).lean();
  if (!business) {
    return { invoice: null, alreadyExisted: false, emailSent: false };
  }

  // Check if an invoice already exists for this booking (direct or via linked quotation)
  const linkedQuote = await Quotation.findOne({
    bookingId: booking._id,
    convertedInvoiceId: { $ne: null },
  })
    .select("convertedInvoiceId")
    .lean();

  const existing = await Invoice.findOne({
    businessId: booking.businessId,
    $or: [
      { sourceType: "booking", sourceId: booking._id },
      ...(linkedQuote?.convertedInvoiceId
        ? [{ _id: linkedQuote.convertedInvoiceId }]
        : []),
    ],
  });

  if (existing) {
    let dirty = false;

    if (!existing.paymentToken) {
      existing.paymentToken = randomBytes(18).toString("hex");
      dirty = true;
    }

    if (
      booking.paymentStatus === "paid" &&
      existing.status !== "paid" &&
      existing.status !== "void"
    ) {
      if (existing.balanceDue > 0) {
        existing.payments.push({
          amount: existing.balanceDue,
          method: "online",
          reference: `Settled on booking ${booking.bookingNumber} completion`,
          recordedAt: new Date(),
        });
      }
      existing.amountPaid = existing.grandTotal;
      existing.balanceDue = 0;
      existing.status = "paid";
      existing.paidAt = new Date();
      dirty = true;
    }

    if (dirty) {
      await existing.save();
    }

    let emailSent = false;
    if (options.sendEmailNow) {
      const mail = await emailInvoicePdf(business, existing, {
        reason: options.reason ?? "booking_completed",
        technicianName: options.technicianName,
        technicianNotes: options.technicianNotes,
      });
      emailSent = mail.sent;
    }

    return { invoice: existing, alreadyExisted: true, emailSent };
  }

  // Do not generate a ₹0 tax invoice for a quote-based inspection with no approved quote yet
  if (
    booking.serviceSnapshot.pricingType === "quote" &&
    (booking.pricing.totalAmount || 0) <= 0
  ) {
    return {
      invoice: null,
      alreadyExisted: false,
      emailSent: false,
      skippedZeroQuote: true,
    };
  }

  const cust = booking.customerId as unknown as {
    _id?: mongoose.Types.ObjectId;
    name?: string;
    email?: string;
    phone?: string;
  } | null;

  const taxRate =
    booking.pricing.serviceAmount > 0 && booking.pricing.taxAmount > 0
      ? Math.round(
          (booking.pricing.taxAmount / booking.pricing.serviceAmount) * 100
        )
      : 0;

  const totals = computeBillingTotals(
    [
      {
        description: booking.serviceSnapshot.title,
        itemType: "service",
        quantity: 1,
        unitPrice: booking.pricing.serviceAmount,
        taxRate,
      },
    ],
    0
  );

  const invoiceNumber = await generateNextDocumentNumber(
    business._id.toString(),
    "invoice"
  );

  const isPaid = booking.paymentStatus === "paid";
  const hasPositiveAmount = totals.grandTotal > 0;
  const dueDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const invoice = await Invoice.create({
    invoiceNumber,
    paymentToken: randomBytes(18).toString("hex"),
    businessId: business._id,
    customerUserId: cust?._id ?? null,
    customerSnapshot: {
      name: cust?.name || "Customer",
      email: (cust?.email || "").toLowerCase().trim(),
      phone: normalizePhone(booking.customerPhone || cust?.phone),
      address: `${booking.address.line1}, ${booking.address.city}, ${booking.address.state} - ${booking.address.pincode}`,
      gstNumber: "",
    },
    sourceType: "booking",
    sourceId: booking._id,
    title: `${booking.serviceSnapshot.title} (${booking.bookingNumber})`,
    lineItems: totals.lineItems,
    subtotal: totals.subtotal,
    discountAmount: 0,
    taxTotal: totals.taxTotal,
    grandTotal: totals.grandTotal,
    amountPaid: isPaid ? totals.grandTotal : 0,
    balanceDue: isPaid ? 0 : totals.grandTotal,
    dueDate,
    status: isPaid || !hasPositiveAmount ? "paid" : "unpaid",
    paidAt: isPaid || !hasPositiveAmount ? new Date() : null,
    payments:
      isPaid && hasPositiveAmount
        ? [
            {
              amount: totals.grandTotal,
              method: "online",
              reference: `Settled on booking ${booking.bookingNumber} completion`,
              recordedAt: new Date(),
            },
          ]
        : [],
    notes: options.technicianNotes || "",
  });

  let emailSent = false;
  if (options.sendEmailNow !== false) {
    const mail = await emailInvoicePdf(business, invoice, {
      reason: options.reason ?? "created",
      technicianName: options.technicianName,
      technicianNotes: options.technicianNotes,
    });
    emailSent = mail.sent;
  }

  return { invoice, alreadyExisted: false, emailSent };
}
