import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireOwnedBusiness } from "@/lib/business-guard";
import { notifyUsers } from "@/lib/notifications";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Dispute } from "@/models/Dispute";

const respondSchema = z.object({
  disputeId: z.string().trim().min(1),
  businessResponse: z
    .string()
    .trim()
    .min(8, "Enter a clear response (min 8 chars)")
    .max(1500),
  escalateToAdmin: z.boolean().optional().default(true),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const { businessId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    const disputes = await Dispute.find({ businessId: guard.business._id })
      .populate("customerId", "name email phone")
      .sort({ createdAt: -1 })
      .limit(80)
      .lean();

    return NextResponse.json(
      {
        success: true,
        data: {
          disputes: disputes.map((d) => {
            const cust = d.customerId as unknown as {
              name?: string;
              email?: string;
              phone?: string;
            } | null;
            return {
              id: d._id.toString(),
              disputeNumber: d.disputeNumber,
              targetType: d.targetType,
              referenceNumber: d.referenceNumber,
              customerName: cust?.name || "Customer",
              customerPhone: cust?.phone || "",
              category: d.category,
              reason: d.reason,
              originalPaidAmount: d.originalPaidAmount,
              requestedRefundAmount: d.requestedRefundAmount,
              approvedRefundAmount: d.approvedRefundAmount,
              creditNoteId: d.creditNoteId?.toString() || null,
              creditNoteNumber: d.creditNoteNumber,
              status: d.status,
              businessResponse: d.businessResponse,
              adminResolutionNote: d.adminResolutionNote,
              createdAt: d.createdAt,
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

export async function POST(
  request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const { businessId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    const parsed = respondSchema.parse(await request.json());
    if (!mongoose.Types.ObjectId.isValid(parsed.disputeId)) {
      return fail("Invalid dispute ID.", 400);
    }

    const dispute = await Dispute.findOne({
      _id: parsed.disputeId,
      businessId: guard.business._id,
    });
    if (!dispute) return fail("Dispute not found.", 404);

    if (
      dispute.status === "resolved_refunded" ||
      dispute.status === "resolved_partial" ||
      dispute.status === "rejected"
    ) {
      return fail("This dispute is already closed.", 409);
    }

    dispute.businessResponse = parsed.businessResponse;
    dispute.businessRespondedAt = new Date();
    dispute.status = parsed.escalateToAdmin
      ? "under_review"
      : "business_responded";
    await dispute.save();

    await notifyUsers([
      {
        recipientUserId: dispute.customerId,
        portal: "customer",
        category: "system",
        title: `Business responded · ${dispute.disputeNumber}`,
        message: `${guard.business.name} submitted a response on ${dispute.referenceNumber}. Platform Admin will finalize the resolution.`,
        href: "/customer/disputes",
      },
    ]).catch(() => {});

    return ok({
      message: `Response saved for ${dispute.disputeNumber} and forwarded for Admin review.`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
