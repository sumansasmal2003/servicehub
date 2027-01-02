import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-guard";
import { recordAuditLog } from "@/lib/audit";
import {
  buildCommissionExcelBuffer,
  buildCommissionStatementCsv,
  buildGstr1ExcelBuffer,
  generateBusinessGstr1Report,
  generateMonthlyCommissionStatement,
} from "@/lib/gst-export";
import { fail, handleApiError } from "@/lib/api-response";
import { CommissionInvoiceDispatch } from "@/models/CommissionInvoiceDispatch";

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

    // Fetch monthly commission invoice dispatch logs for UI status badges
    const dispatchDocs = await CommissionInvoiceDispatch.find({
      month: statement.month,
      ...(businessIdParam ? { businessId: businessIdParam } : {}),
    })
      .select(
        "businessId invoiceNumber recipientEmail status sentAt errorMessage triggeredBy"
      )
      .lean();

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
        data: { statement, dispatchesByBusiness },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
