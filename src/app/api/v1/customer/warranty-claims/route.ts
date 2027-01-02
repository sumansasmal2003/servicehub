import { NextResponse } from "next/server";
import { z } from "zod";
import { requireCustomer } from "@/lib/customer-guard";
import { createCustomerWarrantyClaim } from "@/lib/warranty-service";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { WarrantyClaim } from "@/models/WarrantyClaim";
import "@/models/Business";

const createClaimSchema = z.object({
  sourceType: z.enum(["booking", "order"]),
  sourceId: z.string().trim().min(1),
  productId: z.string().trim().optional(),
  issueCategory: z
    .enum([
      "issue_recurred",
      "part_defective",
      "improper_installation",
      "product_malfunction",
      "other",
    ])
    .default("issue_recurred"),
  issueDescription: z
    .string()
    .trim()
    .min(8, "Please describe the issue (min 8 characters)")
    .max(1200),
  preferredDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid preferred date")
    .optional()
    .or(z.literal("")),
  preferredSlot: z.string().trim().max(60).optional().default(""),
});

export async function GET() {
  try {
    const guard = await requireCustomer();
    if (!guard.ok) return guard.response;

    const claims = await WarrantyClaim.find({ customerId: guard.actor.userId })
      .populate("businessId", "name contactPhone")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return NextResponse.json(
      {
        success: true,
        data: {
          claims: claims.map((c) => {
            const biz = c.businessId as unknown as {
              name?: string;
              contactPhone?: string;
            } | null;
            return {
              id: c._id.toString(),
              claimNumber: c.claimNumber,
              sourceType: c.sourceType,
              sourceId: c.sourceId.toString(),
              sourceReference: c.sourceReference,
              productId: c.productId?.toString() ?? null,
              itemTitle: c.itemTitle,
              businessName: biz?.name || "Service Provider",
              warrantyPeriodLabel: c.warrantyPeriodLabel,
              warrantyExpiresAt: c.warrantyExpiresAt,
              remainingDaysAtClaim: c.remainingDaysAtClaim,
              issueCategory: c.issueCategory,
              issueDescription: c.issueDescription,
              revisitBookingId: c.revisitBookingId?.toString() ?? null,
              revisitBookingNumber: c.revisitBookingNumber,
              resolutionType: c.resolutionType,
              status: c.status,
              slaResponseDueAt: c.slaResponseDueAt,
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

export async function POST(request: Request) {
  try {
    const guard = await requireCustomer();
    if (!guard.ok) return guard.response;

    const parsed = createClaimSchema.parse(await request.json());

    const result = await createCustomerWarrantyClaim({
      customerId: guard.actor.userId,
      customerName: guard.actor.name,
      customerEmail: guard.actor.email,
      customerPhone: guard.actor.phone,
      sourceType: parsed.sourceType,
      sourceId: parsed.sourceId,
      productId: parsed.productId || undefined,
      issueCategory: parsed.issueCategory,
      issueDescription: parsed.issueDescription,
      preferredDate: parsed.preferredDate || undefined,
      preferredSlot: parsed.preferredSlot || undefined,
    });

    if (!result.ok) {
      return fail(result.message, result.status);
    }

    return ok(
      {
        message: result.message,
        claimId: result.claimId,
        claimNumber: result.claimNumber,
        revisitBookingId: result.revisitBookingId,
        revisitBookingNumber: result.revisitBookingNumber,
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
