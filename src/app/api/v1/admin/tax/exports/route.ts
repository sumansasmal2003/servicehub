import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-guard";
import { recordAuditLog } from "@/lib/audit";
import { round2 } from "@/lib/billing-math";
import {
  buildCommissionExcelBuffer,
  buildCommissionStatementCsv,
  buildGstr1ExcelBuffer,
  generateBusinessGstr1Report,
  generateMonthlyCommissionStatement,
  rowsToCsv,
} from "@/lib/gst-export";
import {
  SAC_SAAS_SUBSCRIPTION,
  SAC_SPONSORED_ADS,
} from "@/lib/monetization-service";
import { fail, handleApiError } from "@/lib/api-response";
import { BusinessSubscription } from "@/models/BusinessSubscription";
import { CommissionInvoiceDispatch } from "@/models/CommissionInvoiceDispatch";
import { SponsoredCampaign } from "@/models/SponsoredCampaign";
import "@/models/Business";

function getMonthUtcBounds(yyyyMm: string): { start: Date; end: Date } {
  const [yStr, mStr] = yyyyMm.split("-");
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  return {
    start: new Date(Date.UTC(year, monthIdx, 1, 0, 0, 0, 0)),
    end: new Date(Date.UTC(year, monthIdx + 1, 1, 0, 0, 0, 0)),
  };
}

async function buildMonthlyGrowthTaxSummary(
  month: string,
  businessId?: string
) {
  const { start, end } = getMonthUtcBounds(month);

  const baseFilter: Record<string, unknown> = {
    paymentStatus: "paid",
    paidAt: { $gte: start, $lt: end },
  };
  if (businessId && mongoose.Types.ObjectId.isValid(businessId)) {
    baseFilter.businessId = new mongoose.Types.ObjectId(businessId);
  }

  const [paidCampaigns, paidSubs] = await Promise.all([
    SponsoredCampaign.find(baseFilter)
      .populate("businessId", "name address.city address.state kyc.gstNumber")
      .sort({ paidAt: -1 })
      .lean(),
    BusinessSubscription.find(baseFilter)
      .populate("businessId", "name address.city address.state kyc.gstNumber")
      .sort({ paidAt: -1 })
      .lean(),
  ]);

  let adsTaxable = 0;
  let adsCgst = 0;
  let adsSgst = 0;
  let adsIgst = 0;
  let adsTax = 0;
  let adsGross = 0;

  let subsTaxable = 0;
  let subsCgst = 0;
  let subsSgst = 0;
  let subsIgst = 0;
  let subsTax = 0;
  let subsGross = 0;

  type PopulatedBiz = {
    _id?: { toString(): string };
    name?: string;
    address?: { city?: string; state?: string };
    kyc?: { gstNumber?: string };
  } | null;

  const items: Array<{
    id: string;
    kind: "sponsored_campaign" | "business_subscription";
    invoiceNumber: string;
    referenceNumber: string;
    sacCode: string;
    businessId: string;
    businessName: string;
    businessGstin: string;
    placeOfSupply: string;
    description: string;
    paidAt: string;
    taxableAmount: number;
    cgstAmount: number;
    sgstAmount: number;
    igstAmount: number;
    taxAmount: number;
    grandTotal: number;
  }> = [];

  for (const c of paidCampaigns) {
    const biz = c.businessId as unknown as PopulatedBiz;
    adsTaxable = round2(adsTaxable + Number(c.taxableAmount || 0));
    adsCgst = round2(adsCgst + Number(c.cgstAmount || 0));
    adsSgst = round2(adsSgst + Number(c.sgstAmount || 0));
    adsIgst = round2(adsIgst + Number(c.igstAmount || 0));
    adsTax = round2(adsTax + Number(c.taxAmount || 0));
    adsGross = round2(adsGross + Number(c.grandTotal || 0));

    items.push({
      id: c._id.toString(),
      kind: "sponsored_campaign",
      invoiceNumber: c.platformInvoiceNumber || `INV-${c.campaignNumber}`,
      referenceNumber: c.campaignNumber,
      sacCode: c.sacCode || SAC_SPONSORED_ADS,
      businessId: biz?._id?.toString() ?? "",
      businessName: biz?.name || "Business Partner",
      businessGstin: biz?.kyc?.gstNumber || "UNREGISTERED",
      placeOfSupply: biz?.address?.state || "",
      description: `${c.durationDays}d ${c.targetType} boost · ${c.targetTitleSnapshot}`,
      paidAt: new Date(c.paidAt || c.createdAt).toISOString(),
      taxableAmount: round2(Number(c.taxableAmount || 0)),
      cgstAmount: round2(Number(c.cgstAmount || 0)),
      sgstAmount: round2(Number(c.sgstAmount || 0)),
      igstAmount: round2(Number(c.igstAmount || 0)),
      taxAmount: round2(Number(c.taxAmount || 0)),
      grandTotal: round2(Number(c.grandTotal || 0)),
    });
  }

  for (const s of paidSubs) {
    const biz = s.businessId as unknown as PopulatedBiz;
    subsTaxable = round2(subsTaxable + Number(s.taxableAmount || 0));
    subsCgst = round2(subsCgst + Number(s.cgstAmount || 0));
    subsSgst = round2(subsSgst + Number(s.sgstAmount || 0));
    subsIgst = round2(subsIgst + Number(s.igstAmount || 0));
    subsTax = round2(subsTax + Number(s.taxAmount || 0));
    subsGross = round2(subsGross + Number(s.grandTotal || 0));

    items.push({
      id: s._id.toString(),
      kind: "business_subscription",
      invoiceNumber: s.platformInvoiceNumber || `INV-${s.subscriptionNumber}`,
      referenceNumber: s.subscriptionNumber,
      sacCode: s.sacCode || SAC_SAAS_SUBSCRIPTION,
      businessId: biz?._id?.toString() ?? "",
      businessName: biz?.name || "Business Partner",
      businessGstin: biz?.kyc?.gstNumber || "UNREGISTERED",
      placeOfSupply: biz?.address?.state || "",
      description: `${s.planName} (${s.billingCycle})`,
      paidAt: new Date(s.paidAt || s.createdAt).toISOString(),
      taxableAmount: round2(Number(s.taxableAmount || 0)),
      cgstAmount: round2(Number(s.cgstAmount || 0)),
      sgstAmount: round2(Number(s.sgstAmount || 0)),
      igstAmount: round2(Number(s.igstAmount || 0)),
      taxAmount: round2(Number(s.taxAmount || 0)),
      grandTotal: round2(Number(s.grandTotal || 0)),
    });
  }

  items.sort(
    (a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime()
  );

  return {
    adsCount: paidCampaigns.length,
    adsTaxable,
    adsCgst,
    adsSgst,
    adsIgst,
    adsTax,
    adsGross,
    subsCount: paidSubs.length,
    subsTaxable,
    subsCgst,
    subsSgst,
    subsIgst,
    subsTax,
    subsGross,
    totalGrowthTaxable: round2(adsTaxable + subsTaxable),
    totalGrowthCgst: round2(adsCgst + subsCgst),
    totalGrowthSgst: round2(adsSgst + subsSgst),
    totalGrowthIgst: round2(adsIgst + subsIgst),
    totalGrowthGst: round2(adsTax + subsTax),
    totalGrowthGross: round2(adsGross + subsGross),
    items,
  };
}

export async function GET(request: Request) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(request.url);
    const monthParam = searchParams.get("month");
    const businessIdParam = (searchParams.get("businessId") || "").trim();
    const format = (searchParams.get("format") || "json").toLowerCase();
    const mode = (searchParams.get("mode") || "businesses").toLowerCase();

    if (businessIdParam && !mongoose.Types.ObjectId.isValid(businessIdParam)) {
      return fail("Invalid business ID filter.", 400);
    }

    // Optional per-business GSTR-1 download from Admin Portal
    if (format === "xlsx" && mode === "gstr1") {
      if (!businessIdParam) {
        return fail("Select a specific business to download its GSTR-1.", 400);
      }
      const gstr1 = await generateBusinessGstr1Report(
        businessIdParam,
        monthParam
      );
      const buf = await buildGstr1ExcelBuffer(gstr1);

      await recordAuditLog({
        actor: guard.actor,
        action: "ADMIN_TAX_EXPORT_DOWNLOADED",
        targetCollection: "businesses",
        targetId: businessIdParam,
        summary: `Exported GSTR-1 (.xlsx) for ${gstr1.business.name} (${gstr1.month})`,
        ipAddress: guard.ipAddress,
      }).catch(() => {});

      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="GSTR1-${gstr1.business.gstin}-${gstr1.month}.xlsx"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const statement = await generateMonthlyCommissionStatement({
      month: monthParam,
      businessId: businessIdParam || undefined,
    });

    if (format === "xlsx") {
      const buf = await buildCommissionExcelBuffer(statement, "ServiceHub");

      await recordAuditLog({
        actor: guard.actor,
        action: "ADMIN_TAX_EXPORT_DOWNLOADED",
        targetCollection: "platform",
        targetId: statement.month,
        summary: `Exported Platform Commission Statement (.xlsx) for ${statement.month}`,
        ipAddress: guard.ipAddress,
      }).catch(() => {});

      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="Platform-Commission-Statement-${statement.month}.xlsx"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (format === "csv") {
      if (mode === "growth") {
        const growthTax = await buildMonthlyGrowthTaxSummary(
          statement.month,
          businessIdParam || undefined
        );

        const csv = rowsToCsv(
          [
            "Invoice Number",
            "Reference",
            "Revenue Stream",
            "SAC Code",
            "Paid Date",
            "Business Name",
            "Business GSTIN",
            "Place of Supply",
            "Description",
            "Taxable Value (INR)",
            "CGST (INR)",
            "SGST (INR)",
            "IGST (INR)",
            "Total GST (INR)",
            "Invoice Total (INR)",
          ],
          growthTax.items.map((item) => [
            item.invoiceNumber,
            item.referenceNumber,
            item.kind === "sponsored_campaign"
              ? "SPONSORED_AD"
              : "PRO_SUBSCRIPTION",
            item.sacCode,
            item.paidAt.slice(0, 10),
            item.businessName,
            item.businessGstin,
            item.placeOfSupply,
            item.description,
            item.taxableAmount,
            item.cgstAmount,
            item.sgstAmount,
            item.igstAmount,
            item.taxAmount,
            item.grandTotal,
          ])
        );

        await recordAuditLog({
          actor: guard.actor,
          action: "ADMIN_TAX_EXPORT_DOWNLOADED",
          targetCollection: "platform",
          targetId: statement.month,
          summary: `Exported B2B Ads & Subscriptions GST CSV (${growthTax.items.length} invoices) for ${statement.month}`,
          ipAddress: guard.ipAddress,
        }).catch(() => {});

        return new NextResponse(csv, {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="B2B-Ads-SaaS-GST-${statement.month}.csv"`,
            "Cache-Control": "no-store",
          },
        });
      }

      const csvMode = mode === "transactions" ? "transactions" : "businesses";
      const csv = buildCommissionStatementCsv(statement, csvMode);

      await recordAuditLog({
        actor: guard.actor,
        action: "ADMIN_TAX_EXPORT_DOWNLOADED",
        targetCollection: "platform",
        targetId: statement.month,
        summary: `Exported Platform Commission ${csvMode} (.csv) for ${statement.month}`,
        ipAddress: guard.ipAddress,
      }).catch(() => {});

      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="Platform-Commission-${csvMode}-${statement.month}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const [dispatchDocs, growthTax] = await Promise.all([
      CommissionInvoiceDispatch.find({
        month: statement.month,
        ...(businessIdParam ? { businessId: businessIdParam } : {}),
      })
        .select(
          "businessId invoiceNumber recipientEmail status sentAt errorMessage triggeredBy"
        )
        .lean(),
      buildMonthlyGrowthTaxSummary(
        statement.month,
        businessIdParam || undefined
      ),
    ]);

    const dispatchesByBusiness: Record<
      string,
      {
        status: "sent" | "failed";
        invoiceNumber: string;
        recipientEmail: string;
        sentAt: string | null;
        errorMessage: string;
        triggeredBy: "cron" | "admin";
      }
    > = {};

    for (const d of dispatchDocs) {
      dispatchesByBusiness[d.businessId.toString()] = {
        status: d.status,
        invoiceNumber: d.invoiceNumber,
        recipientEmail: d.recipientEmail,
        sentAt: d.sentAt ? new Date(d.sentAt).toISOString() : null,
        errorMessage: d.errorMessage || "",
        triggeredBy: d.triggeredBy || "cron",
      };
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          statement,
          dispatchesByBusiness,
          growthTax: {
            ...growthTax,
            combinedPlatformTaxable: round2(
              statement.totals.platformCommission + growthTax.totalGrowthTaxable
            ),
            combinedOutputGst: round2(
              statement.totals.gstOnCommission + growthTax.totalGrowthGst
            ),
          },
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
