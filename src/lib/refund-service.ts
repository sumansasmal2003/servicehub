import { randomBytes } from "crypto";
import mongoose from "mongoose";
import { round2 } from "@/lib/billing-math";
import { generateCreditNotePdfBuffer } from "@/lib/credit-note-pdf";
import { B2CL_THRESHOLD_INR } from "@/lib/gst-export";
import { sendEmail } from "@/lib/mailer";
import { notifyUsers, type NotifyPayload } from "@/lib/notifications";
import { Booking } from "@/models/Booking";
import { Business } from "@/models/Business";
import { CreditNote, type CreditNoteGstr1Bucket } from "@/models/CreditNote";
import { Dispute, type IDispute } from "@/models/Dispute";
import { Invoice } from "@/models/Invoice";
import { Order } from "@/models/Order";
import { PaymentTransaction } from "@/models/PaymentTransaction";
import { ReferralCreditLedger } from "@/models/ReferralCreditLedger";
import { User } from "@/models/User";

const GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

function normalizeGstin(raw?: string | null): string {
  const clean = (raw || "").trim().toUpperCase().replace(/\s+/g, "");
  return GSTIN_REGEX.test(clean) ? clean : "";
}

/**
 * Calls Razorpay Refunds REST API directly (zero extra SDK dependency).
 */
export async function issueRazorpayRefund(params: {
  gatewayPaymentId: string;
  amountInr: number;
  notes?: Record<string, string>;
}): Promise<{ ok: true; refundId: string } | { ok: false; error: string }> {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    return {
      ok: false,
      error: "Razorpay credentials are not configured on the server.",
    };
  }

  const amountPaise = Math.round(round2(params.amountInr) * 100);
  if (amountPaise < 100) {
    return { ok: false, error: "Refund amount must be at least ₹1.00." };
  }

  const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
  const res = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(
      params.gatewayPaymentId
    )}/refund`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountPaise,
        speed: "normal",
        notes: params.notes || {},
      }),
    }
  );

  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json?.id) {
    const msg =
      json?.error?.description ||
      json?.error?.reason ||
      `Razorpay refund failed (${res.status})`;
    return { ok: false, error: msg };
  }

  return { ok: true, refundId: String(json.id) };
}

/**
 * Atomically restores spent referral credits to the customer wallet.
 */
async function restoreReferralCredits(params: {
  customerId: mongoose.Types.ObjectId;
  amountToRestore: number;
  referenceType: "order" | "booking";
  referenceId: string;
  disputeNumber: string;
}): Promise<number> {
  const creditAmount = round2(Math.max(0, params.amountToRestore));
  if (creditAmount <= 0) return 0;

  // Idempotency check so the same dispute never restores credits twice
  const alreadyRestored = await ReferralCreditLedger.exists({
    userId: params.customerId,
    type: "refund_restore",
    referenceId: params.disputeNumber,
  });
  if (alreadyRestored) return 0;

  const updatedUser = await User.findByIdAndUpdate(
    params.customerId,
    { $inc: { referralCreditBalance: creditAmount } },
    { new: true }
  );
  if (!updatedUser) return 0;

  await ReferralCreditLedger.create({
    userId: updatedUser._id,
    type: "refund_restore",
    amount: creditAmount,
    balanceAfter: round2(updatedUser.referralCreditBalance),
    referenceType: params.referenceType,
    referenceId: params.disputeNumber,
    note: `Restored ₹${creditAmount.toLocaleString("en-IN")} referral credits from ${params.disputeNumber} (${params.referenceId}).`,
  });

  return creditAmount;
}

export interface ResolveDisputeParams {
  disputeId: string;
  adminUserId: string;
  decision: "approve_full" | "approve_partial" | "reject";
  approvedRefundAmount?: number;
  restoreCredits?: boolean;
  issueGstCreditNote?: boolean;
  adminResolutionNote: string;
}

export async function processDisputeResolution(params: ResolveDisputeParams) {
  const dispute = await Dispute.findById(params.disputeId);
  if (!dispute) {
    return { ok: false as const, status: 404, message: "Dispute not found." };
  }

  if (
    dispute.status === "resolved_refunded" ||
    dispute.status === "resolved_partial" ||
    dispute.status === "rejected"
  ) {
    return {
      ok: false as const,
      status: 409,
      message: "This dispute has already been closed.",
    };
  }

  // Handle rejection cleanly
  if (params.decision === "reject") {
    dispute.status = "rejected";
    dispute.adminResolutionNote = params.adminResolutionNote;
    dispute.resolvedBy = new mongoose.Types.ObjectId(params.adminUserId);
    dispute.resolvedAt = new Date();
    await dispute.save();

    await notifyUsers([
      {
        recipientUserId: dispute.customerId,
        portal: "customer",
        category: "system",
        title: `Dispute ${dispute.disputeNumber} closed`,
        message: `Your refund claim on ${dispute.referenceNumber} was not approved. Reason: ${params.adminResolutionNote}`,
        href: "/customer/disputes",
      },
    ]).catch(() => {});

    return {
      ok: true as const,
      dispute,
      message: `Dispute ${dispute.disputeNumber} rejected.`,
    };
  }

  // Load source Order or Booking + Invoice + Business + Customer
  const [orderDoc, bookingDoc, business, customer] = await Promise.all([
    dispute.targetType === "order" ? Order.findById(dispute.targetId) : null,
    dispute.targetType === "booking"
      ? Booking.findById(dispute.targetId)
      : null,
    Business.findById(dispute.businessId).lean(),
    User.findById(dispute.customerId).select("name email").lean(),
  ]);

  if (!orderDoc && !bookingDoc) {
    return {
      ok: false as const,
      status: 404,
      message: "Linked order or booking no longer exists.",
    };
  }

  const invoice = dispute.invoiceId
    ? await Invoice.findById(dispute.invoiceId)
    : await Invoice.findOne({
        sourceType: dispute.targetType,
        sourceId: dispute.targetId,
      });

  const grossPaid = orderDoc
    ? round2(Number(orderDoc.pricing?.grandTotal || 0))
    : round2(Number(bookingDoc?.pricing?.totalAmount || 0));

  const originalReferralUsed = orderDoc
    ? round2(Number(orderDoc.pricing?.referralCreditUsed || 0))
    : round2(Number(bookingDoc?.pricing?.referralCreditUsed || 0));

  const targetRefund =
    params.decision === "approve_full"
      ? grossPaid
      : round2(Number(params.approvedRefundAmount || 0));

  if (targetRefund < 0 || targetRefund > grossPaid) {
    return {
      ok: false as const,
      status: 400,
      message: `Approved refund must be between ₹0 and ₹${grossPaid.toLocaleString("en-IN")}.`,
    };
  }

  // 1. Find captured Razorpay payment transaction (if paid online)
  const capturedTx = await PaymentTransaction.findOne({
    status: "captured",
    gatewayPaymentId: { $ne: "" },
    $or: [
      { targetId: dispute.targetId },
      { targetIds: dispute.targetId },
      ...(invoice ? [{ targetId: invoice._id }] : []),
    ],
  }).sort({ capturedAt: -1 });

  let gatewayRefundId = "";
  let refundChannel: IDispute["refundChannel"] = "none";

  if (targetRefund > 0) {
    if (capturedTx?.gatewayPaymentId) {
      const rzp = await issueRazorpayRefund({
        gatewayPaymentId: capturedTx.gatewayPaymentId,
        amountInr: targetRefund,
        notes: {
          disputeNumber: dispute.disputeNumber,
          referenceNumber: dispute.referenceNumber,
        },
      });
      if (!rzp.ok) {
        return {
          ok: false as const,
          status: 502,
          message: `Razorpay refund failed: ${rzp.error}`,
        };
      }
      gatewayRefundId = rzp.refundId;
      refundChannel = "razorpay";
    } else {
      // COD / Cash or unpaid — credit refund directly to customer's wallet so money is instantly usable
      await restoreReferralCredits({
        customerId: dispute.customerId,
        amountToRestore: targetRefund,
        referenceType: dispute.targetType,
        referenceId: `${dispute.referenceNumber} (Refund Credit)`,
        disputeNumber: `${dispute.disputeNumber}-CASH`,
      });
      refundChannel = "wallet_credit";
    }
  }

  // 2. Restore spent referral credits proportionally (or full on full refund)
  let referralCreditRestored = 0;
  if (params.restoreCredits !== false && originalReferralUsed > 0) {
    const ratio =
      params.decision === "approve_full" || grossPaid <= 0
        ? 1
        : Math.min(1, targetRefund / grossPaid);
    const restoreAmt = round2(originalReferralUsed * ratio);
    referralCreditRestored = await restoreReferralCredits({
      customerId: dispute.customerId,
      amountToRestore: restoreAmt,
      referenceType: dispute.targetType,
      referenceId: dispute.referenceNumber,
      disputeNumber: dispute.disputeNumber,
    });
  }

  // 3. Issue GST Credit Note (CDNR / CDNUR / B2CS_ADJ) when refund > 0 and invoice exists
  let creditNoteDoc = null;
  if (params.issueGstCreditNote !== false && targetRefund > 0) {
    const taxCfg = (business?.taxConfig || {}) as {
      gstNumber?: string;
      gstin?: string;
      defaultTaxRate?: number;
    };
    const supplierGstin =
      normalizeGstin(taxCfg.gstNumber || taxCfg.gstin) || "UNREGISTERED";
    const recipientGstin = normalizeGstin(
      invoice?.customerSnapshot?.gstNumber || ""
    );

    const supplierStateCode = /^\d{2}/.test(supplierGstin)
      ? supplierGstin.slice(0, 2)
      : "19";
    const recipientStateCode = /^\d{2}/.test(recipientGstin)
      ? recipientGstin.slice(0, 2)
      : supplierStateCode;
    const isInterState = recipientStateCode !== supplierStateCode;

    // Infer effective GST rate from original invoice/order
    const origTaxTotal = round2(
      Number(
        invoice?.taxTotal ??
          orderDoc?.pricing?.taxTotal ??
          bookingDoc?.pricing?.taxAmount ??
          0
      )
    );
    const origTaxable = round2(
      Math.max(0, grossPaid - origTaxTotal)
    );
    const effectiveRate =
      origTaxable > 0 && origTaxTotal > 0
        ? round2((origTaxTotal / origTaxable) * 100)
        : 0;

    // Back-calculate taxable & tax portion of the refunded amount
    const taxableValue =
      effectiveRate > 0
        ? round2(targetRefund / (1 + effectiveRate / 100))
        : targetRefund;
    const taxReversed = round2(Math.max(0, targetRefund - taxableValue));
    const igstAmount = isInterState ? taxReversed : 0;
    const cgstAmount = isInterState ? 0 : round2(taxReversed / 2);
    const sgstAmount = isInterState ? 0 : round2(taxReversed - cgstAmount);

    let gstr1Bucket: CreditNoteGstr1Bucket = "B2CS_ADJ";
    if (recipientGstin) {
      gstr1Bucket = "CDNR";
    } else if (isInterState && grossPaid > B2CL_THRESHOLD_INR) {
      gstr1Bucket = "CDNUR";
    }

    const ym = new Date().toISOString().slice(0, 7).replace("-", "");
    const creditNoteNumber = `CN-${ym}-${randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;

    creditNoteDoc = await CreditNote.create({
      creditNoteNumber,
      businessId: dispute.businessId,
      customerId: dispute.customerId,
      disputeId: dispute._id,
      invoiceId: invoice?._id ?? null,
      originalInvoiceNumber:
        invoice?.invoiceNumber || dispute.referenceNumber,
      originalInvoiceDate: invoice?.createdAt || dispute.createdAt,
      sourceType: dispute.targetType,
      sourceId: dispute.targetId,
      referenceNumber: dispute.referenceNumber,
      gstr1Bucket,
      supplierGstin,
      recipientGstin,
      recipientName:
        invoice?.customerSnapshot?.name || customer?.name || "Customer",
      placeOfSupply: `${recipientStateCode}-${business?.address?.state || "West Bengal"}`,
      isInterState,
      reason: params.adminResolutionNote || `Dispute ${dispute.disputeNumber}`,
      taxRate: effectiveRate,
      taxableValue,
      igstAmount,
      cgstAmount,
      sgstAmount,
      cessAmount: 0,
      noteValue: targetRefund,
      issuedAt: new Date(),
    });

    // Deduct refunded amount from business wallet (clamped at 0)
    if (business && targetRefund > 0) {
      const nextBal = round2(
        Math.max(0, Number(business.walletBalance || 0) - targetRefund)
      );
      await Business.updateOne(
        { _id: business._id },
        { $set: { walletBalance: nextBal } }
      );
    }

    if (invoice && params.decision === "approve_full") {
      invoice.notes = [
        invoice.notes,
        `Credit Note ${creditNoteNumber} issued (-₹${targetRefund})`,
      ]
        .filter(Boolean)
        .join(" | ");
      await invoice.save();
    }
  }

  // 4. Update linked Order / Booking statuses
  const isFull = params.decision === "approve_full";
  if (orderDoc) {
    orderDoc.paymentStatus = isFull ? "refunded" : orderDoc.paymentStatus;
    if (isFull) {
      orderDoc.fulfillmentStatus = "cancelled";
      orderDoc.cancellationReason = `Refunded via ${dispute.disputeNumber}`;
    }
    await orderDoc.save();
  }
  if (bookingDoc) {
    bookingDoc.paymentStatus = isFull ? "refunded" : bookingDoc.paymentStatus;
    if (isFull && bookingDoc.status !== "completed") {
      bookingDoc.status = "cancelled";
      bookingDoc.cancellationReason = `Refunded via ${dispute.disputeNumber}`;
    }
    await bookingDoc.save();
  }

  // 5. Close Dispute record
  dispute.approvedRefundAmount = targetRefund;
  dispute.referralCreditRestored = referralCreditRestored;
  dispute.gatewayRefundId = gatewayRefundId;
  dispute.refundChannel = refundChannel;
  dispute.creditNoteId = creditNoteDoc?._id ?? null;
  dispute.creditNoteNumber = creditNoteDoc?.creditNoteNumber || "";
  dispute.status = isFull ? "resolved_refunded" : "resolved_partial";
  dispute.adminResolutionNote = params.adminResolutionNote;
  dispute.resolvedBy = new mongoose.Types.ObjectId(params.adminUserId);
  dispute.resolvedAt = new Date();
  await dispute.save();

  // 6. Notifications & Credit Note PDF Email
  const alerts: NotifyPayload[] = [
    {
      recipientUserId: dispute.customerId,
      portal: "customer",
      category: "payout",
      title: `Refund approved · ${dispute.disputeNumber}`,
      message: `₹${targetRefund.toLocaleString("en-IN")} refunded (${refundChannel})${
        referralCreditRestored > 0
          ? ` + ₹${referralCreditRestored} referral credits restored`
          : ""
      }.${creditNoteDoc ? ` Credit Note ${creditNoteDoc.creditNoteNumber} issued.` : ""}`,
      href: "/customer/disputes",
    },
  ];

  if (business?.ownerId) {
    alerts.push({
      recipientUserId: business.ownerId,
      portal: "business",
      businessId: dispute.businessId,
      category: "invoice",
      title: `Dispute settled · ${dispute.disputeNumber}`,
      message: `₹${targetRefund.toLocaleString("en-IN")} refunded to customer.${
        creditNoteDoc
          ? ` GST Credit Note ${creditNoteDoc.creditNoteNumber} added to your GSTR-1.`
          : ""
      }`,
      href: `/business/${dispute.businessId.toString()}/disputes`,
    });
  }
  await notifyUsers(alerts).catch(() => {});

  if (creditNoteDoc && customer?.email && business) {
    const addr = business.address;
    const pdfBytes = await generateCreditNotePdfBuffer({
      creditNote: creditNoteDoc,
      businessName: business.name,
      businessAddress: [addr?.line1, addr?.city, addr?.state, addr?.pincode]
        .filter(Boolean)
        .join(", "),
      businessEmail: business.contactEmail || "",
      gatewayRefundId,
      referralCreditRestored,
    }).catch(() => null);

    if (pdfBytes) {
      sendEmail({
        to: customer.email,
        subject: `Refund & GST Credit Note ${creditNoteDoc.creditNoteNumber} (${dispute.referenceNumber})`,
        heading: `Refund Processed · ${dispute.disputeNumber}`,
        bodyHtml: `
          <p>Hi ${customer.name},</p>
          <p>Your dispute <strong>${dispute.disputeNumber}</strong> for <strong>${dispute.referenceNumber}</strong> has been resolved.</p>
          <div style="margin: 16px 0; padding: 14px; background: #f5f6f2; border-left: 4px solid #09090b;">
            <p style="margin: 0 0 6px;"><strong>Refund Amount:</strong> ₹${targetRefund.toLocaleString("en-IN")} (${refundChannel})</p>
            ${gatewayRefundId ? `<p style="margin: 0 0 6px;"><strong>Razorpay Refund ID:</strong> ${gatewayRefundId}</p>` : ""}
            ${referralCreditRestored > 0 ? `<p style="margin: 0 0 6px;"><strong>Referral Credits Restored:</strong> ₹${referralCreditRestored.toLocaleString("en-IN")}</p>` : ""}
            <p style="margin: 0;"><strong>GST Credit Note:</strong> ${creditNoteDoc.creditNoteNumber}</p>
          </div>
          <p>Your official GST Credit Note PDF is attached for your records.</p>
        `,
        attachments: [
          {
            filename: `${creditNoteDoc.creditNoteNumber}.pdf`,
            content: Buffer.from(pdfBytes),
            contentType: "application/pdf",
          },
        ],
      }).catch(() => {});
    }
  }

  return {
    ok: true as const,
    dispute,
    creditNoteNumber: creditNoteDoc?.creditNoteNumber || "",
    gatewayRefundId,
    referralCreditRestored,
    message: `Resolved ${dispute.disputeNumber}: ₹${targetRefund.toLocaleString("en-IN")} refunded${
      creditNoteDoc ? ` · Credit Note ${creditNoteDoc.creditNoteNumber} issued` : ""
    }.`,
  };
}
