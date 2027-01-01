import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { runDueAmcVisitsAndReminders } from "@/lib/amc-service";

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
  const stats = await runDueAmcVisitsAndReminders({ leadDays: 5 });

  return NextResponse.json({
    success: true,
    data: stats,
  });
}
