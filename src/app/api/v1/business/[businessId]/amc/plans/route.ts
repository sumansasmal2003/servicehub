import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireOwnedBusiness } from "@/lib/business-guard";
import { round2 } from "@/lib/billing-math";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { AmcPlan } from "@/models/AmcPlan";
import { Service } from "@/models/Service";

const createAmcPlanSchema = z.object({
  serviceId: z.string().trim().min(1, "Select a linked service"),
  title: z.string().trim().min(3, "Plan title is required").max(140),
  description: z.string().trim().max(1000).optional().default(""),
  durationMonths: z.coerce.number().int().min(1).max(60).default(12),
  totalVisits: z.coerce.number().int().min(2).max(52).default(4),
  intervalDays: z.coerce.number().int().min(7).max(365).optional(),
  price: z.coerce.number().positive("Price must be greater than 0"),
  taxRate: z.coerce.number().min(0).max(28).default(18),
  partsDiscountPercent: z.coerce.number().min(0).max(50).default(10),
  prioritySupport: z.boolean().default(true),
  inclusions: z.array(z.string().trim().min(1)).max(12).optional().default([]),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const { businessId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    const [plans, services] = await Promise.all([
      AmcPlan.find({ businessId: guard.business._id })
        .populate("serviceId", "title basePrice pricingType")
        .sort({ createdAt: -1 })
        .lean(),
      Service.find({ businessId: guard.business._id, isActive: true })
        .select("title basePrice pricingType")
        .sort({ title: 1 })
        .lean(),
    ]);

    return NextResponse.json(
      {
        success: true,
        data: {
          services: services.map((s) => ({
            id: s._id.toString(),
            title: s.title,
            basePrice: s.basePrice,
            pricingType: s.pricingType,
          })),
          plans: plans.map((p) => {
            const svc = p.serviceId as unknown as {
              _id?: { toString(): string };
              title?: string;
            } | null;
            const taxAmount = round2((p.price * p.taxRate) / 100);
            return {
              id: p._id.toString(),
              serviceId: svc?._id?.toString() || "",
              serviceTitle: svc?.title || "Service",
              title: p.title,
              description: p.description,
              durationMonths: p.durationMonths,
              totalVisits: p.totalVisits,
              intervalDays: p.intervalDays,
              price: p.price,
              taxRate: p.taxRate,
              grandTotal: round2(p.price + taxAmount),
              partsDiscountPercent: p.partsDiscountPercent,
              prioritySupport: p.prioritySupport,
              inclusions: p.inclusions || [],
              isActive: p.isActive,
              totalSubscribers: p.totalSubscribers || 0,
              createdAt: p.createdAt,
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
    const parsed = createAmcPlanSchema.parse(body);

    if (!mongoose.Types.ObjectId.isValid(parsed.serviceId)) {
      return fail("Invalid service selected.", 400);
    }

    const service = await Service.findOne({
      _id: parsed.serviceId,
      businessId: guard.business._id,
    }).lean();

    if (!service) {
      return fail("Selected service does not belong to this business.", 404);
    }

    const computedInterval =
      parsed.intervalDays ??
      Math.max(
        7,
        Math.round((parsed.durationMonths * 30) / parsed.totalVisits)
      );

    const plan = await AmcPlan.create({
      businessId: guard.business._id,
      sectorId: guard.business.sectorId,
      serviceId: service._id,
      title: parsed.title,
      description: parsed.description,
      durationMonths: parsed.durationMonths,
      totalVisits: parsed.totalVisits,
      intervalDays: computedInterval,
      price: round2(parsed.price),
      taxRate: parsed.taxRate,
      partsDiscountPercent: parsed.partsDiscountPercent,
      prioritySupport: parsed.prioritySupport,
      inclusions: parsed.inclusions.filter(Boolean),
      isActive: true,
    });

    return ok(
      {
        message: `AMC plan "${plan.title}" published (${plan.totalVisits} visits every ${plan.intervalDays} days).`,
        planId: plan._id.toString(),
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
