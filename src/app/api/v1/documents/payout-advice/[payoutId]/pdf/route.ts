import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { generatePayoutAdvicePdfBuffer } from "@/lib/payout-advice-pdf";
import { fail, handleApiError } from "@/lib/api-response";
import { Business } from "@/models/Business";
import { PayoutRequest } from "@/models/PayoutRequest";

export async function GET(
  _request: Request,
  context: { params: Promise<{ payoutId: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return fail("Authentication required.", 401);

    const { payoutId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(payoutId)) {
      return fail("Invalid payout ID.", 400);
    }

    await connectDB();

    const payout = await PayoutRequest.findById(payoutId).lean();
    if (!payout) return fail("Payout request not found.", 404);

    const isAdmin =
      session.role === "super_admin" || session.role === "admin";
    const isRequester =
      payout.requestedByUserId?.toString() === session.userId;

    let isBusinessOwner = false;
    if (!isAdmin && !isRequester && payout.recipientType === "business") {
      isBusinessOwner = Boolean(
        await Business.exists({
          _id: payout.businessId,
          ownerId: session.userId,
        })
      );
    }

    if (!isAdmin && !isRequester && !isBusinessOwner) {
      return fail("You do not have access to this Payout Advice.", 403);
    }

    if (!isAdmin && payout.status !== "paid") {
      return fail(
        "Payout Advice PDF is available once this withdrawal is marked paid.",
        409
      );
    }

    const bytes = await generatePayoutAdvicePdfBuffer(payout);
    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${payout.payoutNumber}-Advice.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
