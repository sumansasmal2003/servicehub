import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { generateCreditNotePdfBuffer } from "@/lib/credit-note-pdf";
import { fail, handleApiError } from "@/lib/api-response";
import { Business } from "@/models/Business";
import { CreditNote } from "@/models/CreditNote";
import { Dispute } from "@/models/Dispute";

export async function GET(
  _request: Request,
  context: { params: Promise<{ creditNoteId: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return fail("Authentication required.", 401);

    const { creditNoteId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(creditNoteId)) {
      return fail("Invalid credit note ID.", 400);
    }

    await connectDB();

    const cn = await CreditNote.findById(creditNoteId).lean();
    if (!cn) return fail("Credit Note not found.", 404);

    const [business, dispute] = await Promise.all([
      Business.findById(cn.businessId)
        .select("name ownerId contactEmail address")
        .lean(),
      cn.disputeId
        ? Dispute.findById(cn.disputeId)
            .select("gatewayRefundId referralCreditRestored")
            .lean()
        : null,
    ]);

    const isAdmin =
      session.role === "super_admin" || session.role === "admin";
    const isCustomer = cn.customerId.toString() === session.userId;
    const isBusinessOwner =
      business?.ownerId?.toString() === session.userId;

    if (!isAdmin && !isCustomer && !isBusinessOwner) {
      return fail("You do not have access to this Credit Note.", 403);
    }

    const addr = business?.address;
    const pdfBytes = await generateCreditNotePdfBuffer({
      creditNote: cn,
      businessName: business?.name || "Service Provider",
      businessAddress: [addr?.line1, addr?.city, addr?.state, addr?.pincode]
        .filter(Boolean)
        .join(", "),
      businessEmail: business?.contactEmail || "",
      gatewayRefundId: dispute?.gatewayRefundId || "",
      referralCreditRestored: dispute?.referralCreditRestored || 0,
    });

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${cn.creditNoteNumber}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
