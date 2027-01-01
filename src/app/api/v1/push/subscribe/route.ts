import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ok, fail, handleApiError } from "@/lib/api-response";
import {
  PushSubscription,
  type PushPortal,
} from "@/models/PushSubscription";

const subscribeSchema = z.object({
  endpoint: z.string().url("Valid push endpoint required"),
  keys: z.object({
    p256dh: z.string().trim().min(10),
    auth: z.string().trim().min(10),
  }),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().trim().min(10),
});

function resolvePortalFromRole(role?: string): PushPortal {
  if (role === "business_owner") return "business";
  if (role === "technician") return "technician";
  if (role === "delivery_partner") return "delivery";
  if (role === "super_admin" || role === "admin" || role === "support_admin") {
    return "admin";
  }
  return "customer";
}

export async function GET() {
  try {
    const session = await getSession();
    if (!session) return fail("Authentication required.", 401);

    await connectDB();
    const portal = resolvePortalFromRole(session.role);

    const activeCount = await PushSubscription.countDocuments({
      userId: session.userId,
      portal,
      isActive: true,
    });

    return NextResponse.json(
      {
        success: true,
        data: {
          configured: Boolean(
            process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() &&
              process.env.VAPID_PRIVATE_KEY?.trim()
          ),
          vapidPublicKey:
            process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || "",
          activeDevicesCount: activeCount,
          portal,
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
    const session = await getSession();
    if (!session) return fail("Authentication required.", 401);

    await connectDB();
    const body = await request.json();
    const parsed = subscribeSchema.parse(body);

    const portal = resolvePortalFromRole(session.role);
    const userAgent = (request.headers.get("user-agent") || "").slice(0, 300);

    await PushSubscription.findOneAndUpdate(
      { endpoint: parsed.endpoint },
      {
        $set: {
          userId: new mongoose.Types.ObjectId(session.userId),
          portal,
          keys: parsed.keys,
          userAgent,
          isActive: true,
          lastUsedAt: new Date(),
        },
      },
      { upsert: true, new: true }
    );

    return ok({
      message: "Push notifications enabled on this device.",
      portal,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await getSession();
    if (!session) return fail("Authentication required.", 401);

    await connectDB();
    const body = await request.json();
    const parsed = unsubscribeSchema.parse(body);

    await PushSubscription.deleteOne({
      endpoint: parsed.endpoint,
      userId: session.userId,
    });

    return ok({ message: "Push notifications disabled on this device." });
  } catch (error) {
    return handleApiError(error);
  }
}
