import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { round2 } from "@/lib/billing-math";
import { handleApiError } from "@/lib/api-response";
import { AmcPlan } from "@/models/AmcPlan";
import { Business } from "@/models/Business";
import "@/models/Service";
import "@/models/Sector";

export async function GET(request: Request) {
  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim().toLowerCase();
    const businessId = (searchParams.get("businessId") || "").trim();

    const bizFilter: Record<string, unknown> = {
      isActive: true,
      "kyc.status": "approved",
    };
    if (businessId) bizFilter._id = businessId;

    const approvedBusinesses = await Business.find(bizFilter)
      .select("_id name address.city address.state ratingAvg ratingCount")
      .lean();

    const bizIds = approvedBusinesses.map((b) => b._id);
    if (bizIds.length === 0) {
      return NextResponse.json({ success: true, data: { plans: [] } });
    }

    const planDocs = await AmcPlan.find({
      businessId: { $in: bizIds },
      isActive: true,
    })
      .populate("businessId", "name address.city address.state ratingAvg")
      .populate("serviceId", "title durationMinutes")
      .populate("sectorId", "name")
      .sort({ totalSubscribers: -1, createdAt: -1 })
      .limit(80)
      .lean();

    let plans = planDocs.map((p) => {
      const biz = p.businessId as unknown as {
        _id?: { toString(): string };
        name?: string;
        address?: { city?: string; state?: string };
        ratingAvg?: number;
      } | null;
      const svc = p.serviceId as unknown as { title?: string } | null;
      const sec = p.sectorId as unknown as { name?: string } | null;
      const taxAmount = round2((p.price * p.taxRate) / 100);

      return {
        id: p._id.toString(),
        title: p.title,
        description: p.description,
        serviceTitle: svc?.title || "Maintenance Service",
        sectorName: sec?.name || "General",
        durationMonths: p.durationMonths,
        totalVisits: p.totalVisits,
        intervalDays: p.intervalDays,
        price: p.price,
        taxRate: p.taxRate,
        taxAmount,
        grandTotal: round2(p.price + taxAmount),
        partsDiscountPercent: p.partsDiscountPercent,
        prioritySupport: p.prioritySupport,
        inclusions: p.inclusions || [],
        totalSubscribers: p.totalSubscribers || 0,
        business: {
          id: biz?._id?.toString() || "",
          name: biz?.name || "Verified Provider",
          city: biz?.address?.city || "",
          state: biz?.address?.state || "",
          ratingAvg: Number(biz?.ratingAvg || 0),
        },
      };
    });

    if (q) {
      plans = plans.filter((p) =>
        [p.title, p.description, p.serviceTitle, p.sectorName, p.business.name, p.business.city]
          .join(" ")
          .toLowerCase()
          .includes(q)
      );
    }

    return NextResponse.json(
      { success: true, data: { plans } },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
