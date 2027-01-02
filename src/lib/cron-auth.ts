import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";

export function verifyCronRequest(request: Request): NextResponse | null {
  const secret = process.env.CRON_SECRET?.trim() || "";

  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json(
        { success: false, message: "CRON_SECRET is not configured." },
        { status: 500 }
      );
    }
    return null;
  }

  const expected = Buffer.from(`Bearer ${secret}`, "utf8");
  const actual = Buffer.from(request.headers.get("authorization") || "", "utf8");

  if (
    expected.length !== actual.length ||
    !timingSafeEqual(expected, actual)
  ) {
    return NextResponse.json(
      { success: false, message: "Unauthorized cron invocation." },
      { status: 401 }
    );
  }

  return null;
}
