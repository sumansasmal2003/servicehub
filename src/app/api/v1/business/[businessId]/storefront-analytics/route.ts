import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { resolveBusinessPartnerBadge } from "@/lib/sponsored-tracking";
import { getStorefrontAnalyticsSummary } from "@/lib/storefront-analytics";
import { fail, handleApiError } from "@/lib/api-response";
import { Business } from "@/models/Business";

export async function GET(
  request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return fail("Authentication required.", 401);

    const { businessId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(businessId)) {
      return fail("Invalid business ID.", 400);
    }

    await connectDB();
    const business = await Business.findById(businessId)
      .select("_id ownerId name slug subscription")
      .lean();
    if (!business) return fail("Business not found.", 404);

    const isAdmin = session.role === "admin" || session.role === "super_admin";
    if (!isAdmin && business.ownerId.toString() !== session.userId) {
      return fail("Access denied.", 403);
    }

    const { searchParams } = new URL(request.url);
    const requestedDays = Number(searchParams.get("days") || 30);
    const summary = await getStorefrontAnalyticsSummary(
      business._id,
      requestedDays
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          ...summary,
          partnerBadgeLabel: resolveBusinessPartnerBadge(business),
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
