import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { fail, handleApiError } from "@/lib/api-response";
import {
  generateBillingPdf,
  resolvePdfBrandingForBusiness,
} from "@/lib/pdf-generator";
import { Quotation } from "@/models/Quotation";
import { Invoice } from "@/models/Invoice";
import { Business } from "@/models/Business";

export async function GET(
  _request: Request,
  context: { params: Promise<{ type: string; id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return fail("Authentication required.", 401);

    const { type, id } = await context.params;
    if (
      (type !== "invoice" && type !== "quotation") ||
      !mongoose.Types.ObjectId.isValid(id)
    ) {
      return fail("Invalid document request.", 400);
    }

    await connectDB();

    if (type === "quotation") {
      const quote = await Quotation.findById(id).lean();
      if (!quote) return fail("Quotation not found.", 404);

      const business = await Business.findById(quote.businessId).lean();
      if (!business) return fail("Business not found.", 404);

      const isOwner = business.ownerId.toString() === session.userId;
      const isCustomer =
        quote.customerUserId?.toString() === session.userId ||
        (session.role === "customer" &&
          (quote.customerSnapshot.email || "").trim().toLowerCase() ===
            session.email.trim().toLowerCase());
      const isAdmin =
        session.role === "super_admin" || session.role === "admin";

      if (!isOwner && !isCustomer && !isAdmin) {
        return fail("Access denied.", 403);
      }

      const bizAddr = `${business.address.line1}, ${business.address.city}, ${business.address.state} - ${business.address.pincode}`;
      const pdfBytes = await generateBillingPdf({
        kind: "QUOTATION",
        documentNumber: quote.quoteNumber,
        title: quote.title,
        status: quote.status,
        issueDate: new Date(quote.createdAt).toISOString().slice(0, 10),
        dueOrValidLabel: "Valid Until",
        dueOrValidDate: quote.validUntil,
        business: {
          name: business.name,
          email: business.contactEmail,
          phone: business.contactPhone,
          address: bizAddr,
          gstNumber: business.kyc.gstNumber,
        },
        branding: resolvePdfBrandingForBusiness(business),
        customer: quote.customerSnapshot,
        lineItems: quote.lineItems,
        subtotal: quote.subtotal,
        discountAmount: quote.discountAmount,
        taxTotal: quote.taxTotal,
        grandTotal: quote.grandTotal,
        notes: quote.notes,
        terms: quote.terms,
      });

      return new NextResponse(Buffer.from(pdfBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="${quote.quoteNumber}.pdf"`,
          "Cache-Control": "no-store",
        },
      });
    }

    // type === "invoice"
    const invoice = await Invoice.findById(id).lean();
    if (!invoice) return fail("Invoice not found.", 404);

    const business = await Business.findById(invoice.businessId).lean();
    if (!business) return fail("Business not found.", 404);

    const isOwner = business.ownerId.toString() === session.userId;
    const isCustomer =
      invoice.customerUserId?.toString() === session.userId ||
      (session.role === "customer" &&
        invoice.customerSnapshot.email.toLowerCase() ===
          session.email.toLowerCase());
    const isAdmin =
      session.role === "super_admin" || session.role === "admin";

    if (!isOwner && !isCustomer && !isAdmin) {
      return fail("Access denied.", 403);
    }

    const bizAddr = `${business.address.line1}, ${business.address.city}, ${business.address.state} - ${business.address.pincode}`;
    const pdfBytes = await generateBillingPdf({
      kind: "INVOICE",
      documentNumber: invoice.invoiceNumber,
      title: invoice.title,
      status: invoice.status,
      issueDate: new Date(invoice.createdAt).toISOString().slice(0, 10),
      dueOrValidLabel: "Due Date",
      dueOrValidDate: invoice.dueDate,
      business: {
        name: business.name,
        email: business.contactEmail,
        phone: business.contactPhone,
        address: bizAddr,
        gstNumber: business.kyc.gstNumber,
      },
      branding: resolvePdfBrandingForBusiness(business),
      customer: invoice.customerSnapshot,
      lineItems: invoice.lineItems,
      subtotal: invoice.subtotal,
      discountAmount: invoice.discountAmount,
      taxTotal: invoice.taxTotal,
      grandTotal: invoice.grandTotal,
      amountPaid: invoice.amountPaid,
      balanceDue: invoice.balanceDue,
      notes: invoice.notes,
      terms: invoice.terms,
    });

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${invoice.invoiceNumber}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
