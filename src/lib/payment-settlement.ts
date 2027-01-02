import { round2 } from "@/lib/billing-math";
import { emailInvoicePdf } from "@/lib/billing-service";
import { activateAmcSubscription } from "@/lib/amc-service";
import { rewardReferrerOnFirstPaidCheckout } from "@/lib/promo-engine";
import { notifyUsers, type NotifyPayload } from "@/lib/notifications";
import { PaymentTransaction } from "@/models/PaymentTransaction";
import { Invoice } from "@/models/Invoice";
import { Order, type IOrder } from "@/models/Order";
import { Booking } from "@/models/Booking";
import { Business } from "@/models/Business";
import {
  activateBusinessSubscription,
  activateSponsoredCampaign,
} from "@/lib/monetization-settlement";


export interface CapturePaymentInput {
  gatewayOrderId: string;
  gatewayPaymentId: string;
  gatewaySignature?: string;
  paymentMethod?: string;
  webhookEventId?: string;
}

async function applyInvoicePayment(params: {
  invoiceId: string;
  amount: number;
  gatewayPaymentId: string;
  methodLabel: string;
  creditBusinessWallet: boolean;
}) {
  const invoice = await Invoice.findById(params.invoiceId);
  if (!invoice || invoice.status === "void") return null;

  const refText = `Razorpay (${params.gatewayPaymentId})`;
  const alreadyRecorded = (invoice.payments || []).some(
    (p: { reference?: string }) => p.reference === refText
  );
  if (alreadyRecorded) return { invoice, business: null, appliedAmount: 0 };

  const appliedAmount = round2(
    Math.min(params.amount, Number(invoice.balanceDue ?? invoice.grandTotal))
  );

  if (appliedAmount > 0) {
    invoice.payments.push({
      amount: appliedAmount,
      method: "online",
      reference: refText,
      recordedAt: new Date(),
    });

    invoice.amountPaid = round2((invoice.amountPaid || 0) + appliedAmount);
    invoice.balanceDue = round2(
      Math.max(0, Number(invoice.grandTotal || 0) - invoice.amountPaid)
    );
    invoice.status = invoice.balanceDue <= 0 ? "paid" : "partial";
    if (invoice.status === "paid") {
      invoice.paidAt = new Date();
    }
    await invoice.save();
  }

  const business = await Business.findById(invoice.businessId);

  if (params.creditBusinessWallet && business && appliedAmount > 0) {
    await Business.updateOne(
      { _id: business._id },
      { $inc: { walletBalance: appliedAmount } }
    );
  }

  if (business && appliedAmount > 0) {
    await emailInvoicePdf(business, invoice, {
      reason: "payment_received",
      paidAmount: appliedAmount,
      paymentMethod: params.methodLabel || "online",
    }).catch(() => {});
  }

  return { invoice, business, appliedAmount };
}

async function settlePaidOrder(
  order: IOrder,
  gatewayPaymentId: string,
  paymentMethod: string,
  alerts: NotifyPayload[],
  includeCustomerAlert: boolean
) {
  const orderAmount = round2(Number(order.pricing?.grandTotal || 0));

  order.paymentMethod = "online";
  order.paymentStatus = "paid";
  if (order.fulfillmentStatus === "pending") {
    order.fulfillmentStatus = "confirmed";
  }
  await order.save();

  if (order.invoiceId) {
    // Delivery OTP handoff credits the business wallet; do not double-credit here
    await applyInvoicePayment({
      invoiceId: order.invoiceId.toString(),
      amount: orderAmount,
      gatewayPaymentId,
      methodLabel: paymentMethod,
      creditBusinessWallet: false,
    });
  }

  const business = await Business.findById(order.businessId)
    .select("ownerId name")
    .lean();

  if (business?.ownerId) {
    alerts.push({
      recipientUserId: business.ownerId,
      portal: "business",
      businessId: order.businessId,
      category: "order",
      title: `Prepaid order paid · ${order.orderNumber}`,
      message: `₹${orderAmount.toLocaleString("en-IN")} received online via Razorpay (${gatewayPaymentId}). Ready to dispatch.`,
      href: `/business/${order.businessId.toString()}/products`,
    });
  }

  if (includeCustomerAlert) {
    alerts.push({
      recipientUserId: order.customerId,
      portal: "customer",
      category: "order",
      title: `Payment confirmed · ${order.orderNumber}`,
      message: `₹${orderAmount.toLocaleString("en-IN")} paid online. Your order is now confirmed.`,
      href: "/customer/orders",
    });
  }
}

export async function capturePaymentTransaction(input: CapturePaymentInput) {
  const updateOps: Record<string, unknown> = {
    $set: {
      status: "captured",
      gatewayPaymentId: input.gatewayPaymentId,
      ...(input.gatewaySignature
        ? { gatewaySignature: input.gatewaySignature }
        : {}),
      ...(input.paymentMethod ? { method: input.paymentMethod } : {}),
      capturedAt: new Date(),
    },
  };

  if (input.webhookEventId) {
    updateOps.$addToSet = { webhookEventIds: input.webhookEventId };
  }

  // Atomic idempotency gate: transitions from non-captured -> captured ONCE
  const tx = await PaymentTransaction.findOneAndUpdate(
    {
      gatewayOrderId: input.gatewayOrderId,
      status: { $ne: "captured" },
    },
    updateOps,
    { new: true }
  );

  if (!tx) {
    const existing = await PaymentTransaction.findOne({
      gatewayOrderId: input.gatewayOrderId,
    }).lean();

    if (!existing) {
      return { ok: false as const, reason: "Transaction not found." };
    }

    if (input.webhookEventId) {
      await PaymentTransaction.updateOne(
        { _id: existing._id },
        { $addToSet: { webhookEventIds: input.webhookEventId } }
      );
    }

    // Self-heal if a prior AMC activation threw after the transaction was marked captured
    if (existing.targetType === "amc_subscription") {
      await activateAmcSubscription({
        subscriptionId: existing.targetId.toString(),
        gatewayPaymentId: existing.gatewayPaymentId || input.gatewayPaymentId,
        paymentMethod: existing.method || input.paymentMethod || "online",
      });
    }

        if (existing.targetType === "sponsored_campaign") {
      await activateSponsoredCampaign({
        campaignId: existing.targetId.toString(),
        gatewayPaymentId: existing.gatewayPaymentId || input.gatewayPaymentId,
        paymentMethod: existing.method || input.paymentMethod || "online",
      });
    } else if (existing.targetType === "business_subscription") {
      await activateBusinessSubscription({
        subscriptionId: existing.targetId.toString(),
        gatewayPaymentId: existing.gatewayPaymentId || input.gatewayPaymentId,
        paymentMethod: existing.method || input.paymentMethod || "online",
      });
    }

    return {
      ok: true as const,
      alreadyCaptured: true,
      transactionId: existing._id.toString(),
      targetType: existing.targetType,
      targetId: existing.targetId.toString(),
      amount: existing.amount,
    };
  }

  const alerts: NotifyPayload[] = [];
  const amount = round2(tx.amount);
  const methodLabel = input.paymentMethod || "online";
  let referralCandidate: {
    customerUserId: string;
    referenceType: "order" | "booking";
    referenceId: string;
  } | null = null;

  if (tx.targetType === "invoice") {
    const result = await applyInvoicePayment({
      invoiceId: tx.targetId.toString(),
      amount,
      gatewayPaymentId: input.gatewayPaymentId,
      methodLabel,
      creditBusinessWallet: true,
    });

    if (result?.invoice) {
      const { invoice, business } = result;

      if (
        invoice.sourceType === "order" &&
        invoice.sourceId &&
        invoice.status === "paid"
      ) {
        await Order.updateOne(
          { _id: invoice.sourceId },
          { $set: { paymentStatus: "paid" } }
        );
      }
      if (
        invoice.sourceType === "booking" &&
        invoice.sourceId &&
        invoice.status === "paid"
      ) {
        await Booking.updateOne(
          { _id: invoice.sourceId },
          { $set: { paymentStatus: "paid" } }
        );
      }

      if (business?.ownerId) {
        alerts.push({
          recipientUserId: business.ownerId,
          portal: "business",
          businessId: business._id,
          category: "invoice",
          title: `Online payment received · ${invoice.invoiceNumber}`,
          message: `₹${amount.toLocaleString("en-IN")} paid online via Razorpay (${input.gatewayPaymentId}).`,
          href: `/business/${business._id.toString()}/billing`,
        });
      }

      if (tx.customerId) {
        alerts.push({
          recipientUserId: tx.customerId,
          portal: "customer",
          category: "invoice",
          title: `Payment confirmed · ${invoice.invoiceNumber}`,
          message: `Your online payment of ₹${amount.toLocaleString("en-IN")} was confirmed. Paid PDF emailed.`,
          href: "/customer/billing",
        });

        if (invoice.status === "paid") {
          referralCandidate = {
            customerUserId: tx.customerId.toString(),
            referenceType:
              invoice.sourceType === "booking" ? "booking" : "order",
            referenceId: invoice.invoiceNumber,
          };
        }
      }
    }
  } else if (tx.targetType === "order") {
    const order = await Order.findById(tx.targetId);
    if (order) {
      await settlePaidOrder(
        order,
        input.gatewayPaymentId,
        methodLabel,
        alerts,
        true
      );
      referralCandidate = {
        customerUserId: order.customerId.toString(),
        referenceType: "order",
        referenceId: order.orderNumber,
      };
    }
  } else if (tx.targetType === "order_group") {
    const orderQuery =
      tx.targetIds && tx.targetIds.length > 0
        ? { _id: { $in: tx.targetIds } }
        : { orderGroupId: tx.orderGroupId };

    const orders = await Order.find(orderQuery);
    for (const order of orders) {
      if (
        order.fulfillmentStatus !== "cancelled" &&
        order.paymentStatus !== "paid"
      ) {
        await settlePaidOrder(
          order,
          input.gatewayPaymentId,
          methodLabel,
          alerts,
          false
        );
      }
    }

    if (tx.customerId && orders.length > 0) {
      alerts.push({
        recipientUserId: tx.customerId,
        portal: "customer",
        category: "order",
        title: `Checkout paid · ${tx.orderGroupId || orders[0].orderNumber}`,
        message: `₹${amount.toLocaleString("en-IN")} paid online across ${orders.length} order${orders.length === 1 ? "" : "s"}.`,
        href: "/customer/orders",
      });
      referralCandidate = {
        customerUserId: tx.customerId.toString(),
        referenceType: "order",
        referenceId: tx.orderGroupId || orders[0].orderNumber,
      };
    }
  } else if (tx.targetType === "booking") {
    const booking = await Booking.findById(tx.targetId);
    if (booking) {
      const total = round2(Number(booking.pricing?.totalAmount || amount));
      booking.paymentStatus = amount >= total ? "paid" : "partial";
      if (booking.status === "pending") {
        booking.status = "confirmed";
      }
      await booking.save();

      const business = await Business.findById(booking.businessId)
        .select("ownerId name")
        .lean();

      if (business?.ownerId) {
        alerts.push({
          recipientUserId: business.ownerId,
          portal: "business",
          businessId: booking.businessId,
          category: "booking",
          title: `Booking payment received · ${booking.bookingNumber}`,
          message: `₹${amount.toLocaleString("en-IN")} received online via Razorpay (${input.gatewayPaymentId}).`,
          href: `/business/${booking.businessId.toString()}/bookings`,
        });
      }

      alerts.push({
        recipientUserId: booking.customerId,
        portal: "customer",
        category: "booking",
        title: `Booking payment confirmed · ${booking.bookingNumber}`,
        message: `₹${amount.toLocaleString("en-IN")} paid online via Razorpay.`,
        href: "/customer/bookings",
      });

      referralCandidate = {
        customerUserId: booking.customerId.toString(),
        referenceType: "booking",
        referenceId: booking.bookingNumber,
      };
    }
  } else if (tx.targetType === "amc_subscription") {
    await activateAmcSubscription({
      subscriptionId: tx.targetId.toString(),
      gatewayPaymentId: input.gatewayPaymentId,
      paymentMethod: methodLabel,
    });
    if (tx.customerId) {
      referralCandidate = {
        customerUserId: tx.customerId.toString(),
        referenceType: "booking",
        referenceId: tx.receiptNumber,
      };
    }
  } else if (tx.targetType === "sponsored_campaign") {
    await activateSponsoredCampaign({
      campaignId: tx.targetId.toString(),
      gatewayPaymentId: input.gatewayPaymentId,
      paymentMethod: methodLabel,
    });
  } else if (tx.targetType === "business_subscription") {
    await activateBusinessSubscription({
      subscriptionId: tx.targetId.toString(),
      gatewayPaymentId: input.gatewayPaymentId,
      paymentMethod: methodLabel,
    });
  }

  if (alerts.length > 0) {
    await notifyUsers(alerts).catch(() => {});
  }

  if (referralCandidate) {
    await rewardReferrerOnFirstPaidCheckout(referralCandidate).catch(() => {});
  }

  return {
    ok: true as const,
    alreadyCaptured: false,
    transactionId: tx._id.toString(),
    targetType: tx.targetType,
    targetId: tx.targetId.toString(),
    amount,
  };
}
