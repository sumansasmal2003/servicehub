import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { round2 } from "@/lib/billing-math";
import { createRazorpayOrder } from "@/lib/razorpay";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { PaymentTransaction } from "@/models/PaymentTransaction";
import { Invoice } from "@/models/Invoice";
import { Order } from "@/models/Order";
import { Booking } from "@/models/Booking";
import { Business } from "@/models/Business";
import { AmcSubscription } from "@/models/AmcSubscription";
import { SponsoredCampaign } from "@/models/SponsoredCampaign";
import { BusinessSubscription } from "@/models/BusinessSubscription";

const createOrderSchema = z.object({
  targetType: z.enum([
    "invoice",
    "order",
    "order_group",
    "booking",
    "amc_subscription",
    "sponsored_campaign",
    "business_subscription",
  ]),
  targetId: z.string().trim().optional().default(""),
  orderGroupId: z.string().trim().optional().default(""),
  payToken: z.string().trim().optional().default(""),
  customAmount: z.number().positive().optional(),
});

export async function POST(request: Request) {
  try {
    await connectDB();
    const body = await request.json();
    const parsed = createOrderSchema.parse(body);

    const session = await getSession();

    let resolvedTargetId: mongoose.Types.ObjectId;
    let resolvedTargetIds: mongoose.Types.ObjectId[] = [];
    let resolvedOrderGroupId = "";
    let businessId: mongoose.Types.ObjectId;
    let businessName = "ServiceHub";
    let customerId: mongoose.Types.ObjectId | null = null;
    let payerName = session?.name || "";
    let payerEmail = session?.email || "";
    let payerPhone = "";
    let payableInr = 0;
    let receiptPrefix = "PAY";
    let description = "ServiceHub Online Payment";

    if (parsed.targetType === "order_group") {
      if (!session || session.role !== "customer") {
        return fail("Customer sign-in required to pay for orders.", 401);
      }

      if (parsed.orderGroupId.length < 3) {
        return fail("Invalid order group ID.", 400);
      }

      const groupOrders = await Order.find({
        orderGroupId: parsed.orderGroupId,
        customerId: session.userId,
        fulfillmentStatus: { $ne: "cancelled" },
      }).lean();

      if (groupOrders.length === 0) {
        return fail("Order group not found.", 404);
      }

      const unpaidOrders = groupOrders.filter(
        (o) => o.paymentStatus !== "paid"
      );
      if (unpaidOrders.length === 0) {
        return fail("All orders in this checkout group are already paid.", 400);
      }

      resolvedTargetId = unpaidOrders[0]._id;
      resolvedTargetIds = unpaidOrders.map((o) => o._id);
      resolvedOrderGroupId = parsed.orderGroupId;
      businessId = unpaidOrders[0].businessId;
      customerId = unpaidOrders[0].customerId;
      payerPhone = unpaidOrders[0].customerPhone || "";
      payableInr = round2(
        unpaidOrders.reduce(
          (sum, o) => sum + Number(o.pricing?.grandTotal || 0),
          0
        )
      );

      if (unpaidOrders.length === 1) {
        const biz = await Business.findById(businessId).select("name").lean();
        businessName = biz?.name || "ServiceHub Store";
        receiptPrefix = unpaidOrders[0].orderNumber;
        description = `Order ${unpaidOrders[0].orderNumber} · ${businessName}`;
      } else {
        businessName = "ServiceHub Marketplace";
        receiptPrefix = parsed.orderGroupId;
        description = `Checkout ${parsed.orderGroupId} (${unpaidOrders.length} sellers)`;
      }
    } else {
      if (!mongoose.Types.ObjectId.isValid(parsed.targetId)) {
        return fail("Invalid target ID.", 400);
      }
      resolvedTargetId = new mongoose.Types.ObjectId(parsed.targetId);

      if (parsed.targetType === "invoice") {
        const invoice = await Invoice.findById(resolvedTargetId).lean();
        if (!invoice) return fail("Invoice not found.", 404);
        if (invoice.status === "paid" || invoice.balanceDue <= 0) {
          return fail("This invoice is already fully paid.", 400);
        }
        if (invoice.status === "void") {
          return fail("This invoice has been voided.", 400);
        }

        const tokenMatches =
          Boolean(parsed.payToken) &&
          Boolean(invoice.paymentToken) &&
          parsed.payToken === invoice.paymentToken;

        const customerMatches =
          Boolean(session) &&
          invoice.customerUserId?.toString() === session?.userId;

        if (!tokenMatches && !customerMatches) {
          return fail("Unauthorized to pay this invoice.", 403);
        }

        const biz = await Business.findById(invoice.businessId)
          .select("name")
          .lean();

        businessId = invoice.businessId;
        businessName = biz?.name || "ServiceHub Merchant";
        customerId = invoice.customerUserId ?? null;
        payerName = invoice.customerSnapshot?.name || payerName;
        payerEmail = invoice.customerSnapshot?.email || payerEmail;
        payerPhone = invoice.customerSnapshot?.phone || "";

        const balanceDue = round2(Number(invoice.balanceDue || 0));
        payableInr =
          parsed.customAmount && parsed.customAmount < balanceDue
            ? round2(Math.max(1, parsed.customAmount))
            : balanceDue;

        receiptPrefix = invoice.invoiceNumber;
        description = `Invoice ${invoice.invoiceNumber} · ${invoice.title || businessName}`;
      } else if (parsed.targetType === "order") {
        if (!session || session.role !== "customer") {
          return fail("Customer sign-in required to pay for an order.", 401);
        }

        const order = await Order.findOne({
          _id: resolvedTargetId,
          customerId: session.userId,
        }).lean();

        if (!order) return fail("Order not found.", 404);
        if (order.paymentStatus === "paid") {
          return fail("This order is already paid.", 400);
        }
        if (order.fulfillmentStatus === "cancelled") {
          return fail("Cannot pay for a cancelled order.", 400);
        }

        const biz = await Business.findById(order.businessId)
          .select("name")
          .lean();

        businessId = order.businessId;
        businessName = biz?.name || "ServiceHub Store";
        customerId = order.customerId;
        payerPhone = order.customerPhone || "";
        payableInr = round2(Number(order.pricing?.grandTotal || 0));
        receiptPrefix = order.orderNumber;
        description = `Order ${order.orderNumber} · ${businessName}`;
      } else if (parsed.targetType === "amc_subscription") {
        if (!session || session.role !== "customer") {
          return fail("Customer sign-in required to pay for an AMC plan.", 401);
        }
        const sub = await AmcSubscription.findOne({
          _id: resolvedTargetId,
          customerId: session.userId,
        }).lean();
        if (!sub) return fail("AMC subscription not found.", 404);
        if (sub.paymentStatus === "paid") {
          return fail("This AMC contract is already paid.", 400);
        }
        const biz = await Business.findById(sub.businessId)
          .select("name")
          .lean();
        businessId = sub.businessId;
        businessName = biz?.name || "ServiceHub Provider";
        customerId = sub.customerId;
        payerPhone = sub.customerPhone || "";
        payableInr = round2(Number(sub.pricing?.grandTotal || 0));
        receiptPrefix = sub.subscriptionNumber;
        description = `AMC ${sub.subscriptionNumber} · ${sub.planSnapshot.title}`;
      } else if (parsed.targetType === "sponsored_campaign") {
        if (
          !session ||
          !["business_owner", "admin", "super_admin"].includes(session.role)
        ) {
          return fail(
            "Business owner sign-in required to pay for a Sponsored Listing.",
            401
          );
        }

        const campaign = await SponsoredCampaign.findById(
          resolvedTargetId
        ).lean();
        if (!campaign) return fail("Sponsored campaign not found.", 404);
        if (campaign.paymentStatus === "paid") {
          return fail("This Sponsored Listing campaign is already paid.", 400);
        }
        if (campaign.status !== "pending_payment") {
          return fail(
            `Campaign cannot be paid from status "${campaign.status}".`,
            400
          );
        }

        const biz = await Business.findById(campaign.businessId)
          .select("name ownerId contactEmail contactPhone isActive kyc.status")
          .lean();
        if (!biz) return fail("Business not found.", 404);

        const isAdmin =
          session.role === "admin" || session.role === "super_admin";
        if (!isAdmin && biz.ownerId.toString() !== session.userId) {
          return fail("Unauthorized to pay for this campaign.", 403);
        }
        if (!biz.isActive || biz.kyc?.status !== "approved") {
          return fail(
            "Business must be active and KYC-approved to activate a Sponsored Listing.",
            403
          );
        }

        businessId = biz._id;
        businessName = process.env.NEXT_PUBLIC_APP_NAME || "ServiceHub Ads";
        customerId = new mongoose.Types.ObjectId(session.userId);
        payerName = biz.name || payerName;
        payerEmail = biz.contactEmail || payerEmail;
        payerPhone = biz.contactPhone || "";
        payableInr = round2(Number(campaign.grandTotal || 0));
        receiptPrefix = campaign.campaignNumber;
        description = `${campaign.durationDays}d Boost · ${campaign.targetTitleSnapshot}`;
      } else if (parsed.targetType === "business_subscription") {
        if (
          !session ||
          !["business_owner", "admin", "super_admin"].includes(session.role)
        ) {
          return fail(
            "Business owner sign-in required to pay for a Pro Seller plan.",
            401
          );
        }

        const sub = await BusinessSubscription.findById(
          resolvedTargetId
        ).lean();
        if (!sub) return fail("Subscription order not found.", 404);
        if (sub.paymentStatus === "paid") {
          return fail("This subscription order is already paid.", 400);
        }
        if (sub.status !== "pending_payment") {
          return fail(
            `Subscription cannot be paid from status "${sub.status}".`,
            400
          );
        }

        const biz = await Business.findById(sub.businessId)
          .select("name ownerId contactEmail contactPhone isActive")
          .lean();
        if (!biz) return fail("Business not found.", 404);

        const isAdmin =
          session.role === "admin" || session.role === "super_admin";
        if (!isAdmin && biz.ownerId.toString() !== session.userId) {
          return fail("Unauthorized to pay for this subscription.", 403);
        }
        if (!biz.isActive) {
          return fail("Suspended businesses cannot activate paid plans.", 403);
        }

        businessId = biz._id;
        businessName =
          process.env.NEXT_PUBLIC_APP_NAME || "ServiceHub Pro Plans";
        customerId = new mongoose.Types.ObjectId(session.userId);
        payerName = biz.name || payerName;
        payerEmail = biz.contactEmail || payerEmail;
        payerPhone = biz.contactPhone || "";
        payableInr = round2(Number(sub.grandTotal || 0));
        receiptPrefix = sub.subscriptionNumber;
        description = `${sub.planName} (${sub.billingCycle}) · ${biz.name}`;
      } else {
        // booking (full or advance online payment)
        if (!session || session.role !== "customer") {
          return fail("Customer sign-in required to pay for a booking.", 401);
        }

        const booking = await Booking.findOne({
          _id: resolvedTargetId,
          customerId: session.userId,
        }).lean();

        if (!booking) return fail("Booking not found.", 404);
        if (booking.status === "cancelled") {
          return fail("Cannot pay for a cancelled booking.", 400);
        }
        if (booking.paymentStatus === "paid") {
          return fail("This booking is already paid.", 400);
        }

        const biz = await Business.findById(booking.businessId)
          .select("name")
          .lean();

        businessId = booking.businessId;
        businessName = biz?.name || "ServiceHub Provider";
        customerId = booking.customerId;
        payerPhone = booking.customerPhone || "";

        const totalAmount = round2(Number(booking.pricing?.totalAmount || 0));
        if (totalAmount <= 0) {
          return fail(
            "This booking is quote-based. Pay once a quotation/invoice is issued.",
            400
          );
        }

        payableInr =
          parsed.customAmount && parsed.customAmount < totalAmount
            ? round2(Math.max(1, parsed.customAmount))
            : totalAmount;

        receiptPrefix = booking.bookingNumber;
        description = `Booking ${booking.bookingNumber} · ${booking.serviceSnapshot?.title || "Service"}`;
      }
    }

    if (payableInr < 1) {
      return fail("Payable amount must be at least ₹1.", 400);
    }

    const receiptNumber = `${receiptPrefix}-${Date.now().toString().slice(-6)}`;

    const { order: rzpOrder, keyId, amountPaise } = await createRazorpayOrder({
      amountInr: payableInr,
      receipt: receiptNumber,
      notes: {
        targetType: parsed.targetType,
        targetId: resolvedTargetId.toString(),
        ...(resolvedOrderGroupId ? { orderGroupId: resolvedOrderGroupId } : {}),
        businessId: businessId.toString(),
      },
    });

    const tx = await PaymentTransaction.create({
      receiptNumber,
      gateway: "razorpay",
      gatewayOrderId: rzpOrder.id,
      targetType: parsed.targetType,
      targetId: resolvedTargetId,
      targetIds: resolvedTargetIds,
      orderGroupId: resolvedOrderGroupId,
      businessId,
      customerId,
      payerName,
      payerEmail,
      payerPhone,
      amount: payableInr,
      amountPaise,
      currency: "INR",
      status: "created",
    });

    return ok({
      keyId,
      transactionId: tx._id.toString(),
      gatewayOrderId: rzpOrder.id,
      amountInr: payableInr,
      amountPaise,
      currency: "INR",
      name: businessName,
      description,
      prefill: {
        name: payerName,
        email: payerEmail,
        contact: payerPhone,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
