import { randomBytes } from "crypto";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireCustomer } from "@/lib/customer-guard";
import { round2 } from "@/lib/billing-math";
import { notifyUsers } from "@/lib/notifications";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Booking } from "@/models/Booking";
import { Business } from "@/models/Business";
import { Dispute } from "@/models/Dispute";
import { Order } from "@/models/Order";

const createDisputeSchema = z.object({
  targetType: z.enum(["order", "booking"]),
  targetId: z.string().trim().min(1),
  category: z.enum([
    "damaged_item",
    "missing_item",
    "poor_service",
    "no_show",
    "overcharged",
    "other",
  ]),
  reason: z.string().trim().min(10, "Please describe the issue (min 10 chars)").max(1500),
  requestedRefundAmount: z.coerce.number().min(0),
  evidenceUrls: z.array(z.string().url()).max(4).optional().default([]),
});

export async function GET() {
  try {
    const guard = await requireCustomer();
    if (!guard.ok) return guard.response;

    const [disputes, recentOrders, recentBookings] = await Promise.all([
      Dispute.find({ customerId: guard.actor.userId })
        .populate("businessId", "name")
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      Order.find({ customerId: guard.actor.userId })
        .select("_id orderNumber pricing.grandTotal paymentStatus createdAt")
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      Booking.find({ customerId: guard.actor.userId })
        .select("_id bookingNumber pricing.totalAmount paymentStatus createdAt")
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
    ]);

    return NextResponse.json(
      {
        success: true,
        data: {
          disputes: disputes.map((d) => {
            const biz = d.businessId as unknown as { name?: string } | null;
            return {
              id: d._id.toString(),
              disputeNumber: d.disputeNumber,
              targetType: d.targetType,
              referenceNumber: d.referenceNumber,
              businessName: biz?.name || "Seller",
              category: d.category,
              reason: d.reason,
              originalPaidAmount: d.originalPaidAmount,
              requestedRefundAmount: d.requestedRefundAmount,
              approvedRefundAmount: d.approvedRefundAmount,
              referralCreditRestored: d.referralCreditRestored,
              gatewayRefundId: d.gatewayRefundId,
              refundChannel: d.refundChannel,
              creditNoteId: d.creditNoteId?.toString() || null,
              creditNoteNumber: d.creditNoteNumber,
              status: d.status,
              businessResponse: d.businessResponse,
              adminResolutionNote: d.adminResolutionNote,
              createdAt: d.createdAt,
              resolvedAt: d.resolvedAt,
            };
          }),
          eligibleTargets: [
            ...recentOrders.map((o) => ({
              targetType: "order" as const,
              targetId: o._id.toString(),
              label: `Order ${o.orderNumber} · ₹${round2(o.pricing?.grandTotal || 0).toLocaleString("en-IN")}`,
              maxAmount: round2(o.pricing?.grandTotal || 0),
            })),
            ...recentBookings.map((b) => ({
              targetType: "booking" as const,
              targetId: b._id.toString(),
              label: `Booking ${b.bookingNumber} · ₹${round2(b.pricing?.totalAmount || 0).toLocaleString("en-IN")}`,
              maxAmount: round2(b.pricing?.totalAmount || 0),
            })),
          ],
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

    const parsed = createDisputeSchema.parse(await request.json());
    if (!mongoose.Types.ObjectId.isValid(parsed.targetId)) {
      return fail("Invalid order or booking selected.", 400);
    }

    const existingOpen = await Dispute.exists({
      customerId: guard.actor.userId,
      targetType: parsed.targetType,
      targetId: parsed.targetId,
      status: { $in: ["open", "business_responded", "under_review"] },
    });
    if (existingOpen) {
      return fail(
        "An active dispute is already open for this order or booking.",
        409
      );
    }

    let businessId: mongoose.Types.ObjectId;
    let referenceNumber: string;
    let paidAmount: number;
    let invoiceId: mongoose.Types.ObjectId | null = null;

    if (parsed.targetType === "order") {
      const order = await Order.findOne({
        _id: parsed.targetId,
        customerId: guard.actor.userId,
      }).lean();
      if (!order) return fail("Order not found.", 404);
      businessId = order.businessId;
      referenceNumber = order.orderNumber;
      paidAmount = round2(Number(order.pricing?.grandTotal || 0));
      invoiceId = order.invoiceId ?? null;
    } else {
      const booking = await Booking.findOne({
        _id: parsed.targetId,
        customerId: guard.actor.userId,
      }).lean();
      if (!booking) return fail("Booking not found.", 404);
      businessId = booking.businessId;
      referenceNumber = booking.bookingNumber;
      paidAmount = round2(Number(booking.pricing?.totalAmount || 0));
    }

    const requestedAmount = round2(
      Math.min(parsed.requestedRefundAmount, paidAmount)
    );
    const dateTag = new Date().toISOString().slice(2, 10).replace(/-/g, "");
    const disputeNumber = `DSP-${dateTag}-${randomBytes(2).toString("hex").toUpperCase()}`;

    const dispute = await Dispute.create({
      disputeNumber,
      targetType: parsed.targetType,
      targetId: parsed.targetId,
      referenceNumber,
      customerId: guard.actor.userId,
      businessId,
      invoiceId,
      category: parsed.category,
      reason: parsed.reason,
      evidenceUrls: parsed.evidenceUrls,
      originalPaidAmount: paidAmount,
      requestedRefundAmount: requestedAmount,
      status: "open",
    });

    const biz = await Business.findById(businessId).select("ownerId name").lean();
    if (biz?.ownerId) {
      await notifyUsers([
        {
          recipientUserId: biz.ownerId,
          portal: "business",
          businessId,
          category: "moderation",
          title: `New dispute ${disputeNumber} · ${referenceNumber}`,
          message: `${guard.actor.name} requested a ₹${requestedAmount.toLocaleString("en-IN")} refund (${parsed.category.replace(/_/g, " ")}). Please respond promptly.`,
          href: `/business/${businessId.toString()}/disputes`,
        },
      ]).catch(() => {});
    }

    return ok(
      {
        message: `Dispute ${disputeNumber} submitted. The business and our resolution team have been notified.`,
        disputeId: dispute._id.toString(),
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
