import mongoose from "mongoose";
import { z } from "zod";
import { requireDeliveryPartner } from "@/lib/delivery-guard";
import { emailInvoicePdf } from "@/lib/billing-service";
import { round2 } from "@/lib/billing-math";
import { notifyUsers, type NotifyPayload } from "@/lib/notifications";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Business } from "@/models/Business";
import { DeliveryPartnerProfile } from "@/models/DeliveryPartnerProfile";
import { Invoice } from "@/models/Invoice";
import { Order } from "@/models/Order";

const progressSchema = z.object({
  action: z.enum([
    "accept",
    "mark_picked_up",
    "mark_out_for_delivery",
    "complete_delivery",
  ]),
  otp: z.string().trim().optional().default(""),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const guard = await requireDeliveryPartner();
    if (!guard.ok) return guard.response;

    const { orderId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return fail("Invalid order ID.", 400);
    }

    const body = await request.json();
    const parsed = progressSchema.parse(body);

    const order = await Order.findOne({
      _id: orderId,
      deliveryPartnerUserId: guard.actor.userId,
    }).select("+deliveryOtp");

    if (!order) {
      return fail("Assigned delivery order not found.", 404);
    }

    if (order.fulfillmentStatus === "cancelled") {
      return fail("This order has been cancelled.", 400);
    }

    if (parsed.action === "accept") {
      if (order.deliveryStatus !== "assigned") {
        return fail("Only newly assigned orders can be accepted.", 400);
      }
      order.deliveryStatus = "accepted";
      await order.save();

      return ok({
        message: `Accepted order ${order.orderNumber}. Head to store for pickup.`,
      });
    }

    if (parsed.action === "mark_picked_up") {
      if (
        order.deliveryStatus !== "assigned" &&
        order.deliveryStatus !== "accepted"
      ) {
        return fail(
          "Order cannot be marked as picked up from its current state.",
          400
        );
      }

      order.deliveryStatus = "picked_up";
      order.pickedUpAt = new Date();
      if (
        order.fulfillmentStatus === "pending" ||
        order.fulfillmentStatus === "confirmed" ||
        order.fulfillmentStatus === "packed"
      ) {
        order.fulfillmentStatus = "shipped";
      }
      await order.save();

      await notifyUsers([
        {
          recipientUserId: order.customerId,
          portal: "customer",
          category: "delivery",
          title: `Order picked up · ${order.orderNumber}`,
          message: `${guard.actor.name} has picked up your package from the store.`,
          href: "/customer/orders",
        },
      ]);

      return ok({ message: `Order ${order.orderNumber} marked as Picked Up.` });
    }

    if (parsed.action === "mark_out_for_delivery") {
      if (order.deliveryStatus !== "picked_up") {
        return fail("Mark the order as Picked Up before Out for Delivery.", 400);
      }

      order.deliveryStatus = "out_for_delivery";
      order.outForDeliveryAt = new Date();
      order.fulfillmentStatus = "shipped";
      await order.save();

      await notifyUsers([
        {
          recipientUserId: order.customerId,
          portal: "customer",
          category: "delivery",
          title: `Out for delivery · ${order.orderNumber}`,
          message: `${guard.actor.name} is on the way to your address. Keep your 4-digit Delivery OTP ready.`,
          href: "/customer/orders",
        },
      ]);

      return ok({
        message: `Order ${order.orderNumber} is now Out for Delivery.`,
      });
    }

    // action === "complete_delivery"
    if (
      order.deliveryStatus !== "picked_up" &&
      order.deliveryStatus !== "out_for_delivery"
    ) {
      return fail("Pick up the order before completing delivery.", 400);
    }

    if (!/^\d{4}$/.test(parsed.otp)) {
      return fail(
        "Enter the 4-digit Delivery OTP provided by the customer.",
        400
      );
    }

    if (parsed.otp !== order.deliveryOtp) {
      return fail(
        "Incorrect Delivery OTP. Please confirm with the customer.",
        400
      );
    }

    order.deliveryStatus = "delivered";
    order.fulfillmentStatus = "delivered";
    order.paymentStatus = "paid";
    order.deliveredAt = new Date();
    await order.save();

    const riderPayout = round2(Number(order.deliveryPayoutAmount || 0));
    const bizNet = round2(
      Math.max(0, Number(order.pricing.businessNetAmount || 0) - riderPayout)
    );
    const isCodOrder = String(order.paymentMethod || "").toLowerCase() === "cod";
    const codCollectedAmount = isCodOrder
      ? round2(Number(order.pricing?.grandTotal || 0))
      : 0;

    let updatedCodCashInHand = 0;
    let reachedCodLimit = false;
    let riderCodLimit = 5000;

    if (order.deliveryPartnerProfileId) {
      const incFields: Record<string, number> = {
        walletBalance: riderPayout,
        totalDeliveriesCompleted: 1,
        activeOrderCount: -1,
      };

      if (codCollectedAmount > 0) {
        incFields.codCashInHand = codCollectedAmount;
        incFields.totalCodCollected = codCollectedAmount;
      }

      const updatedProfile = await DeliveryPartnerProfile.findByIdAndUpdate(
        order.deliveryPartnerProfileId,
        { $inc: incFields },
        { new: true }
      );

      if (updatedProfile) {
        const clampedActive = Math.max(0, updatedProfile.activeOrderCount || 0);
        const setFields: Record<string, unknown> = {};

        if (updatedProfile.activeOrderCount < 0) {
          setFields.activeOrderCount = clampedActive;
        }
        if (
          updatedProfile.availabilityStatus === "busy" &&
          clampedActive < (updatedProfile.maxConcurrentOrders || 3)
        ) {
          setFields.availabilityStatus = "online";
        }

        if (Object.keys(setFields).length > 0) {
          await DeliveryPartnerProfile.updateOne(
            { _id: updatedProfile._id },
            { $set: setFields }
          );
        }

        updatedCodCashInHand = round2(Number(updatedProfile.codCashInHand || 0));
        riderCodLimit = round2(Number(updatedProfile.codCashLimit ?? 5000));
        reachedCodLimit =
          codCollectedAmount > 0 &&
          riderCodLimit > 0 &&
          updatedCodCashInHand >= riderCodLimit;
      }
    }

    const business =
      bizNet > 0
        ? await Business.findByIdAndUpdate(
            order.businessId,
            { $inc: { walletBalance: bizNet } },
            { new: true }
          )
        : await Business.findById(order.businessId);

    // Settle linked invoice and email paid PDF
    if (order.invoiceId && business) {
      const invoice = await Invoice.findById(order.invoiceId);
      if (invoice && invoice.status !== "void") {
        const settledNow = invoice.balanceDue;
        if (settledNow > 0) {
          invoice.payments.push({
            amount: settledNow,
            method: isCodOrder ? "cash" : "online",
            reference: `Delivered by ${guard.actor.name} (${order.orderNumber})`,
            recordedAt: new Date(),
          });
        }
        invoice.amountPaid = invoice.grandTotal;
        invoice.balanceDue = 0;
        invoice.status = "paid";
        invoice.paidAt = new Date();
        await invoice.save();

        await emailInvoicePdf(business, invoice, {
          reason: "payment_received",
          paidAmount: settledNow > 0 ? settledNow : invoice.grandTotal,
          paymentMethod: isCodOrder ? "cash" : "online",
        }).catch(() => {});
      }
    }

    const alerts: NotifyPayload[] = [
      {
        recipientUserId: order.customerId,
        portal: "customer",
        category: "delivery",
        title: `Delivered · ${order.orderNumber}`,
        message: `Your order has been delivered by ${guard.actor.name}. Paid invoice PDF is ready.`,
        href: "/customer/orders",
      },
    ];

    if (business?.ownerId) {
      alerts.push({
        recipientUserId: business.ownerId,
        portal: "business",
        businessId: business._id,
        category: "delivery",
        title: `Order delivered · ${order.orderNumber}`,
        message:
          codCollectedAmount > 0
            ? `${guard.actor.name} completed COD delivery (collected ₹${codCollectedAmount.toLocaleString("en-IN")} cash · ₹${bizNet.toLocaleString("en-IN")} net credited to store wallet).`
            : `${guard.actor.name} completed delivery (₹${bizNet.toLocaleString("en-IN")} net credited to store wallet).`,
        href:
          codCollectedAmount > 0
            ? `/business/${business._id.toString()}/cod`
            : `/business/${business._id.toString()}/delivery`,
      });
    }

    if (reachedCodLimit && business?._id) {
      alerts.push({
        recipientUserId: order.deliveryPartnerUserId!,
        portal: "delivery",
        businessId: business._id,
        category: "payout",
        title: "COD cash holding limit reached",
        message: `You hold ₹${updatedCodCashInHand.toLocaleString("en-IN")} COD cash (limit ₹${riderCodLimit.toLocaleString("en-IN")}). Remit cash to ${business.name} to continue receiving COD orders.`,
        href: "/delivery/cod",
      });
    }

    await notifyUsers(alerts);

    return ok({
      message:
        codCollectedAmount > 0
          ? `Delivery completed! ₹${riderPayout.toLocaleString("en-IN")} credited to your wallet · ₹${codCollectedAmount.toLocaleString("en-IN")} COD cash added to cash-in-hand.`
          : `Delivery completed! ₹${riderPayout.toLocaleString("en-IN")} credited to your earnings wallet.`,
      creditedAmount: riderPayout,
      codCollectedAmount,
      codCashInHand: updatedCodCashInHand,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
