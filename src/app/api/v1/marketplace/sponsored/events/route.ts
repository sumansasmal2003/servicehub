import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { recordSponsoredEvents } from "@/lib/sponsored-tracking";
import { handleApiError } from "@/lib/api-response";

const singleEventSchema = z.object({
  campaignId: z.string().trim().min(1),
  eventType: z.enum(["impression", "click"]),
});

const payloadSchema = z.union([
  z.object({
    events: z.array(singleEventSchema).min(1).max(20),
  }),
  singleEventSchema,
]);

export async function POST(request: Request) {
  try {
    const raw = await request.json().catch(() => null);
    if (!raw) {
      return NextResponse.json(
        { success: false, message: "Invalid event payload." },
        { status: 400 }
      );
    }

    const parsed = payloadSchema.parse(raw);
    const events = "events" in parsed ? parsed.events : [parsed];

    await connectDB();
    const session = await getSession().catch(() => null);

    const forwarded = request.headers.get("x-forwarded-for") || "";
    const ip =
      forwarded.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";
    const userAgent = request.headers.get("user-agent") || "";

    const stats = await recordSponsoredEvents({
      events,
      viewerUserId: session?.userId ?? null,
      ip,
      userAgent,
    });

    return NextResponse.json(
      { success: true, data: stats },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
