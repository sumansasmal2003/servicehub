import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { recordStorefrontEvent } from "@/lib/storefront-analytics";
import { handleApiError } from "@/lib/api-response";
import { Business } from "@/models/Business";

const eventSchema = z.object({
  eventType: z.enum(["view", "share"]),
  channel: z
    .enum(["copy_link", "whatsapp", "native_share", "qr_download"])
    .optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const cleanSlug = (slug || "").trim().toLowerCase();
    if (!cleanSlug) {
      return NextResponse.json(
        { success: false, message: "Invalid storefront slug." },
        { status: 400 }
      );
    }

    const raw = await request.json().catch(() => null);
    if (!raw) {
      return NextResponse.json(
        { success: false, message: "Invalid event body." },
        { status: 400 }
      );
    }

    const parsed = eventSchema.parse(raw);

    await connectDB();
    const business = await Business.findOne({
      slug: cleanSlug,
      isActive: true,
      "kyc.status": "approved",
    })
      .select("_id ownerId")
      .lean();

    if (!business) {
      return NextResponse.json(
        { success: true, data: { recorded: false, reason: "not_found" } },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    const session = await getSession().catch(() => null);
    const forwarded = request.headers.get("x-forwarded-for") || "";
    const ip =
      forwarded.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";
    const userAgent = request.headers.get("user-agent") || "";

    const result = await recordStorefrontEvent({
      businessId: business._id,
      ownerId: business.ownerId,
      eventType: parsed.eventType,
      channel: parsed.channel,
      viewerUserId: session?.userId ?? null,
      ip,
      userAgent,
    });

    return NextResponse.json(
      { success: true, data: result },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
