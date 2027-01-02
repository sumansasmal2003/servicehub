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
import {
  commitCouponAndCredits,
  MAX_CREDIT_REDEEM_RATIO,
  previewCouponAndCredits,
  rewardReferrerOnFirstPaidCheckout,
  type PromoPreviewResult,
} from "@/lib/promo-engine";
import { computeProductWarrantyStatus } from "@/lib/warranty-utils";
import { resolveEffectiveCommissionRate } from "@/lib/monetization-service";
import { attributeSponsoredConversion } from "@/lib/sponsored-tracking";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Product } from "@/models/Product";
import { Business } from "@/models/Business";
import { Sector } from "@/models/Sector";
import { Order } from "@/models/Order";
import { Invoice } from "@/models/Invoice";
import { BusinessCustomer } from "@/models/BusinessCustomer";
import { WarrantyClaim } from "@/models/WarrantyClaim";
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
  couponCode: z.string().trim().max(32).optional().default(""),
  applyReferralCredits: z.boolean().optional().default(false),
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

function distributeProportionally(
  totalToAllocate: number,
  weights: number[]
): number[] {
  const result = weights.map(() => 0);
  if (totalToAllocate <= 0 || weights.length === 0) return result;

  const weightSum = weights.reduce((acc, w) => acc + Math.max(0, w), 0);
  if (weightSum <= 0) return result;

  let remaining = round2(totalToAllocate);
  let lastPositiveIdx = -1;

  for (let i = 0; i < weights.length; i++) {
    if (weights[i] > 0) lastPositiveIdx = i;
  }

  for (let i = 0; i < weights.length; i++) {
    const cap = round2(Math.max(0, weights[i]));
    if (cap <= 0 || remaining <= 0) continue;

    if (i === lastPositiveIdx) {
      result[i] = round2(Math.min(cap, remaining));
      remaining = round2(remaining - result[i]);
    } else {
      const share = round2((totalToAllocate * cap) / weightSum);
      const applied = round2(Math.min(cap, share, remaining));
      result[i] = applied;
      remaining = round2(remaining - applied);
    }
  }

  return result;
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

    const orderIds = orders.map((o) => o._id);
    const allProductIds = Array.from(
      new Set(orders.flatMap((o) => o.items.map((i) => i.productId.toString())))
    );

    const [productWarranties, orderClaims] = await Promise.all([
      allProductIds.length > 0
        ? Product.find({ _id: { $in: allProductIds } })
            .select("_id warrantyMonths")
            .lean()
        : [],
      orderIds.length > 0
        ? WarrantyClaim.find({
            sourceType: "order",
            sourceId: { $in: orderIds },
          })
            .sort({ createdAt: -1 })
            .lean()
        : [],
    ]);

    const productWarrantyMap = new Map<string, number>(
      productWarranties.map((p) => [
        p._id.toString(),
        Number((p as { warrantyMonths?: number }).warrantyMonths || 0),
      ])
    );

    const claimByOrderItem = new Map<string, (typeof orderClaims)[number]>();
    for (const c of orderClaims) {
      const k = `${c.sourceId.toString()}::${c.productId?.toString() || ""}`;
      if (!claimByOrderItem.has(k)) claimByOrderItem.set(k, c);
    }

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
              items: o.items.map((it) => {
                const pid = it.productId.toString();
                const wMonths =
                  Number(it.warrantyMonths || 0) ||
                  productWarrantyMap.get(pid) ||
                  0;
                const itemClaim =
                  claimByOrderItem.get(`${o._id.toString()}::${pid}`) ?? null;

                return {
                  productId: pid,
                  title: it.title,
                  sku: it.sku || "",
                  unit: it.unit || "piece",
                  quantity: it.quantity,
                  unitPrice: it.unitPrice,
                  taxRate: it.taxRate,
                  taxAmount: it.taxAmount,
                  lineTotal: it.lineTotal,
                  warrantyMonths: wMonths,
                  warranty:
                    o.fulfillmentStatus === "delivered"
                      ? computeProductWarrantyStatus(
                          o.deliveredAt || o.updatedAt,
                          wMonths
                        )
                      : null,
                  warrantyClaim: itemClaim
                    ? {
                        id: itemClaim._id.toString(),
                        claimNumber: itemClaim.claimNumber,
                        status: itemClaim.status,
                        replacementTrackingRef:
                          itemClaim.replacementTrackingRef || "",
                      }
                    : null,
                };
              }),
              shippingAddress: o.shippingAddress,
              pricing: o.pricing,
              couponCode: o.couponCode || "",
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

    // Pre-group and price each vendor order BEFORE deducting stock or committing promos
    const groupedByBusiness = new Map<string, typeof products>();
    for (const product of products) {
      const bKey = product.businessId.toString();
      const list = groupedByBusiness.get(bKey) ?? [];
      list.push(product);
      groupedByBusiness.set(bKey, list);
    }

    const dateTag = new Date().toISOString().slice(2, 10).replace(/-/g, "");
    const orderGroupId = `GRP-${dateTag}-${randomBytes(2).toString("hex").toUpperCase()}`;

    const preparedGroups = Array.from(groupedByBusiness.entries()).map(
      ([bId, bizProducts]) => {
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
            warrantyMonths: Number(
              (p as { warrantyMonths?: number }).warrantyMonths || 0
            ),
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
        const grossTotal = round2(subtotal + taxTotal + shippingFee);

        return {
          bId,
          business,
          orderId: new mongoose.Types.ObjectId(),
          orderNumber: `ORD-${dateTag}-${randomBytes(2).toString("hex").toUpperCase()}`,
          orderItems,
          subtotal,
          taxTotal,
          shippingFee,
          grossTotal,
        };
      }
    );

    const totalCartSubtotal = round2(
      preparedGroups.reduce((sum, g) => sum + g.subtotal, 0)
    );
    const totalCartGross = round2(
      preparedGroups.reduce((sum, g) => sum + g.grossTotal, 0)
    );

    // 1. Validate coupon & referral credits before modifying stock
    let promo: PromoPreviewResult = await previewCouponAndCredits({
      userId: guard.actor.userId,
      targetType: "products",
      businessIds: uniqueBizIds,
      subtotal: totalCartSubtotal,
      grossTotal: totalCartGross,
      couponCode: parsed.couponCode,
      applyReferralCredits: parsed.applyReferralCredits,
    });

    if (parsed.couponCode && !promo.validCoupon) {
      return fail(promo.couponError || "Invalid promo code.", 400);
    }

    // If coupon belongs to a specific seller in a multi-vendor cart, validate strictly on that seller's items
    if (
      promo.validCoupon &&
      promo.couponBusinessId &&
      preparedGroups.length > 1
    ) {
      const targetGroup = preparedGroups.find(
        (g) => g.bId === promo.couponBusinessId
      );
      if (!targetGroup) {
        return fail(
          "Promo code does not apply to any seller in your cart.",
          400
        );
      }

      const sellerPreview = await previewCouponAndCredits({
        userId: guard.actor.userId,
        targetType: "products",
        businessIds: [targetGroup.bId],
        subtotal: targetGroup.subtotal,
        grossTotal: targetGroup.grossTotal,
        couponCode: parsed.couponCode,
        applyReferralCredits: false,
      });

      if (!sellerPreview.validCoupon) {
        return fail(
          sellerPreview.couponError ||
            `Promo code "${parsed.couponCode.toUpperCase()}" does not meet ${targetGroup.business.name}'s minimum order requirement.`,
          400
        );
      }

      const afterCouponCart = round2(
        Math.max(0, totalCartGross - sellerPreview.couponDiscount)
      );
      const maxRedeemableCredit = round2(
        Math.min(
          promo.availableCreditBalance,
          Math.floor(afterCouponCart * MAX_CREDIT_REDEEM_RATIO)
        )
      );
      const referralCreditUsed = parsed.applyReferralCredits
        ? maxRedeemableCredit
        : 0;
      const totalDiscount = round2(
        sellerPreview.couponDiscount + referralCreditUsed
      );

      promo = {
        ...sellerPreview,
        availableCreditBalance: promo.availableCreditBalance,
        maxRedeemableCredit,
        referralCreditUsed,
        totalDiscount,
        finalPayable: round2(Math.max(0, totalCartGross - totalDiscount)),
      };
    }

    // Distribute coupon discount & referral credits cleanly across vendor groups
    let couponShares: number[];
    if (promo.validCoupon && promo.couponDiscount > 0) {
      if (promo.couponBusinessId) {
        couponShares = preparedGroups.map((g) =>
          g.bId === promo.couponBusinessId
            ? round2(Math.min(g.grossTotal, promo.couponDiscount))
            : 0
        );
      } else {
        couponShares = distributeProportionally(
          promo.couponDiscount,
          preparedGroups.map((g) => g.grossTotal)
        );
      }
    } else {
      couponShares = preparedGroups.map(() => 0);
    }

    const remainingAfterCouponWeights = preparedGroups.map((g, idx) =>
      round2(Math.max(0, g.grossTotal - couponShares[idx]))
    );
    const creditShares = distributeProportionally(
      promo.referralCreditUsed,
      remainingAfterCouponWeights
    );

    // 2. Atomically deduct product stock (with rollback helper)
    const deducted: Array<{ productId: string; qty: number }> = [];
    const rollbackStock = async () => {
      if (deducted.length === 0) return;
      await Promise.all(
        deducted.map((d) =>
          Product.updateOne(
            { _id: d.productId },
            { $inc: { stockQty: d.qty, totalSold: -d.qty } }
          )
        )
      );
    };

    for (const product of products) {
      const pid = product._id.toString();
      const qty = qtyByProduct.get(pid) ?? 1;

      const updated = await Product.findOneAndUpdate(
        { _id: product._id, isActive: true, stockQty: { $gte: qty } },
        { $inc: { stockQty: -qty, totalSold: qty } },
        { new: true }
      ).lean();

      if (!updated) {
        await rollbackStock();
        return fail(
          `Insufficient stock for "${product.title}". Only ${product.stockQty} left.`,
          409
        );
      }

      deducted.push({ productId: pid, qty });
    }

    // 3. Atomically commit coupon redemption & referral credit debit BEFORE creating orders
    if (
      (promo.validCoupon && promo.couponDiscount > 0) ||
      promo.referralCreditUsed > 0
    ) {
      const primaryGroup =
        (promo.couponBusinessId
          ? preparedGroups.find((g) => g.bId === promo.couponBusinessId)
          : preparedGroups[0]) ?? preparedGroups[0];

      const commitRes = await commitCouponAndCredits({
        preview: promo,
        userId: guard.actor.userId,
        targetType: "order",
        targetId: primaryGroup.orderId,
        orderNumber:
          preparedGroups.length > 1 ? orderGroupId : primaryGroup.orderNumber,
        businessId: promo.couponBusinessId
          ? primaryGroup.business._id
          : preparedGroups.length === 1
          ? primaryGroup.business._id
          : null,
      });

      if (!commitRes.ok) {
        await rollbackStock();
        return fail(commitRes.message, 409);
      }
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
      couponDiscount: number;
      referralCreditUsed: number;
      invoiceNumber: string;
    }> = [];

    const sideEffectTasks: Promise<unknown>[] = [];

    for (let idx = 0; idx < preparedGroups.length; idx++) {
      const group = preparedGroups[idx];
      const { business, orderItems, subtotal, taxTotal, shippingFee, grossTotal } =
        group;

      const groupCouponDiscount = couponShares[idx] || 0;
      const groupCreditUsed = creditShares[idx] || 0;
      const groupTotalDiscount = round2(groupCouponDiscount + groupCreditUsed);
      const grandTotal = round2(Math.max(0, grossTotal - groupTotalDiscount));
      const groupCouponCode =
        groupCouponDiscount > 0 ? promo.couponCode : "";

      const commissionRate = resolveEffectiveCommissionRate(
        business,
        sectorCommissionMap.get(business.sectorId.toString()) ?? 10
      );
      const commissionBase = round2(Math.max(0, subtotal - groupCouponDiscount));
      const platformCommissionAmount = round2(
        (commissionBase * commissionRate) / 100
      );
      const businessNetAmount = round2(
        Math.max(0, grandTotal - platformCommissionAmount)
      );

      const deliveryOtp = randomInt(1000, 10000).toString();
      const isFullyCoveredByPromos = grandTotal === 0;

      // Orders start unpaid unless 100% covered by promo/credits; online orders flip to paid on Razorpay capture
      const order = await Order.create({
        _id: group.orderId,
        orderGroupId,
        orderNumber: group.orderNumber,
        customerId: guard.actor.userId,
        businessId: business._id,
        sectorId: business.sectorId,
        items: orderItems,
        shippingAddress: parsed.shippingAddress,
        ...(shippingGeoPoint ? { shippingLocation: shippingGeoPoint } : {}),
        customerPhone: normalizedCustomerPhone,
        customerNotes: parsed.customerNotes,
        couponCode: groupCouponCode,
        pricing: {
          subtotal,
          taxTotal,
          shippingFee,
          couponDiscount: groupCouponDiscount,
          referralCreditUsed: groupCreditUsed,
          grandTotal,
          platformCommissionRate: commissionRate,
          platformCommissionAmount,
          businessNetAmount,
        },
        paymentMethod: parsed.paymentMethod,
        paymentStatus: isFullyCoveredByPromos ? "paid" : "unpaid",
        fulfillmentStatus: isFullyCoveredByPromos ? "confirmed" : "pending",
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

      const invoiceTotals = computeBillingTotals(invoiceLines, groupTotalDiscount);
      const dueDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);

      let invoiceNumber = await allocateUniqueInvoiceNumber(business._id);

      const promoNoteParts: string[] = [];
      if (groupCouponCode && groupCouponDiscount > 0) {
        promoNoteParts.push(
          `Promo ${groupCouponCode}: -₹${groupCouponDiscount.toLocaleString("en-IN")}`
        );
      }
      if (groupCreditUsed > 0) {
        promoNoteParts.push(
          `Referral Credits: -₹${groupCreditUsed.toLocaleString("en-IN")}`
        );
      }
      const combinedNotes = [parsed.customerNotes, promoNoteParts.join(" · ")]
        .filter(Boolean)
        .join(" | ");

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
        discountAmount: groupTotalDiscount,
        taxTotal: invoiceTotals.taxTotal,
        grandTotal,
        amountPaid: isFullyCoveredByPromos ? grandTotal : 0,
        balanceDue: isFullyCoveredByPromos ? 0 : grandTotal,
        dueDate,
        status: isFullyCoveredByPromos
          ? ("paid" as const)
          : ("unpaid" as const),
        paidAt: isFullyCoveredByPromos ? new Date() : null,
        payments: [],
        notes: combinedNotes,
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
        couponDiscount: groupCouponDiscount,
        referralCreditUsed: groupCreditUsed,
        invoiceNumber: invoice.invoiceNumber,
      });

      // Attribute sponsored product conversions if customer clicked a boosted listing within 24h
      for (const item of orderItems) {
        sideEffectTasks.push(
          attributeSponsoredConversion({
            customerUserId: guard.actor.userId,
            targetType: "product",
            targetId: item.productId,
            revenueAmount: item.lineTotal,
          })
        );
      }

      const paymentModeNote = isFullyCoveredByPromos
        ? "PAID VIA PROMO/CREDITS"
        : parsed.paymentMethod === "online"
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
              <p style="margin: 0 0 6px;"><strong>Total Payable:</strong> ₹${order.pricing.grandTotal.toLocaleString("en-IN")} (${paymentModeNote})</p>
              ${
                groupTotalDiscount > 0
                  ? `<p style="margin: 0 0 6px;"><strong>Promo / Credits Applied:</strong> -₹${groupTotalDiscount.toLocaleString("en-IN")}${groupCouponCode ? ` (${groupCouponCode})` : ""}</p>`
                  : ""
              }
              <p style="margin: 0 0 6px;"><strong>Invoice:</strong> ${invoice.invoiceNumber}</p>
              <p style="margin: 0;"><strong>Ship To:</strong> ${shippingStr}</p>
            </div>
            <p>Open your Business Panel → Products &amp; Orders to confirm, pack, and dispatch this order.</p>
          `,
        }).catch(() => {})
      );
    }

    if (promo.finalPayable === 0 && totalCartGross > 0) {
      sideEffectTasks.push(
        rewardReferrerOnFirstPaidCheckout({
          customerUserId: guard.actor.userId,
          referenceType: "order",
          referenceId: orderGroupId,
        })
      );
    }

    await Promise.allSettled(sideEffectTasks);

    return ok(
      {
        message:
          parsed.paymentMethod === "online" && promo.finalPayable > 0
            ? "Order created. Complete Razorpay checkout to confirm payment."
            : createdOrders.length > 1
            ? `Checkout complete! Split into ${createdOrders.length} vendor orders with PDF invoices emailed.`
            : `Order ${createdOrders[0].orderNumber} placed and Invoice ${createdOrders[0].invoiceNumber} emailed!`,
        orderGroupId,
        totalPayable: promo.finalPayable,
        couponCode: promo.validCoupon ? promo.couponCode : "",
        couponDiscount: promo.couponDiscount,
        referralCreditUsed: promo.referralCreditUsed,
        orders: createdOrders,
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
