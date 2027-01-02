import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { generateGrowthInvoicePdfBuffer } from "@/lib/growth-invoice-pdf";
import {
  SAC_SAAS_SUBSCRIPTION,
  SAC_SPONSORED_ADS,
} from "@/lib/monetization-service";
import { fail, handleApiError } from "@/lib/api-response";
import { Business } from "@/models/Business";
import { BusinessSubscription } from "@/models/BusinessSubscription";
import { SponsoredCampaign } from "@/models/SponsoredCampaign";

function fmtDate(d?: Date | null): string {
  if (!d) return "-";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ kind: string; id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) return fail("Authentication required.", 401);

    const { kind, id } = await context.params;
    if (
      kind !== "sponsored_campaign" &&
      kind !== "business_subscription"
    ) {
      return fail("Invalid document type.", 400);
    }
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return fail("Invalid document ID.", 400);
    }

    await connectDB();
    const isAdmin =
      session.role === "admin" || session.role === "super_admin";

    if (kind === "sponsored_campaign") {
      const campaign = await SponsoredCampaign.findById(id).lean();
      if (!campaign || campaign.paymentStatus !== "paid") {
        return fail("Paid sponsored campaign invoice not found.", 404);
      }

      const business = await Business.findById(campaign.businessId)
        .select("name ownerId contactEmail contactPhone address kyc.gstNumber")
        .lean();
      if (!business) return fail("Business not found.", 404);
      if (!isAdmin && business.ownerId.toString() !== session.userId) {
        return fail("Unauthorized access to this invoice.", 403);
      }

      const invoiceNumber =
        campaign.platformInvoiceNumber || `INV-${campaign.campaignNumber}`;

      const pdfBytes = await generateGrowthInvoicePdfBuffer({
        kind: "sponsored_campaign",
        invoiceNumber,
        referenceNumber: campaign.campaignNumber,
        sacCode: campaign.sacCode || SAC_SPONSORED_ADS,
        issuedAt: campaign.paidAt || campaign.createdAt,
        paymentId: campaign.razorpayPaymentId || "Settled",
        paymentMethod: campaign.paymentMethod || "online",
        business: {
          name: business.name,
          contactEmail: business.contactEmail,
          contactPhone: business.contactPhone || "",
          gstNumber: business.kyc?.gstNumber || "",
          addressLine: [
            business.address?.line1,
            business.address?.line2,
            business.address?.city,
            business.address?.state,
            business.address?.pincode,
          ]
            .filter(Boolean)
            .join(", "),
          state: business.address?.state || "",
        },
        lineDescription: `${campaign.durationDays}-Day Sponsored ${
          campaign.targetType === "service" ? "Service" : "Product"
        } Boost: ${campaign.targetTitleSnapshot}`,
        periodSummary: `Active Period: ${fmtDate(campaign.startsAt)} to ${fmtDate(campaign.endsAt)}`,
        baseAmount: campaign.baseAmount,
        discountOrCreditLabel: "Pro Partner Boost Discount",
        discountOrCreditAmount: campaign.discountAmount,
        taxableAmount: campaign.taxableAmount,
        taxRate: campaign.taxRate,
        cgstAmount: campaign.cgstAmount,
        sgstAmount: campaign.sgstAmount,
        igstAmount: campaign.igstAmount,
        grandTotal: campaign.grandTotal,
        isInterstate: campaign.isInterstate,
      });

      return new NextResponse(Buffer.from(pdfBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${invoiceNumber}.pdf"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const sub = await BusinessSubscription.findById(id).lean();
    if (!sub || sub.paymentStatus === "unpaid") {
      return fail("Paid subscription invoice not found.", 404);
    }

    const business = await Business.findById(sub.businessId)
      .select("name ownerId contactEmail contactPhone address kyc.gstNumber")
      .lean();
    if (!business) return fail("Business not found.", 404);
    if (!isAdmin && business.ownerId.toString() !== session.userId) {
      return fail("Unauthorized access to this invoice.", 403);
    }

    const invoiceNumber =
      sub.platformInvoiceNumber || `INV-${sub.subscriptionNumber}`;

    const pdfBytes = await generateGrowthInvoicePdfBuffer({
      kind: "business_subscription",
      invoiceNumber,
      referenceNumber: sub.subscriptionNumber,
      sacCode: sub.sacCode || SAC_SAAS_SUBSCRIPTION,
      issuedAt: sub.paidAt || sub.createdAt,
      paymentId: sub.razorpayPaymentId || "Settled",
      paymentMethod: sub.paymentMethod || "online",
      business: {
        name: business.name,
        contactEmail: business.contactEmail,
        contactPhone: business.contactPhone || "",
        gstNumber: business.kyc?.gstNumber || "",
        addressLine: [
          business.address?.line1,
          business.address?.line2,
          business.address?.city,
          business.address?.state,
          business.address?.pincode,
        ]
          .filter(Boolean)
          .join(", "),
        state: business.address?.state || "",
      },
      lineDescription: `${sub.planName} Subscription (${
        sub.billingCycle === "annual" ? "Annual" : "Monthly"
      } Plan)`,
      periodSummary: `Valid From: ${fmtDate(sub.currentPeriodStart)} to ${fmtDate(sub.currentPeriodEnd)}`,
      baseAmount: sub.baseAmount,
      discountOrCreditLabel: "Mid-Cycle Upgrade Proration Credit",
      discountOrCreditAmount: sub.prorationCredit,
      taxableAmount: sub.taxableAmount,
      taxRate: sub.taxRate,
      cgstAmount: sub.cgstAmount,
      sgstAmount: sub.sgstAmount,
      igstAmount: sub.igstAmount,
      grandTotal: sub.grandTotal,
      isInterstate: sub.isInterstate,
    });

    return new NextResponse(Buffer.from(pdfBytes), {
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
