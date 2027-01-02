import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireOwnedBusiness } from "@/lib/business-guard";
import { notifyUser } from "@/lib/notifications";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Booking } from "@/models/Booking";
import { WarrantyClaim } from "@/models/WarrantyClaim";
import "@/models/User";

const updateClaimSchema = z.object({
  claimId: z.string().trim().min(1),
  action: z.enum([
    "approve_replacement",
    "dispatch_replacement",
    "mark_resolved",
    "reject",
  ]),
  businessResponseNote: z.string().trim().max(1000).optional().default(""),
  replacementTrackingRef: z.string().trim().max(120).optional().default(""),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const { businessId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(request.url);
    const statusFilter = searchParams.get("status") || "all";

    const query: Record<string, unknown> = { businessId: guard.business._id };
    if (statusFilter === "open") {
      query.status = {
        $in: [
          "open",
          "revisit_scheduled",
          "replacement_approved",
          "replacement_dispatched",
        ],
      };
    } else if (statusFilter !== "all") {
      query.status = statusFilter;
    }

    const claims = await WarrantyClaim.find(query)
      .populate("customerId", "name email phone")
      .sort({ createdAt: -1 })
      .limit(80)
      .lean();

    const revisitIds = claims
      .map((c) => c.revisitBookingId)
      .filter((id): id is mongoose.Types.ObjectId => Boolean(id));

    const revisitBookings =
      revisitIds.length > 0
        ? await Booking.find({ _id: { $in: revisitIds } })
            .select("_id status scheduledDate scheduledSlot offerStatus")
            .lean()
        : [];

    const revisitMap = new Map(
      revisitBookings.map((b) => [b._id.toString(), b])
    );

    const nowMs = Date.now();

    return NextResponse.json(
      {
        success: true,
        data: {
          claims: claims.map((c) => {
            const cust = c.customerId as unknown as {
              name?: string;
              email?: string;
              phone?: string;
            } | null;
            const revisit = c.revisitBookingId
              ? revisitMap.get(c.revisitBookingId.toString()) ?? null
              : null;
            const isClosed =
              c.status === "resolved" || c.status === "rejected";
            const isSlaBreached =
              !isClosed &&
              !c.slaMetAt &&
              new Date(c.slaResponseDueAt).getTime() < nowMs;

            return {
              id: c._id.toString(),
              claimNumber: c.claimNumber,
              sourceType: c.sourceType,
              sourceReference: c.sourceReference,
              itemTitle: c.itemTitle,
              customerName: cust?.name || "Customer",
              customerPhone: cust?.phone || "",
              warrantyPeriodLabel: c.warrantyPeriodLabel,
              remainingDaysAtClaim: c.remainingDaysAtClaim,
              issueCategory: c.issueCategory,
              issueDescription: c.issueDescription,
              revisitBookingId: c.revisitBookingId?.toString() ?? null,
              revisitBookingNumber: c.revisitBookingNumber,
              revisitStatus: revisit?.status || null,
              revisitSchedule: revisit
                ? `${revisit.scheduledDate} · ${revisit.scheduledSlot}`
                : "",
              resolutionType: c.resolutionType,
              status: c.status,
              slaResponseDueAt: c.slaResponseDueAt,
              isSlaBreached,
              businessResponseNote: c.businessResponseNote,
              replacementTrackingRef: c.replacementTrackingRef,
              createdAt: c.createdAt,
              resolvedAt: c.resolvedAt,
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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const { businessId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    const parsed = updateClaimSchema.parse(await request.json());
    if (!mongoose.Types.ObjectId.isValid(parsed.claimId)) {
      return fail("Invalid warranty claim ID.", 400);
    }

    const claim = await WarrantyClaim.findOne({
      _id: parsed.claimId,
      businessId: guard.business._id,
    });
    if (!claim) return fail("Warranty claim not found.", 404);

    if (claim.status === "resolved" || claim.status === "rejected") {
      return fail("This warranty claim is already closed.", 409);
    }

    if (
      parsed.action === "reject" &&
      parsed.businessResponseNote.trim().length < 6
    ) {
      return fail("Provide a clear reason when rejecting a warranty claim.", 400);
    }

    const now = new Date();
    if (!claim.slaMetAt) claim.slaMetAt = now;

    if (parsed.businessResponseNote) {
      claim.businessResponseNote = parsed.businessResponseNote;
    }
    if (parsed.replacementTrackingRef) {
      claim.replacementTrackingRef = parsed.replacementTrackingRef;
    }

    if (parsed.action === "approve_replacement") {
      claim.status = "replacement_approved";
      claim.resolutionType = "product_replacement";
    } else if (parsed.action === "dispatch_replacement") {
      claim.status = "replacement_dispatched";
      claim.resolutionType = "product_replacement";
    } else if (parsed.action === "mark_resolved") {
      claim.status = "resolved";
      claim.resolvedAt = now;
    } else if (parsed.action === "reject") {
      claim.status = "rejected";
      claim.resolvedAt = now;
    }

    await claim.save();

    await notifyUser({
      recipientUserId: claim.customerId,
      portal: "customer",
      category: claim.sourceType === "booking" ? "booking" : "order",
      title: `Warranty Claim ${claim.claimNumber} · ${claim.status.replace(/_/g, " ")}`,
      message:
        claim.businessResponseNote ||
        `${guard.business.name} updated your warranty ticket for ${claim.itemTitle}.`,
      href:
        claim.sourceType === "booking"
          ? "/customer/bookings"
          : "/customer/orders",
    }).catch(() => {});

    return ok({
      message: `Warranty claim ${claim.claimNumber} updated to ${claim.status.replace(/_/g, " ")}.`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
