import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { verifyCronRequest } from "@/lib/cron-auth";
import { runMonetizationLifecycleSweep } from "@/lib/monetization-settlement";

export async function GET(request: Request) {
  const denied = verifyCronRequest(request);
  if (denied) return denied;

  await connectDB();
  const stats = await runMonetizationLifecycleSweep();

  return NextResponse.json(
    { success: true, data: stats },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
