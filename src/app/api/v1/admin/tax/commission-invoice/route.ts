import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-guard";
import { recordAuditLog } from "@/lib/audit";
import { generateMonthlyCommissionStatement } from "@/lib/gst-export";
import { generateCommissionInvoicePdfBuffer } from "@/lib/commission-invoice-pdf";
import { fail, handleApiError } from "@/lib/api-response";
import { Business } from "@/models/Business";

export async function GET(request: Request) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(request.url);
    const businessId = (searchParams.get("businessId") || "").trim();
    const monthParam = searchParams.get("month");

    if (!mongoose.Types.ObjectId.isValid(businessId)) {
      return fail("Valid businessId is required.", 400);
    }

    const [statement, business] = await Promise.all([
      generateMonthlyCommissionStatement({
        month: monthParam,
        businessId,
      }),
      Business.findById(businessId).select("name address").lean(),
    ]);

    const bizRow = statement.byBusiness[0];
    if (!bizRow || bizRow.platformCommission <= 0) {
      return fail(
        `No platform commission charges found for ${business?.name || "this business"} in ${statement.periodLabel}.`,
        404
      );
    }

    const addr = business?.address;
    const addressLine = [addr?.line1, addr?.city, addr?.state, addr?.pincode]
      .filter(Boolean)
      .join(", ");

    const { bytes, invoiceNumber } = await generateCommissionInvoicePdfBuffer({
      month: statement.month,
      periodLabel: statement.periodLabel,
      businessSummary: bizRow,
      businessAddressLine: addressLine,
    });

    await recordAuditLog({
      actor: guard.actor,
      action: "ADMIN_COMMISSION_INVOICE_DOWNLOADED",
      targetCollection: "businesses",
      targetId: businessId,
      summary: `Downloaded commission tax invoice ${invoiceNumber} for ${bizRow.businessName}`,
      ipAddress: guard.ipAddress,
    }).catch(() => {});

    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${invoiceNumber}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
