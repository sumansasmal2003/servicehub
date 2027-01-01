import { randomInt } from "crypto";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireOwnedBusiness } from "@/lib/business-guard";
import {
  calculateDeliveryPayout,
  geocodeAddress,
  haversineDistanceKm,
  rankDeliveryPartnersForOrder,
} from "@/lib/location";
import { round2 } from "@/lib/billing-math";
import { sendEmail } from "@/lib/mailer";
import { notifyUsers, type NotifyPayload } from "@/lib/notifications";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Business } from "@/models/Business";
import { DeliveryPartnerProfile } from "@/models/DeliveryPartnerProfile";
import { Order } from "@/models/Order";
import { User } from "@/models/User";

const dispatchOrderSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("auto"),
  }),
  z.object({
    mode: z.literal("manual"),
    partnerProfileId: z.string().trim().min(1, "Select a delivery partner"),
  }),
]);

async function ensureOrderAndStoreCoordinates(
  businessDoc: {
    _id: mongoose.Types.ObjectId;
    address: {
      line1: string;
      city: string;
      state: string;
      pincode: string;
    };
    storeLocation?: { type: "Point"; coordinates: [number, number] };
  },
  orderDoc: {
    _id: mongoose.Types.ObjectId;
    shippingAddress: {
      line1: string;
      city: string;
      state: string;
      pincode: string;
    };
    shippingLocation?: { type: "Point"; coordinates: [number, number] };
  }
) {
  let pickupLocation =
    businessDoc.storeLocation?.coordinates?.length === 2
      ? businessDoc.storeLocation
      : null;
  let dropoffLocation =
    orderDoc.shippingLocation?.coordinates?.length === 2
      ? orderDoc.shippingLocation
      : null;

  const persistTasks: Promise<unknown>[] = [];

  if (!pickupLocation && businessDoc.address) {
    const geo = await geocodeAddress(businessDoc.address);
    if (geo) {
      pickupLocation = geo.geoPoint;
      persistTasks.push(
        Business.updateOne(
          { _id: businessDoc._id },
          { $set: { storeLocation: geo.geoPoint } }
        )
      );
    }
  }

  if (!dropoffLocation && orderDoc.shippingAddress) {
    const geo = await geocodeAddress(orderDoc.shippingAddress);
    if (geo) {
      dropoffLocation = geo.geoPoint;
      persistTasks.push(
        Order.updateOne(
          { _id: orderDoc._id },
          { $set: { shippingLocation: geo.geoPoint } }
        )
      );
    }
  }

  if (persistTasks.length > 0) {
    await Promise.allSettled(persistTasks);
  }

  return { pickupLocation, dropoffLocation };
}

async function getCodStatusMap(profileIds: string[]) {
  if (profileIds.length === 0) {
    return new Map<string, { codCashInHand: number; codCashLimit: number }>();
  }

  const docs = await DeliveryPartnerProfile.find({
    _id: { $in: profileIds },
  })
    .select("codCashInHand codCashLimit")
    .lean();

  return new Map(
    docs.map((d) => [
      d._id.toString(),
      {
        codCashInHand: round2(Number(d.codCashInHand ?? 0)),
        codCashLimit: round2(Number(d.codCashLimit ?? 5000)),
      },
    ])
  );
}

function isRiderCodBlocked(
  isCodOrder: boolean,
  codCashInHand: number,
  codCashLimit: number
): boolean {
  return isCodOrder && codCashLimit > 0 && codCashInHand >= codCashLimit;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ businessId: string; orderId: string }> }
) {
  try {
    const { businessId, orderId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return fail("Invalid order ID.", 400);
    }

    const { searchParams } = new URL(request.url);
    const includeOffline = searchParams.get("includeOffline") === "1";

    const order = await Order.findOne({
      _id: orderId,
      businessId: guard.business._id,
    })
      .populate("deliveryPartnerUserId", "name phone email")
      .lean();

    if (!order) return fail("Order not found.", 404);

    const { pickupLocation, dropoffLocation } =
      await ensureOrderAndStoreCoordinates(guard.business, order);

    const ranked = await rankDeliveryPartnersForOrder({
      businessId: guard.business._id,
      pickupLocation,
      dropoffLocation,
      customerPincode: order.shippingAddress.pincode,
      includeOffline,
    });

    const isCodOrder = String(order.paymentMethod || "").toLowerCase() === "cod";
    const codMap = await getCodStatusMap(ranked.map((c) => c.profileId));

    const candidates = ranked.map((c) => {
      const cod = codMap.get(c.profileId) ?? {
        codCashInHand: 0,
        codCashLimit: 5000,
      };
      const codBlocked = isRiderCodBlocked(
        isCodOrder,
        cod.codCashInHand,
        cod.codCashLimit
      );
      return {
        ...c,
        codCashInHand: cod.codCashInHand,
        codCashLimit: cod.codCashLimit,
        codBlocked,
      };
    });

    const routeKm =
      pickupLocation && dropoffLocation
        ? round2(
            haversineDistanceKm(
              pickupLocation.coordinates[1],
              pickupLocation.coordinates[0],
              dropoffLocation.coordinates[1],
              dropoffLocation.coordinates[0]
            ) * 1.25
          )
        : 3;

    const currentPartner = order.deliveryPartnerUserId as unknown as {
      _id?: { toString(): string };
      name?: string;
      phone?: string;
      email?: string;
    } | null;

    return NextResponse.json(
      {
        success: true,
        data: {
          order: {
            id: order._id.toString(),
            orderNumber: order.orderNumber,
            fulfillmentStatus: order.fulfillmentStatus,
            deliveryStatus: order.deliveryStatus ?? "unassigned",
            shippingAddress: order.shippingAddress,
            grandTotal: order.pricing.grandTotal,
            paymentMethod: order.paymentMethod,
            hasPickupCoords: Boolean(pickupLocation),
            hasDropoffCoords: Boolean(dropoffLocation),
            estimatedRouteKm: routeKm,
            currentPartner: currentPartner
              ? {
                  profileId: order.deliveryPartnerProfileId?.toString() ?? "",
                  userId: currentPartner._id?.toString() ?? "",
                  name: currentPartner.name ?? "Delivery Partner",
                  phone: currentPartner.phone ?? "",
                  deliveryPayoutAmount: order.deliveryPayoutAmount ?? 0,
                  deliveryDistanceKm: order.deliveryDistanceKm ?? 0,
                }
              : null,
          },
          recommended:
            candidates.find(
              (c) =>
                c.availabilityStatus !== "offline" &&
                c.activeOrderCount < c.maxConcurrentOrders &&
                !c.codBlocked
            ) ?? null,
          candidates,
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ businessId: string; orderId: string }> }
) {
  try {
    const { businessId, orderId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return fail("Invalid order ID.", 400);
    }

    const body = await request.json();
    const parsed = dispatchOrderSchema.parse(body);

    const order = await Order.findOne({
      _id: orderId,
      businessId: guard.business._id,
    }).select("+deliveryOtp");

    if (!order) return fail("Order not found.", 404);

    if (
      order.fulfillmentStatus === "delivered" ||
      order.fulfillmentStatus === "cancelled"
    ) {
      return fail(
        `Cannot dispatch an order that is already ${order.fulfillmentStatus}.`,
        400
      );
    }

    if (
      order.deliveryStatus === "picked_up" ||
      order.deliveryStatus === "out_for_delivery" ||
      order.deliveryStatus === "delivered"
    ) {
      return fail(
        "Order has already been picked up by the current delivery partner and cannot be reassigned.",
        400
      );
    }

    const isCodOrder = String(order.paymentMethod || "").toLowerCase() === "cod";

    const { pickupLocation, dropoffLocation } =
      await ensureOrderAndStoreCoordinates(guard.business, order);

    const routeKm =
      pickupLocation && dropoffLocation
        ? round2(
            haversineDistanceKm(
              pickupLocation.coordinates[1],
              pickupLocation.coordinates[0],
              dropoffLocation.coordinates[1],
              dropoffLocation.coordinates[0]
            ) * 1.25
          )
        : 3;

    let selectedProfileId = "";
    let assignmentSummary = "";

    if (parsed.mode === "auto") {
      const ranked = await rankDeliveryPartnersForOrder({
        businessId: guard.business._id,
        pickupLocation,
        dropoffLocation,
        customerPincode: order.shippingAddress.pincode,
        includeOffline: false,
      });

      const onlineWithCapacity = ranked.filter(
        (c) =>
          c.availabilityStatus !== "offline" &&
          c.activeOrderCount < c.maxConcurrentOrders
      );

      if (onlineWithCapacity.length === 0) {
        return fail(
          "No online delivery partners with available capacity found. Ask a partner to go Online or toggle offline riders to assign manually.",
          409
        );
      }

      const codMap = await getCodStatusMap(
        onlineWithCapacity.map((c) => c.profileId)
      );

      const best = onlineWithCapacity.find((c) => {
        const cod = codMap.get(c.profileId) ?? {
          codCashInHand: 0,
          codCashLimit: 5000,
        };
        return !isRiderCodBlocked(
          isCodOrder,
          cod.codCashInHand,
          cod.codCashLimit
        );
      });

      if (!best) {
        return fail(
          "All available online riders have reached their COD cash holding limit. Clear their COD cash in COD Reconciliation before auto-dispatching COD orders.",
          409
        );
      }

      selectedProfileId = best.profileId;
      assignmentSummary = `Auto-matched (${best.matchReasons.slice(0, 2).join(" · ") || `Score ${best.score}`})`;
    } else {
      if (!mongoose.Types.ObjectId.isValid(parsed.partnerProfileId)) {
        return fail("Invalid delivery partner ID.", 400);
      }
      selectedProfileId = parsed.partnerProfileId;
      assignmentSummary = "Manually assigned by business";
    }

    const targetProfile = await DeliveryPartnerProfile.findOne({
      _id: selectedProfileId,
      businessId: guard.business._id,
      approvalStatus: "approved",
      isActive: true,
    });

    if (!targetProfile) {
      return fail(
        "Selected delivery partner is not approved or inactive.",
        404
      );
    }

    const partnerUser = await User.findOne({
      _id: targetProfile.userId,
      status: "active",
    })
      .select("name email phone")
      .lean();

    if (!partnerUser) {
      return fail("Selected delivery partner user account is not active.", 400);
    }

    // Enforce COD holding limit for both manual and auto dispatch
    const currentCodCash = round2(Number(targetProfile.codCashInHand ?? 0));
    const codLimit = round2(Number(targetProfile.codCashLimit ?? 5000));
    if (isRiderCodBlocked(isCodOrder, currentCodCash, codLimit)) {
      return fail(
        `${partnerUser.name} currently holds ₹${currentCodCash.toLocaleString("en-IN")} unremitted COD cash (limit ₹${codLimit.toLocaleString("en-IN")}). Clear their cash in COD Reconciliation before assigning more COD orders.`,
        409
      );
    }

    const previousProfileId = order.deliveryPartnerProfileId?.toString() ?? null;
    const isReassigningDifferentPartner =
      previousProfileId !== null &&
      previousProfileId !== targetProfile._id.toString();

    if (
      previousProfileId !== targetProfile._id.toString() &&
      targetProfile.activeOrderCount >= targetProfile.maxConcurrentOrders
    ) {
      return fail(
        `${partnerUser.name} is already at maximum capacity (${targetProfile.maxConcurrentOrders} active orders).`,
        409
      );
    }

    const payoutAmount = calculateDeliveryPayout({
      payoutType: targetProfile.payoutType,
      basePayoutAmount: targetProfile.basePayoutAmount,
      perKmRate: targetProfile.perKmRate,
      distanceKm: routeKm,
    });

    if (!order.deliveryOtp || !/^\d{4}$/.test(order.deliveryOtp)) {
      order.deliveryOtp = randomInt(1000, 10000).toString();
    }

    order.deliveryPartnerProfileId = targetProfile._id;
    order.deliveryPartnerUserId = targetProfile.userId;
    order.deliveryStatus = "assigned";
    order.deliveryDistanceKm = routeKm;
    order.deliveryPayoutAmount = payoutAmount;
    order.courierName = `${guard.business.name} Fleet`;
    if (order.fulfillmentStatus === "pending") {
      order.fulfillmentStatus = "confirmed";
    }
    await order.save();

    // Update workload counters
    if (previousProfileId !== targetProfile._id.toString()) {
      const nextCount = targetProfile.activeOrderCount + 1;
      targetProfile.activeOrderCount = nextCount;
      if (
        nextCount >= targetProfile.maxConcurrentOrders &&
        targetProfile.availabilityStatus === "online"
      ) {
        targetProfile.availabilityStatus = "busy";
      }
      await targetProfile.save();
    }

    if (isReassigningDifferentPartner && previousProfileId) {
      const prevProfile = await DeliveryPartnerProfile.findById(
        previousProfileId
      );
      if (prevProfile) {
        prevProfile.activeOrderCount = Math.max(
          0,
          prevProfile.activeOrderCount - 1
        );
        if (
          prevProfile.availabilityStatus === "busy" &&
          prevProfile.activeOrderCount < prevProfile.maxConcurrentOrders
        ) {
          prevProfile.availabilityStatus = "online";
        }
        await prevProfile.save();
      }
    }

    const customer = await User.findById(order.customerId)
      .select("name email")
      .lean();

    const dropoffAddressStr = [
      order.shippingAddress.line1,
      order.shippingAddress.city,
      order.shippingAddress.pincode,
    ]
      .filter(Boolean)
      .join(", ");

    const alerts: NotifyPayload[] = [
      {
        recipientUserId: targetProfile.userId,
        portal: "delivery",
        businessId: guard.business._id,
        category: "delivery",
        title: `New delivery assigned · ${order.orderNumber}`,
        message: `Pickup from ${guard.business.name} → ${dropoffAddressStr} (~${routeKm} km · Payout ₹${payoutAmount}).`,
        href: "/delivery/orders",
      },
      {
        recipientUserId: order.customerId,
        portal: "customer",
        category: "delivery",
        title: `Delivery partner assigned · ${order.orderNumber}`,
        message: `${partnerUser.name} (${partnerUser.phone}) has been assigned to deliver your order.`,
        href: "/customer/orders",
      },
    ];

    const sideEffects: Promise<unknown>[] = [
      notifyUsers(alerts),
      sendEmail({
        to: partnerUser.email,
        subject: `Delivery Assigned: ${order.orderNumber} (₹${payoutAmount} Payout)`,
        heading: `New Delivery Assignment from ${guard.business.name}`,
        bodyHtml: `
          <p>Hi ${partnerUser.name},</p>
          <p>You have been assigned order <strong>${order.orderNumber}</strong>.</p>
          <div style="margin: 16px 0; padding: 14px; background: #f4f4f5; border-radius: 8px;">
            <p style="margin: 0 0 6px;"><strong>Drop-off:</strong> ${dropoffAddressStr}</p>
            <p style="margin: 0 0 6px;"><strong>Estimated Distance:</strong> ~${routeKm} km</p>
            <p style="margin: 0 0 6px;"><strong>Payment Mode:</strong> ${order.paymentMethod.toUpperCase()} (₹${order.pricing.grandTotal.toLocaleString("en-IN")})</p>
            <p style="margin: 0;"><strong>Your Delivery Payout:</strong> ₹${payoutAmount.toLocaleString("en-IN")}</p>
          </div>
          <p>Open your Delivery Partner Portal to accept and start navigation.</p>
        `,
      }).catch(() => {}),
    ];

    if (customer?.email) {
      sideEffects.push(
        sendEmail({
          to: customer.email,
          subject: `Delivery Partner Assigned: ${order.orderNumber}`,
          heading: `Your Order ${order.orderNumber} Has a Delivery Partner`,
          bodyHtml: `
            <p>Hi ${customer.name},</p>
            <p><strong>${partnerUser.name}</strong> (${partnerUser.phone}) has been assigned by <strong>${guard.business.name}</strong> to deliver your order.</p>
            <p>Keep your 4-digit Delivery OTP handy on your Orders page—share it only when your package arrives.</p>
          `,
        }).catch(() => {})
      );
    }

    await Promise.allSettled(sideEffects);

    return ok({
      message: `${partnerUser.name} assigned to ${order.orderNumber}. ${assignmentSummary}.`,
      assignment: {
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        partnerProfileId: targetProfile._id.toString(),
        partnerName: partnerUser.name,
        partnerPhone: partnerUser.phone || "",
        deliveryDistanceKm: routeKm,
        deliveryPayoutAmount: payoutAmount,
        deliveryStatus: order.deliveryStatus,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ businessId: string; orderId: string }> }
) {
  try {
    const { businessId, orderId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return fail("Invalid order ID.", 400);
    }

    const order = await Order.findOne({
      _id: orderId,
      businessId: guard.business._id,
    });
    if (!order) return fail("Order not found.", 404);

    if (!order.deliveryPartnerProfileId) {
      return fail("Order has no assigned delivery partner.", 400);
    }

    if (
      order.deliveryStatus === "picked_up" ||
      order.deliveryStatus === "out_for_delivery" ||
      order.deliveryStatus === "delivered"
    ) {
      return fail(
        "Cannot unassign a partner after the order has been picked up.",
        400
      );
    }

    const prevProfile = await DeliveryPartnerProfile.findById(
      order.deliveryPartnerProfileId
    );
    if (prevProfile) {
      prevProfile.activeOrderCount = Math.max(
        0,
        prevProfile.activeOrderCount - 1
      );
      if (
        prevProfile.availabilityStatus === "busy" &&
        prevProfile.activeOrderCount < prevProfile.maxConcurrentOrders
      ) {
        prevProfile.availabilityStatus = "online";
      }
      await prevProfile.save();
    }

    order.deliveryPartnerProfileId = null;
    order.deliveryPartnerUserId = null;
    order.deliveryStatus = "unassigned";
    order.deliveryDistanceKm = 0;
    order.deliveryPayoutAmount = 0;
    await order.save();

    return ok({
      message: `Delivery partner unassigned from ${order.orderNumber}.`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
