import { randomBytes } from "crypto";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireCustomer } from "@/lib/customer-guard";
import {
  buildVisitSchedule,
  computeEndDate,
  runDueAmcVisitsAndReminders,
  todayYmd,
} from "@/lib/amc-service";
import { round2 } from "@/lib/billing-math";
import { normalizePhone } from "@/lib/portal";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { AmcPlan } from "@/models/AmcPlan";
import { AmcSubscription } from "@/models/AmcSubscription";
import { Business } from "@/models/Business";
import { Sector } from "@/models/Sector";
import { Service } from "@/models/Service";

const subscribeAmcSchema = z.object({
  planId: z.string().trim().min(1),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Start date must be YYYY-MM-DD")
    .optional(),
  preferredSlot: z.string().trim().min(3).max(60).default("10:00 AM - 12:00 PM"),
  customerPhone: z.string().trim().min(7, "Valid phone number required").max(20),
  customerNotes: z.string().trim().max(1000).optional().default(""),
  address: z.object({
    line1: z.string().trim().min(3, "Address line 1 is required"),
    line2: z.string().trim().optional().default(""),
    city: z.string().trim().min(2, "City is required"),
    state: z.string().trim().min(2, "State is required"),
    pincode: z.string().trim().min(4, "Pincode is required").max(12),
  }),
});

export async function GET() {
  try {
    const guard = await requireCustomer();
    if (!guard.ok) return guard.response;

    await runDueAmcVisitsAndReminders({
      customerId: guard.actor.userId,
      leadDays: 5,
    });

    const subs = await AmcSubscription.find({ customerId: guard.actor.userId })
      .populate("businessId", "name contactPhone address.city")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return NextResponse.json(
      {
        success: true,
        data: {
          subscriptions: subs.map((s) => {
            const biz = s.businessId as unknown as {
              name?: string;
              contactPhone?: string;
              address?: { city?: string };
            } | null;

            return {
              id: s._id.toString(),
              subscriptionNumber: s.subscriptionNumber,
              planSnapshot: s.planSnapshot,
              business: {
                name: biz?.name || "Service Provider",
                contactPhone: biz?.contactPhone || "",
                city: biz?.address?.city || "",
              },
              address: s.address,
              preferredSlot: s.preferredSlot,
              pricing: s.pricing,
              paymentStatus: s.paymentStatus,
              status: s.status,
              startDate: s.startDate,
              endDate: s.endDate,
              visitsTotal: s.visitsTotal,
              visitsCompleted: s.visitsCompleted,
              visitsRemaining: Math.max(0, s.visitsTotal - s.visitsCompleted),
              invoiceId: s.invoiceId?.toString() || null,
              visits: s.visits.map((v) => ({
                visitNumber: v.visitNumber,
                scheduledDate: v.scheduledDate,
                scheduledSlot: v.scheduledSlot,
                status: v.status,
                bookingId: v.bookingId?.toString() || null,
                bookingNumber: v.bookingNumber || "",
                completedAt: v.completedAt,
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

export async function POST(request: Request) {
  try {
    const guard = await requireCustomer();
    if (!guard.ok) return guard.response;

    const body = await request.json();
    const parsed = subscribeAmcSchema.parse(body);

    if (!mongoose.Types.ObjectId.isValid(parsed.planId)) {
      return fail("Invalid AMC plan ID.", 400);
    }

    const plan = await AmcPlan.findOne({
      _id: parsed.planId,
      isActive: true,
    }).lean();
    if (!plan) return fail("AMC plan is no longer available.", 404);

    const [business, service, sector] = await Promise.all([
      Business.findOne({
        _id: plan.businessId,
        isActive: true,
        "kyc.status": "approved",
      }).lean(),
      Service.findById(plan.serviceId).select("title").lean(),
      Sector.findById(plan.sectorId).select("defaultCommissionRate").lean(),
    ]);

    if (!business) {
      return fail("This service provider is currently unavailable.", 404);
    }

    const startDate =
      parsed.startDate && parsed.startDate >= todayYmd()
        ? parsed.startDate
        : todayYmd();
    const endDate = computeEndDate(startDate, plan.durationMonths);

    const basePrice = round2(plan.price);
    const taxAmount = round2((basePrice * plan.taxRate) / 100);
    const grandTotal = round2(basePrice + taxAmount);

    const commissionRate =
      business.commissionOverride ?? sector?.defaultCommissionRate ?? 10;
    const platformCommissionAmount = round2((basePrice * commissionRate) / 100);
    const businessNetAmount = round2(
      Math.max(0, grandTotal - platformCommissionAmount)
    );

    const dateTag = new Date().toISOString().slice(2, 10).replace(/-/g, "");
    const subscriptionNumber = `AMC-${dateTag}-${randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;

    const visits = buildVisitSchedule({
      startDate,
      totalVisits: plan.totalVisits,
      intervalDays: plan.intervalDays,
      preferredSlot: parsed.preferredSlot,
    });

    const sub = await AmcSubscription.create({
      subscriptionNumber,
      planId: plan._id,
      businessId: business._id,
      sectorId: plan.sectorId,
      serviceId: plan.serviceId,
      customerId: guard.actor.userId,
      planSnapshot: {
        title: plan.title,
        serviceTitle: service?.title || plan.title,
        durationMonths: plan.durationMonths,
        totalVisits: plan.totalVisits,
        intervalDays: plan.intervalDays,
        partsDiscountPercent: plan.partsDiscountPercent,
        prioritySupport: plan.prioritySupport,
        inclusions: plan.inclusions || [],
      },
      address: parsed.address,
      customerPhone: normalizePhone(parsed.customerPhone),
      preferredSlot: parsed.preferredSlot,
      customerNotes: parsed.customerNotes,
      pricing: {
        basePrice,
        taxRate: plan.taxRate,
        taxAmount,
        grandTotal,
        platformCommissionRate: commissionRate,
        platformCommissionAmount,
        businessNetAmount,
      },
      paymentStatus: "unpaid",
      status: "pending_payment",
      startDate,
      endDate,
      visitsTotal: plan.totalVisits,
      visitsCompleted: 0,
      visits,
    });

    return ok(
      {
        message: `AMC contract ${sub.subscriptionNumber} created. Complete online payment to activate.`,
        subscriptionId: sub._id.toString(),
        subscriptionNumber: sub.subscriptionNumber,
        grandTotal,
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
