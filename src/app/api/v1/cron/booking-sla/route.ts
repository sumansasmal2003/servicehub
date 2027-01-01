import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { runBookingOfferSlaSweep } from "@/lib/booking-sla";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (secret) {
    const auth = request.headers.get("authorization") || "";
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json(
        { success: false, message: "Unauthorized cron invocation." },
        { status: 401 }
      );
    }
  }

  await connectDB();
  const stats = await runBookingOfferSlaSweep();

  return NextResponse.json(
    { success: true, data: stats },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
