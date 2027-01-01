import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { fail, handleApiError } from "@/lib/api-response";
import { Invoice } from "@/models/Invoice";
import { Business } from "@/models/Business";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    if (!token || token.length < 16) {
      return fail("Invalid invoice payment link.", 400);
    }

    await connectDB();
    const invoice = await Invoice.findOne({ paymentToken: token }).lean();
    if (!invoice) {
      return fail("Invoice payment link not found or expired.", 404);
    }

    const business = await Business.findById(invoice.businessId)
      .select("name contactEmail contactPhone address isGstRegistered kyc.gstNumber")
      .lean();

    return NextResponse.json(
      {
        success: true,
        data: {
          invoice: {
            id: invoice._id.toString(),
            invoiceNumber: invoice.invoiceNumber,
            title: invoice.title,
            status: invoice.status,
            dueDate: invoice.dueDate,
            lineItems: invoice.lineItems || [],
            subtotal: invoice.subtotal,
            discountAmount: invoice.discountAmount || 0,
            taxTotal: invoice.taxTotal || 0,
            grandTotal: invoice.grandTotal,
            amountPaid: invoice.amountPaid || 0,
            balanceDue: invoice.balanceDue,
            customerName: invoice.customerSnapshot?.name || "Customer",
            customerEmail: invoice.customerSnapshot?.email || "",
            payments: invoice.payments || [],
            paidAt: invoice.paidAt || null,
          },
          business: {
            name: business?.name || "ServiceHub Merchant",
            contactEmail: business?.contactEmail || "",
            contactPhone: business?.contactPhone || "",
            city: business?.address?.city || "",
            state: business?.address?.state || "",
            gstNumber: business?.kyc?.gstNumber || "",
          },
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
