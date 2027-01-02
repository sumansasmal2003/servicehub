import { timingSafeEqual } from "crypto";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { requireAdmin } from "@/lib/admin-guard";
import { recordAuditLog } from "@/lib/audit";
import { round2 } from "@/lib/billing-math";
import { generateMonthlyCommissionStatement } from "@/lib/gst-export";
import { generateCommissionInvoicePdfBuffer } from "@/lib/commission-invoice-pdf";
import { sendEmail } from "@/lib/mailer";
import { notifyUsers, type NotifyPayload } from "@/lib/notifications";
import { fail, handleApiError } from "@/lib/api-response";
import { Business } from "@/models/Business";
import { CommissionInvoiceDispatch } from "@/models/CommissionInvoiceDispatch";

function isValidCronSecret(request: Request): boolean {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) return false;

  const authHeader = request.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return false;

  const provided = authHeader.slice(7).trim();
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;

  return timingSafeEqual(a, b);
}

function getPreviousMonthYyyyMm(now = new Date()): string {
  const prev = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)
  );
  const y = prev.getUTCFullYear();
  const m = String(prev.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function formatInr(amount: number): string {
  return `₹${round2(amount).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

async function executeMonthlyDispatch(request: Request) {
  let triggeredBy: "cron" | "admin" = "cron";
  let adminActor:
    | {
        actor: Parameters<typeof recordAuditLog>[0]["actor"];
        ipAddress: string;
      }
    | null = null;

  if (!isValidCronSecret(request)) {
    const adminGuard = await requireAdmin(request);
    if (!adminGuard.ok) {
      return fail("Unauthorized cron request.", 401);
    }
    triggeredBy = "admin";
    adminActor = {
      actor: adminGuard.actor,
      ipAddress: adminGuard.ipAddress,
    };
  }

  await connectDB();

  const { searchParams } = new URL(request.url);
  const requestedMonth = searchParams.get("month")?.trim() || "";
  const businessIdFilter = searchParams.get("businessId")?.trim() || "";
  const forceResend = searchParams.get("force") === "true";
  const dryRun = searchParams.get("dryRun") === "true";

  if (requestedMonth && !/^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth)) {
    return fail("Invalid month format. Use YYYY-MM.", 400);
  }

  if (businessIdFilter && !mongoose.Types.ObjectId.isValid(businessIdFilter)) {
    return fail("Invalid businessId parameter.", 400);
  }

  const targetMonth = requestedMonth || getPreviousMonthYyyyMm();

  // 1. Aggregate monthly commission data once across all eligible businesses
  const statement = await generateMonthlyCommissionStatement({
    month: targetMonth,
    businessId: businessIdFilter || undefined,
  });

  const billableSummaries = statement.byBusiness.filter(
    (b) => b.platformCommission > 0
  );

  if (billableSummaries.length === 0) {
    return NextResponse.json(
      {
        success: true,
        data: {
          month: statement.month,
          periodLabel: statement.periodLabel,
          dryRun,
          eligible: 0,
          sent: 0,
          skippedAlreadySent: 0,
          skippedNoEmail: 0,
          failed: 0,
          results: [],
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const candidateBizIds = billableSummaries.map(
    (b) => new mongoose.Types.ObjectId(b.businessId)
  );

  const [activeBusinesses, priorDispatches] = await Promise.all([
    Business.find({
      _id: { $in: candidateBizIds },
      isActive: true,
      "kyc.status": "approved",
    })
      .select("_id name ownerId contactEmail address")
      .lean(),
    CommissionInvoiceDispatch.find({
      month: statement.month,
      businessId: { $in: candidateBizIds },
      status: "sent",
    })
      .select("businessId invoiceNumber sentAt")
      .lean(),
  ]);

  const activeBizMap = new Map(
    activeBusinesses.map((b) => [b._id.toString(), b])
  );
  const alreadySentSet = new Set(
    priorDispatches.map((d) => d.businessId.toString())
  );

  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
  ).replace(/\/+$/, "");

  let sent = 0;
  let skippedAlreadySent = 0;
  let skippedNoEmail = 0;
  let skippedInactive = 0;
  let failed = 0;

  const alerts: NotifyPayload[] = [];
  const results: Array<{
    businessId: string;
    businessName: string;
    email: string;
    invoiceNumber?: string;
    grandTotal?: number;
    status: "sent" | "dry_run" | "skipped_already_sent" | "skipped_no_email" | "skipped_inactive" | "failed";
    error?: string;
  }> = [];

  // Process sequentially to respect SMTP rate limits and keep memory low
  for (const bizSummary of billableSummaries) {
    const biz = activeBizMap.get(bizSummary.businessId);
    if (!biz) {
      skippedInactive += 1;
      results.push({
        businessId: bizSummary.businessId,
        businessName: bizSummary.businessName,
        email: "",
        status: "skipped_inactive",
      });
      continue;
    }

    const recipientEmail = (biz.contactEmail || "").trim().toLowerCase();
    if (!recipientEmail) {
      skippedNoEmail += 1;
      results.push({
        businessId: bizSummary.businessId,
        businessName: bizSummary.businessName,
        email: "",
        status: "skipped_no_email",
      });
      continue;
    }

    if (!forceResend && alreadySentSet.has(bizSummary.businessId)) {
      skippedAlreadySent += 1;
      results.push({
        businessId: bizSummary.businessId,
        businessName: bizSummary.businessName,
        email: recipientEmail,
        status: "skipped_already_sent",
      });
      continue;
    }

    const addr = biz.address;
    const addressLine = [addr?.line1, addr?.city, addr?.state, addr?.pincode]
      .filter(Boolean)
      .join(", ");

    if (dryRun) {
      results.push({
        businessId: bizSummary.businessId,
        businessName: bizSummary.businessName,
        email: recipientEmail,
        grandTotal: round2(
          bizSummary.platformCommission + bizSummary.gstOnCommission
        ),
        status: "dry_run",
      });
      continue;
    }

    try {
      const { bytes, invoiceNumber, grandTotal } =
        await generateCommissionInvoicePdfBuffer({
          month: statement.month,
          periodLabel: statement.periodLabel,
          businessSummary: bizSummary,
          businessAddressLine: addressLine,
        });

      const taxReportsUrl = `${appUrl}/business/${bizSummary.businessId}/tax-reports`;

      await sendEmail({
        to: recipientEmail,
        subject: `Monthly Commission Tax Invoice (${invoiceNumber}) — ${statement.periodLabel}`,
        heading: `Platform Commission Tax Invoice · ${statement.periodLabel}`,
        bodyHtml: `
          <p>Hi ${biz.name},</p>
          <p>Attached is your monthly GST Tax Invoice (<strong>SAC 998599</strong>) for marketplace facilitation &amp; commission fees for <strong>${statement.periodLabel}</strong>.</p>
          <div style="margin: 16px 0; padding: 14px; background: #f5f6f2; border-left: 4px solid #09090b;">
            <p style="margin: 0 0 6px;"><strong>Invoice Number:</strong> ${invoiceNumber}</p>
            <p style="margin: 0 0 6px;"><strong>Taxable Commission:</strong> ${formatInr(bizSummary.platformCommission)}</p>
            <p style="margin: 0 0 6px;"><strong>GST @ 18% (ITC Eligible):</strong> ${formatInr(bizSummary.gstOnCommission)}</p>
            <p style="margin: 0 0 6px;"><strong>Total Invoice Value:</strong> ${formatInr(grandTotal)} (Settled via payouts)</p>
            <p style="margin: 0;"><strong>Indicative Sec 52 TCS (0.5%):</strong> ${formatInr(bizSummary.ecomTcsAmount)}</p>
          </div>
          <p>You can download your full GSTR-1 Excel workbook and transaction ledger anytime from your <a href="${taxReportsUrl}">Tax &amp; GST Console</a>.</p>
        `,
        attachments: [
          {
            filename: `${invoiceNumber}.pdf`,
            content: Buffer.from(bytes),
            contentType: "application/pdf",
          },
        ],
      });

      await CommissionInvoiceDispatch.findOneAndUpdate(
        { businessId: biz._id, month: statement.month },
        {
          $set: {
            invoiceNumber,
            recipientEmail,
            taxableCommission: bizSummary.platformCommission,
            gstAmount: bizSummary.gstOnCommission,
            grandTotal,
            ecomTcsAmount: bizSummary.ecomTcsAmount,
            status: "sent",
            sentAt: new Date(),
            errorMessage: "",
            triggeredBy,
          },
        },
        { upsert: true, new: true }
      );

      if (biz.ownerId) {
        alerts.push({
          recipientUserId: biz.ownerId,
          portal: "business",
          businessId: biz._id,
          category: "invoice",
          title: `Commission Tax Invoice ready · ${statement.periodLabel}`,
          message: `Invoice ${invoiceNumber} (${formatInr(grandTotal)}, incl. ${formatInr(bizSummary.gstOnCommission)} ITC GST) has been emailed to ${recipientEmail}.`,
          href: `/business/${bizSummary.businessId}/tax-reports`,
        });
      }

      sent += 1;
      results.push({
        businessId: bizSummary.businessId,
        businessName: bizSummary.businessName,
        email: recipientEmail,
        invoiceNumber,
        grandTotal,
        status: "sent",
      });
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message.slice(0, 480) : "Unknown email error";
      failed += 1;

      await CommissionInvoiceDispatch.findOneAndUpdate(
        { businessId: biz._id, month: statement.month },
        {
          $set: {
            invoiceNumber: `FAILED-${statement.month}`,
            recipientEmail,
            taxableCommission: bizSummary.platformCommission,
            gstAmount: bizSummary.gstOnCommission,
            grandTotal: round2(
              bizSummary.platformCommission + bizSummary.gstOnCommission
            ),
            ecomTcsAmount: bizSummary.ecomTcsAmount,
            status: "failed",
            errorMessage: errMsg,
            triggeredBy,
          },
        },
        { upsert: true }
      ).catch(() => {});

      results.push({
        businessId: bizSummary.businessId,
        businessName: bizSummary.businessName,
        email: recipientEmail,
        status: "failed",
        error: errMsg,
      });
    }
  }

  if (alerts.length > 0) {
    await notifyUsers(alerts).catch(() => {});
  }

  if (adminActor && !dryRun) {
    await recordAuditLog({
      actor: adminActor.actor,
      action: "MONTHLY_COMMISSION_INVOICES_DISPATCHED",
      targetCollection: "commission_invoice_dispatches",
      targetId: statement.month,
      summary: `Dispatched ${statement.periodLabel} commission ITC invoices: ${sent} sent, ${skippedAlreadySent} skipped, ${failed} failed`,
      changes: {
        month: statement.month,
        sent,
        skippedAlreadySent,
        failed,
        forceResend,
      },
      ipAddress: adminActor.ipAddress,
    }).catch(() => {});
  }

  return NextResponse.json(
    {
      success: true,
      data: {
        month: statement.month,
        periodLabel: statement.periodLabel,
        triggeredBy,
        dryRun,
        eligible: billableSummaries.length,
        sent,
        skippedAlreadySent,
        skippedNoEmail,
        skippedInactive,
        failed,
        results,
      },
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

// Vercel Cron invokes GET; Admin manual trigger can use POST or GET
export async function GET(request: Request) {
  try {
    return await executeMonthlyDispatch(request);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    return await executeMonthlyDispatch(request);
  } catch (error) {
    return handleApiError(error);
  }
}
