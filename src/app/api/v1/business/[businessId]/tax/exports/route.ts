import { NextResponse } from "next/server";
import { requireOwnedBusiness } from "@/lib/business-guard";
import {
  buildCommissionExcelBuffer,
  buildCommissionStatementCsv,
  buildGstr1ExcelBuffer,
  buildGstr1SectionCsv,
  generateBusinessGstr1Report,
  generateMonthlyCommissionStatement,
} from "@/lib/gst-export";
import { handleApiError } from "@/lib/api-response";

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
    const format = (searchParams.get("format") || "json").toLowerCase();
    const report = (searchParams.get("report") || "gstr1").toLowerCase();
    const section = (searchParams.get("section") || "b2b").toLowerCase();

    const safeSlug = guard.business.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 32);

    if (format === "xlsx") {
      if (report === "commission") {
        const stmt = await generateMonthlyCommissionStatement({
          month: monthParam,
          businessId: guard.business._id,
        });
        const buf = await buildCommissionExcelBuffer(stmt, guard.business.name);
        return new NextResponse(new Uint8Array(buf), {
          status: 200,
          headers: {
            "Content-Type":
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "Content-Disposition": `attachment; filename="Commission-${safeSlug}-${stmt.month}.xlsx"`,
            "Cache-Control": "no-store",
          },
        });
      }

      const gstr1 = await generateBusinessGstr1Report(
        guard.business._id,
        monthParam
      );
      const buf = await buildGstr1ExcelBuffer(gstr1);
      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="GSTR1-${safeSlug}-${gstr1.month}.xlsx"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (format === "csv") {
      if (section === "commission") {
        const stmt = await generateMonthlyCommissionStatement({
          month: monthParam,
          businessId: guard.business._id,
        });
        const csv = buildCommissionStatementCsv(stmt, "transactions");
        return new NextResponse(csv, {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="Commission-${safeSlug}-${stmt.month}.csv"`,
            "Cache-Control": "no-store",
          },
        });
      }

      const validSection =
        section === "b2cl" ||
        section === "b2cs" ||
        section === "hsn" ||
        section === "docs"
          ? section
          : "b2b";

      const gstr1 = await generateBusinessGstr1Report(
        guard.business._id,
        monthParam
      );
      const csv = buildGstr1SectionCsv(gstr1, validSection);

      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="GSTR1-${validSection.toUpperCase()}-${safeSlug}-${gstr1.month}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    // Default: JSON preview for UI dashboard
    const [gstr1, commission] = await Promise.all([
      generateBusinessGstr1Report(guard.business._id, monthParam),
      generateMonthlyCommissionStatement({
        month: monthParam,
        businessId: guard.business._id,
      }),
    ]);

    return NextResponse.json(
      {
        success: true,
        data: { gstr1, commission },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
