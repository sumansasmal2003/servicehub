import { randomBytes, randomInt } from "crypto";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireCustomer } from "@/lib/customer-guard";
import { normalizePhone } from "@/lib/portal";
import {
  computeBillingTotals,
  generateNextDocumentNumber,
  round2,
} from "@/lib/billing-math";
import { emailInvoicePdf } from "@/lib/billing-service";
import { geocodeAddress, toGeoPoint } from "@/lib/location";
import { sendEmail } from "@/lib/mailer";
import { notifyUser } from "@/lib/notifications";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Product } from "@/models/Product";
import { Business } from "@/models/Business";
import { Sector } from "@/models/Sector";
import { Order } from "@/models/Order";
import { Invoice } from "@/models/Invoice";
import { BusinessCustomer } from "@/models/BusinessCustomer";
import "@/models/User";

const checkoutSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1),
        quantity: z.coerce.number().int().min(1).max(100),
      })
    )
    .min(1, "Your cart is empty"),
  paymentMethod: z.enum(["cod", "online"]).default("cod"),
  customerPhone: z
    .string()
    .trim()
    .min(7, "Valid phone number required")
    .max(20),
  customerNotes: z.string().trim().max(1000).optional().default(""),
  shippingAddress: z.object({
    line1: z.string().trim().min(3, "Shipping address is required"),
    line2: z.string().trim().optional().default(""),
    city: z.string().trim().min(2, "City is required"),
    state: z.string().trim().min(2, "State is required"),
    pincode: z.string().trim().min(4, "Pincode is required").max(12),
  }),
  shippingLatitude: z.coerce.number().min(-90).max(90).optional().nullable(),
  shippingLongitude: z.coerce.number().min(-180).max(180).optional().nullable(),
});

function isDuplicateKeyError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: number }).code === 11000
  );
}

async function resolveOrCreateCrmCustomer(params: {
  businessId: mongoose.Types.ObjectId;
  customerUserId: string;
  name: string;
  email: string;
  phone: string;
  shippingAddress: {
    line1: string;
    city: string;
    state: string;
    pincode: string;
  };
}): Promise<mongoose.Types.ObjectId | null> {
  const matchConditions: Record<string, unknown>[] = [
    { email: params.email },
    { customerUserId: params.customerUserId },
  ];
  if (params.phone) {
    matchConditions.push({ phone: params.phone });
  }

  const existing = await BusinessCustomer.findOne({
    businessId: params.businessId,
    $or: matchConditions,
  })
    .select("_id")
    .lean();

  if (existing?._id) return existing._id;

  try {
    const created = await BusinessCustomer.create({
      businessId: params.businessId,
      customerUserId: params.customerUserId,
      name: params.name,
      email: params.email,
      phone: params.phone,
      address: {
        line1: params.shippingAddress.line1,
        city: params.shippingAddress.city,
        state: params.shippingAddress.state,
        pincode: params.shippingAddress.pincode,
      },
      source: "marketplace",
      tags: ["ecommerce"],
    });
    return created._id;
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      const retryFound = await BusinessCustomer.findOne({
        businessId: params.businessId,
        $or: matchConditions,
      })
        .select("_id")
        .lean();
      return retryFound?._id ?? null;
    }
    throw err;
  }
}

async function allocateUniqueInvoiceNumber(
  businessId: mongoose.Types.ObjectId
): Promise<string> {
  let candidate = await generateNextDocumentNumber(
    businessId.toString(),
    "invoice"
  );

  const exists = await Invoice.exists({
    $or: [{ businessId, invoiceNumber: candidate }, { invoiceNumber: candidate }],
  });

  if (exists) {
    candidate = `${candidate}-${randomBytes(2).toString("hex").toUpperCase()}`;
  }

  return candidate;
}

export async function GET() {
  try {
    const guard = await requireCustomer();
    if (!guard.ok) return guard.response;

    const orders = await Order.find({ customerId: guard.actor.userId })
      .select("+deliveryOtp")
      .populate("businessId", "name contactPhone address")
      .populate("invoiceId", "invoiceNumber status")
      .populate("deliveryPartnerUserId", "name phone")
      .sort({ createdAt: -1 })
      .limit(60)
      .lean();

    return NextResponse.json(
      {
        success: true,
        data: {
          orders: orders.map((o) => {
            const biz = o.businessId as unknown as {
              name?: string;
              contactPhone?: string;
            } | null;
            const inv = o.invoiceId as unknown as {
              _id?: { toString(): string };
              invoiceNumber?: string;
              status?: string;
            } | null;
            const rider = o.deliveryPartnerUserId as unknown as {
              name?: string;
              phone?: string;
            } | null;

            const isActiveOrder =
              o.fulfillmentStatus !== "delivered" &&
              o.fulfillmentStatus !== "cancelled";

            return {
              id: o._id.toString(),
              orderGroupId: o.orderGroupId,
              orderNumber: o.orderNumber,
              items: o.items,
              shippingAddress: o.shippingAddress,
              pricing: o.pricing,
              paymentMethod: o.paymentMethod,
              paymentStatus: o.paymentStatus,
              fulfillmentStatus: o.fulfillmentStatus,
              deliveryStatus: o.deliveryStatus ?? "unassigned",
              deliveryDistanceKm: o.deliveryDistanceKm ?? 0,
              deliveryOtp: isActiveOrder ? o.deliveryOtp || "" : "",
              deliveryPartner: rider
                ? {
                    name: rider.name ?? "Delivery Partner",
                    phone: rider.phone ?? "",
                  }
                : null,
              trackingNumber: o.trackingNumber,
              courierName: o.courierName,
              cancellationReason: o.cancellationReason,
              pickedUpAt: o.pickedUpAt ?? null,
              outForDeliveryAt: o.outForDeliveryAt ?? null,
              deliveredAt: o.deliveredAt,
              createdAt: o.createdAt,
              business: {
                name: biz?.name ?? "Seller",
                contactPhone: biz?.contactPhone ?? "",
              },
              invoice: inv
                ? {
                    id: inv._id?.toString() ?? "",
                    invoiceNumber: inv.invoiceNumber ?? "",
                    status: inv.status ?? "",
                  }
                : null,
            };
          }),
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const guard = await requireCustomer();
    if (!guard.ok) return guard.response;

    const body = await request.json();
    const parsed = checkoutSchema.parse(body);

    const qtyByProduct = new Map<string, number>();
    for (const item of parsed.items) {
      if (!mongoose.Types.ObjectId.isValid(item.productId)) {
        return fail("Cart contains an invalid product.", 400);
      }
      qtyByProduct.set(
        item.productId,
        (qtyByProduct.get(item.productId) ?? 0) + item.quantity
      );
    }

    const productIds = Array.from(qtyByProduct.keys());
    const products = await Product.find({
      _id: { $in: productIds },
      isActive: true,
    }).lean();

    if (products.length !== productIds.length) {
      return fail(
        "One or more products in your cart are no longer available.",
        400
      );
    }

    const uniqueBizIds = Array.from(
      new Set(products.map((p) => p.businessId.toString()))
    );
    const businesses = await Business.find({
      _id: { $in: uniqueBizIds },
      isActive: true,
      "kyc.status": "approved",
    }).lean();

    if (businesses.length !== uniqueBizIds.length) {
      return fail(
        "One or more sellers in your cart are currently unavailable.",
        400
      );
    }

    const bizMap = new Map(businesses.map((b) => [b._id.toString(), b]));

    const sectorIds = Array.from(
      new Set(businesses.map((b) => b.sectorId.toString()))
    );
    const sectors = await Sector.find({ _id: { $in: sectorIds } })
      .select("defaultCommissionRate")
      .lean();
    const sectorCommissionMap = new Map(
      sectors.map((s) => [s._id.toString(), s.defaultCommissionRate ?? 10])
    );

    const deducted: Array<{ productId: string; qty: number }> = [];

    for (const product of products) {
      const pid = product._id.toString();
      const qty = qtyByProduct.get(pid) ?? 1;

      const updated = await Product.findOneAndUpdate(
        { _id: product._id, isActive: true, stockQty: { $gte: qty } },
        { $inc: { stockQty: -qty, totalSold: qty } },
        { new: true }
      ).lean();

      if (!updated) {
        await Promise.all(
          deducted.map((d) =>
            Product.updateOne(
              { _id: d.productId },
              { $inc: { stockQty: d.qty, totalSold: -d.qty } }
            )
          )
        );
        return fail(
          `Insufficient stock for "${product.title}". Only ${product.stockQty} left.`,
          409
        );
      }

      deducted.push({ productId: pid, qty });
    }

    let shippingGeoPoint =
      typeof parsed.shippingLatitude === "number" &&
      typeof parsed.shippingLongitude === "number"
        ? toGeoPoint(parsed.shippingLongitude, parsed.shippingLatitude)
        : undefined;

    if (!shippingGeoPoint) {
      const geocoded = await geocodeAddress(parsed.shippingAddress);
      if (geocoded) {
        shippingGeoPoint = geocoded.geoPoint;
      }
    }

    const groupedByBusiness = new Map<string, typeof products>();
    for (const product of products) {
      const bKey = product.businessId.toString();
      const list = groupedByBusiness.get(bKey) ?? [];
      list.push(product);
      groupedByBusiness.set(bKey, list);
    }

    const dateTag = new Date().toISOString().slice(2, 10).replace(/-/g, "");
    const orderGroupId = `GRP-${dateTag}-${randomBytes(2).toString("hex").toUpperCase()}`;
    const shippingStr = [
      parsed.shippingAddress.line1,
      parsed.shippingAddress.line2,
      parsed.shippingAddress.city,
      parsed.shippingAddress.state,
      parsed.shippingAddress.pincode,
    ]
      .filter(Boolean)
      .join(", ");

    const normalizedCustomerEmail = guard.actor.email.trim().toLowerCase();
    const normalizedCustomerPhone = normalizePhone(
      parsed.customerPhone || guard.actor.phone
    );

    const createdOrders: Array<{
      orderId: string;
      orderNumber: string;
      businessName: string;
      grandTotal: number;
      invoiceNumber: string;
    }> = [];

    const sideEffectTasks: Promise<unknown>[] = [];

    for (const [, bizProducts] of groupedByBusiness.entries()) {
      const bId = bizProducts[0].businessId.toString();
      const business = bizMap.get(bId)!;

      const orderItems = bizProducts.map((p) => {
        const qty = qtyByProduct.get(p._id.toString()) ?? 1;
        const base = round2(p.price * qty);
        const taxAmount = round2((base * p.taxRate) / 100);
        const lineTotal = round2(base + taxAmount);

        return {
          productId: p._id,
          title: p.title,
          sku: p.sku || "",
          unit: p.unit || "piece",
          quantity: qty,
          unitPrice: p.price,
          taxRate: p.taxRate,
          taxAmount,
          lineTotal,
        };
      });

      const subtotal = round2(
        orderItems.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0)
      );
      const taxTotal = round2(
        orderItems.reduce((sum, i) => sum + i.taxAmount, 0)
      );
      const shippingFee = round2(
        bizProducts.reduce((max, p) => Math.max(max, p.shippingFee || 0), 0)
      );
      const grandTotal = round2(subtotal + taxTotal + shippingFee);

      const commissionRate =
        business.commissionOverride ??
        sectorCommissionMap.get(business.sectorId.toString()) ??
        10;
      const platformCommissionAmount = round2((subtotal * commissionRate) / 100);
      const businessNetAmount = round2(
        Math.max(0, grandTotal - platformCommissionAmount)
      );

      const orderNumber = `ORD-${dateTag}-${randomBytes(2).toString("hex").toUpperCase()}`;
      const deliveryOtp = randomInt(1000, 10000).toString();

      // Orders ALWAYS start unpaid until Razorpay verifies capture (online) or OTP handoff (COD)
      const order = await Order.create({
        orderGroupId,
        orderNumber,
        customerId: guard.actor.userId,
        businessId: business._id,
        sectorId: business.sectorId,
        items: orderItems,
        shippingAddress: parsed.shippingAddress,
        ...(shippingGeoPoint ? { shippingLocation: shippingGeoPoint } : {}),
        customerPhone: normalizedCustomerPhone,
        customerNotes: parsed.customerNotes,
        pricing: {
          subtotal,
          taxTotal,
          shippingFee,
          grandTotal,
          platformCommissionRate: commissionRate,
          platformCommissionAmount,
          businessNetAmount,
        },
        paymentMethod: parsed.paymentMethod,
        paymentStatus: "unpaid",
        fulfillmentStatus: "pending",
        deliveryStatus: "unassigned",
        deliveryOtp,
      });

      const crmCustomerId = await resolveOrCreateCrmCustomer({
        businessId: business._id,
        customerUserId: guard.actor.userId,
        name: guard.actor.name,
        email: normalizedCustomerEmail,
        phone: normalizedCustomerPhone,
        shippingAddress: parsed.shippingAddress,
      });

      const invoiceLines = [
        ...orderItems.map((i) => ({
          description: `${i.title}${i.sku ? ` [${i.sku}]` : ""}`,
          itemType: "product" as const,
          quantity: i.quantity,
          unitPrice: i.unitPrice,
          taxRate: i.taxRate,
        })),
        ...(shippingFee > 0
          ? [
              {
                description: "Shipping & Handling",
                itemType: "other" as const,
                quantity: 1,
                unitPrice: shippingFee,
                taxRate: 0,
              },
            ]
          : []),
      ];

      const invoiceTotals = computeBillingTotals(invoiceLines, 0);
      const dueDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);

      let invoiceNumber = await allocateUniqueInvoiceNumber(business._id);

      const buildInvoicePayload = (invNum: string) => ({
        invoiceNumber: invNum,
        paymentToken: randomBytes(18).toString("hex"),
        businessId: business._id,
        crmCustomerId,
        customerUserId: guard.actor.userId,
        customerSnapshot: {
          name: guard.actor.name,
          email: normalizedCustomerEmail,
          phone: normalizedCustomerPhone,
          address: shippingStr,
          gstNumber: "",
        },
        sourceType: "order" as const,
        sourceId: order._id,
        title: `Product Order ${order.orderNumber}`,
        lineItems: invoiceTotals.lineItems,
        subtotal: invoiceTotals.subtotal,
        discountAmount: 0,
        taxTotal: invoiceTotals.taxTotal,
        grandTotal: invoiceTotals.grandTotal,
        amountPaid: 0,
        balanceDue: invoiceTotals.grandTotal,
        dueDate,
        status:
          invoiceTotals.grandTotal === 0
            ? ("paid" as const)
            : ("unpaid" as const),
        paidAt: invoiceTotals.grandTotal === 0 ? new Date() : null,
        payments: [],
        notes: parsed.customerNotes,
      });

      let invoice;
      try {
        invoice = await Invoice.create(buildInvoicePayload(invoiceNumber));
      } catch (invErr) {
        if (isDuplicateKeyError(invErr)) {
          invoiceNumber = `${invoiceNumber}-${randomBytes(2).toString("hex").toUpperCase()}`;
          invoice = await Invoice.create(buildInvoicePayload(invoiceNumber));
        } else {
          throw invErr;
        }
      }

      order.invoiceId = invoice._id;
      await order.save();

      createdOrders.push({
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        businessName: business.name,
        grandTotal: order.pricing.grandTotal,
        invoiceNumber: invoice.invoiceNumber,
      });

      const paymentModeNote =
        parsed.paymentMethod === "online"
          ? "ONLINE · Awaiting Razorpay payment"
          : "COD";

      if (business.ownerId) {
        sideEffectTasks.push(
          notifyUser({
            recipientUserId: business.ownerId,
            portal: "business",
            businessId: business._id,
            category: "order",
            title: `New order ${order.orderNumber}`,
            message: `${guard.actor.name} ordered ${orderItems.length} item${
              orderItems.length === 1 ? "" : "s"
            } (₹${order.pricing.grandTotal.toLocaleString("en-IN")} · ${paymentModeNote}).`,
            href: `/business/${business._id.toString()}/products`,
          })
        );
      }

      sideEffectTasks.push(
        emailInvoicePdf(business, invoice, { reason: "created" }),
        sendEmail({
          to: business.contactEmail,
          subject: `New Product Order: ${order.orderNumber}`,
          heading: `New Order for ${business.name}`,
          bodyHtml: `
            <p><strong>${guard.actor.name}</strong> placed order <strong>${order.orderNumber}</strong> (${orderItems.length} item${orderItems.length === 1 ? "" : "s"}).</p>
            <div style="margin: 16px 0; padding: 14px; background: #f4f4f5; border-left: 4px solid #09090b;">
              <p style="margin: 0 0 6px;"><strong>Total:</strong> ₹${order.pricing.grandTotal.toLocaleString("en-IN")} (${paymentModeNote})</p>
              <p style="margin: 0 0 6px;"><strong>Invoice:</strong> ${invoice.invoiceNumber}</p>
              <p style="margin: 0;"><strong>Ship To:</strong> ${shippingStr}</p>
            </div>
            <p>Open your Business Panel → Products &amp; Orders to confirm, pack, and dispatch this order.</p>
          `,
        }).catch(() => {})
      );
    }

    await Promise.allSettled(sideEffectTasks);

    return ok(
      {
        message:
          parsed.paymentMethod === "online"
            ? "Order created. Complete Razorpay checkout to confirm payment."
            : createdOrders.length > 1
            ? `Checkout complete! Split into ${createdOrders.length} vendor orders with PDF invoices emailed.`
            : `Order ${createdOrders[0].orderNumber} placed and Invoice ${createdOrders[0].invoiceNumber} emailed!`,
        orderGroupId,
        orders: createdOrders,
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
