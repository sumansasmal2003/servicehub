import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireOwnedBusiness } from "@/lib/business-guard";
import {
  runDueAmcVisitsAndReminders,
  spawnBookingForAmcVisit,
} from "@/lib/amc-service";
import { round2 } from "@/lib/billing-math";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { AmcSubscription } from "@/models/AmcSubscription";
import "@/models/User";

const businessSubActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("run_scheduler"),
    leadDays: z.coerce.number().int().min(1).max(30).optional().default(5),
  }),
  z.object({
    action: z.literal("spawn_visit"),
    subscriptionId: z.string().trim().min(1),
    visitNumber: z.coerce.number().int().min(1),
  }),
  z.object({
    action: z.literal("set_status"),
    subscriptionId: z.string().trim().min(1),
    status: z.enum(["active", "paused", "cancelled"]),
    reason: z.string().trim().max(400).optional().default(""),
  }),
]);

export async function GET(
  request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const { businessId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    // Keep visit completions synced with Booking statuses automatically
    await runDueAmcVisitsAndReminders({
      businessId: guard.business._id,
      leadDays: 5,
    });

    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status") || "all";

    const query: Record<string, unknown> = { businessId: guard.business._id };
    if (
      statusParam === "active" ||
      statusParam === "pending_payment" ||
      statusParam === "paused" ||
      statusParam === "completed" ||
      statusParam === "cancelled"
    ) {
      query.status = statusParam;
    }

    const subs = await AmcSubscription.find(query)
      .populate("customerId", "name email phone")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    const activeCount = subs.filter((s) => s.status === "active").length;
    const totalRevenue = round2(
      subs
        .filter((s) => s.paymentStatus === "paid")
        .reduce((sum, s) => sum + Number(s.pricing?.grandTotal || 0), 0)
    );
    const remainingVisitsTotal = subs
      .filter((s) => s.status === "active")
      .reduce(
        (sum, s) => sum + Math.max(0, s.visitsTotal - s.visitsCompleted),
        0
      );

    return NextResponse.json(
      {
        success: true,
        data: {
          summary: {
            totalContracts: subs.length,
            activeContracts: activeCount,
            totalRevenue,
            remainingVisitsTotal,
          },
          subscriptions: subs.map((s) => {
            const cust = s.customerId as unknown as {
              name?: string;
              email?: string;
              phone?: string;
            } | null;

            return {
              id: s._id.toString(),
              subscriptionNumber: s.subscriptionNumber,
              planTitle: s.planSnapshot.title,
              serviceTitle: s.planSnapshot.serviceTitle,
              customerName: cust?.name || "Customer",
              customerEmail: cust?.email || "",
              customerPhone: s.customerPhone || cust?.phone || "",
              address: s.address,
              preferredSlot: s.preferredSlot,
              grandTotal: s.pricing.grandTotal,
              paymentStatus: s.paymentStatus,
              status: s.status,
              startDate: s.startDate,
              endDate: s.endDate,
              visitsTotal: s.visitsTotal,
              visitsCompleted: s.visitsCompleted,
              visitsRemaining: Math.max(0, s.visitsTotal - s.visitsCompleted),
              visits: s.visits.map((v) => ({
                visitNumber: v.visitNumber,
                scheduledDate: v.scheduledDate,
                scheduledSlot: v.scheduledSlot,
                status: v.status,
                bookingId: v.bookingId?.toString() || null,
                bookingNumber: v.bookingNumber || "",
              })),
              createdAt: s.createdAt,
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

    const body = await request.json();
    const parsed = businessSubActionSchema.parse(body);

    if (parsed.action === "run_scheduler") {
      const result = await runDueAmcVisitsAndReminders({
        businessId: guard.business._id,
        leadDays: parsed.leadDays,
      });
      return ok({
        message: `AMC scheduler ran across ${result.checkedContracts} active contracts · ${result.bookingsSpawned} booking(s) generated · ${result.visitsSyncedCompleted} visit(s) marked completed.`,
        result,
      });
    }

    if (!mongoose.Types.ObjectId.isValid(parsed.subscriptionId)) {
      return fail("Invalid subscription ID.", 400);
    }

    const sub = await AmcSubscription.findOne({
      _id: parsed.subscriptionId,
      businessId: guard.business._id,
    });
    if (!sub) return fail("AMC subscription not found.", 404);

    if (parsed.action === "spawn_visit") {
      const res = await spawnBookingForAmcVisit(sub._id, parsed.visitNumber);
      if (!res.created) {
        return fail(res.reason || "Could not schedule visit booking.", 400);
      }
      return ok({
        message: `Generated booking ${res.bookingNumber} for Visit #${parsed.visitNumber} and notified customer.`,
        bookingNumber: res.bookingNumber,
      });
    }

    sub.status = parsed.status;
    if (parsed.status === "cancelled" && parsed.reason) {
      sub.cancelledReason = parsed.reason;
    }
    await sub.save();

    return ok({
      message: `Contract ${sub.subscriptionNumber} updated to ${parsed.status}.`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
