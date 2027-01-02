import { NextResponse } from "next/server";
import { requireOwnedBusiness } from "@/lib/business-guard";
import { generateMonthlyCommissionStatement } from "@/lib/gst-export";
import { generateCommissionInvoicePdfBuffer } from "@/lib/commission-invoice-pdf";
import { fail, handleApiError } from "@/lib/api-response";

export async function GET(
  request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const { businessId } = await context.params;
    const guard = await requireOwnedBusiness(businessId);
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(request.url);
    const monthParam = searchParams.get("month");

    const statement = await generateMonthlyCommissionStatement({
      month: monthParam,
      businessId: guard.business._id,
    });

    const bizRow = statement.byBusiness[0];
    if (!bizRow || bizRow.platformCommission <= 0) {
      return fail(
        `No platform commission charges found for ${statement.periodLabel}.`,
        404
      );
    }

    const addr = guard.business.address;
    const addressLine = [addr?.line1, addr?.city, addr?.state, addr?.pincode]
      .filter(Boolean)
      .join(", ");

    const { bytes, invoiceNumber } = await generateCommissionInvoicePdfBuffer({
      month: statement.month,
      periodLabel: statement.periodLabel,
      businessSummary: bizRow,
      businessAddressLine: addressLine,
    });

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
