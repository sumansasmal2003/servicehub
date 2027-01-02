import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-guard";
import { recordAuditLog } from "@/lib/audit";
import { round2 } from "@/lib/billing-math";
import { processDisputeResolution } from "@/lib/refund-service";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { CreditNote } from "@/models/CreditNote";
import { Dispute } from "@/models/Dispute";
import "@/models/Business";
import "@/models/User";

const resolveSchema = z.object({
  disputeId: z.string().trim().min(1),
  decision: z.enum(["approve_full", "approve_partial", "reject"]),
  approvedRefundAmount: z.coerce.number().min(0).optional(),
  restoreCredits: z.boolean().optional().default(true),
  issueGstCreditNote: z.boolean().optional().default(true),
  adminResolutionNote: z
    .string()
    .trim()
    .min(5, "Resolution note is required")
    .max(1500),
});

export async function GET(request: Request) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(request.url);
    const statusFilter = searchParams.get("status") || "all";

    const query: Record<string, unknown> = {};
    if (statusFilter === "pending") {
      query.status = { $in: ["open", "business_responded", "under_review"] };
    } else if (statusFilter !== "all") {
      query.status = statusFilter;
    }

    const [disputes, allDisputes, creditNotesCount] = await Promise.all([
      Dispute.find(query)
        .populate("customerId", "name email phone")
        .populate("businessId", "name")
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      Dispute.find({})
        .select("status approvedRefundAmount referralCreditRestored")
        .lean(),
      CreditNote.countDocuments({}),
    ]);

    const openCount = allDisputes.filter((d) =>
      ["open", "business_responded", "under_review"].includes(d.status)
    ).length;
    const totalRefunded = round2(
      allDisputes.reduce((s, d) => s + Number(d.approvedRefundAmount || 0), 0)
    );
    const totalCreditsRestored = round2(
      allDisputes.reduce((s, d) => s + Number(d.referralCreditRestored || 0), 0)
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          summary: {
            totalDisputes: allDisputes.length,
            openCount,
            totalRefunded,
            totalCreditsRestored,
            creditNotesCount,
          },
          disputes: disputes.map((d) => {
            const cust = d.customerId as unknown as {
              name?: string;
              email?: string;
            } | null;
            const biz = d.businessId as unknown as { name?: string } | null;

            return {
              id: d._id.toString(),
              disputeNumber: d.disputeNumber,
              targetType: d.targetType,
              referenceNumber: d.referenceNumber,
              customerName: cust?.name || "Customer",
              customerEmail: cust?.email || "",
              businessName: biz?.name || "Business",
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
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;

    const parsed = resolveSchema.parse(await request.json());

    const result = await processDisputeResolution({
      disputeId: parsed.disputeId,
      adminUserId: guard.actor.userId,
      decision: parsed.decision,
      approvedRefundAmount: parsed.approvedRefundAmount,
      restoreCredits: parsed.restoreCredits,
      issueGstCreditNote: parsed.issueGstCreditNote,
      adminResolutionNote: parsed.adminResolutionNote,
    });

    if (!result.ok) {
      return fail(result.message, result.status);
    }

    await recordAuditLog({
      actor: guard.actor,
      action: "ADMIN_DISPUTE_RESOLVED",
      targetCollection: "disputes",
      targetId: result.dispute._id.toString(),
      summary: result.message,
      changes: {
        decision: parsed.decision,
        approvedRefundAmount: result.dispute.approvedRefundAmount,
        referralCreditRestored: result.dispute.referralCreditRestored,
        creditNoteNumber: result.dispute.creditNoteNumber,
        gatewayRefundId: result.dispute.gatewayRefundId,
      },
      ipAddress: guard.ipAddress,
    }).catch(() => {});

    return ok({
      message: result.message,
      disputeId: result.dispute._id.toString(),
      creditNoteNumber: result.dispute.creditNoteNumber,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
