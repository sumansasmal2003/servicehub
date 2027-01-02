import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { isBusinessEntitled } from "@/lib/monetization-service";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Business } from "@/models/Business";

const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a 6-digit hex code (e.g. #09090b)");

const brandingUpdateSchema = z.object({
  logoUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (val) => {
        if (!val) return true;
        try {
          const parsed = new URL(val);
          if (parsed.protocol !== "https:") return false;
          const host = parsed.hostname.toLowerCase();
          return (
            host !== "localhost" &&
            host !== "127.0.0.1" &&
            !host.startsWith("10.") &&
            !host.startsWith("192.168.") &&
            !host.startsWith("169.254.")
          );
        } catch {
          return false;
        }
      },
      { message: "Logo URL must be a valid public HTTPS PNG/JPEG URL." }
    )
    .default(""),
  primaryColor: hexColorSchema.default("#09090b"),
  accentColor: hexColorSchema.default("#b3fc00"),
  invoiceTagline: z.string().trim().max(120).optional().default(""),
  signatoryName: z.string().trim().max(80).optional().default(""),
  signatoryTitle: z.string().trim().max(80).optional().default(""),
});

async function resolveAuthorizedBusiness(businessId: string) {
  const session = await getSession();
  if (!session) {
    return { ok: false as const, response: fail("Authentication required.", 401) };
  }
  if (!mongoose.Types.ObjectId.isValid(businessId)) {
    return { ok: false as const, response: fail("Invalid business ID.", 400) };
  }

  await connectDB();
  const business = await Business.findById(businessId);
  if (!business) {
    return { ok: false as const, response: fail("Business not found.", 404) };
  }

  const isAdmin = session.role === "admin" || session.role === "super_admin";
  if (!isAdmin && business.ownerId.toString() !== session.userId) {
    return { ok: false as const, response: fail("Access denied.", 403) };
  }

  return { ok: true as const, session, business };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const { businessId } = await context.params;
    const auth = await resolveAuthorizedBusiness(businessId);
    if (!auth.ok) return auth.response;

    const { business } = auth;
    const unlocked = isBusinessEntitled(business, "brandedPdf");

    return NextResponse.json(
      {
        success: true,
        data: {
          unlocked,
          planCode: business.subscription?.planCode || "starter",
          whiteLabelFooter:
            unlocked && business.subscription?.planCode === "enterprise",
          branding: {
            logoUrl: business.branding?.logoUrl || business.logoUrl || "",
            primaryColor: business.branding?.primaryColor || "#09090b",
            accentColor: business.branding?.accentColor || "#b3fc00",
            invoiceTagline: business.branding?.invoiceTagline || "",
            signatoryName: business.branding?.signatoryName || "",
            signatoryTitle: business.branding?.signatoryTitle || "",
          },
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ businessId: string }> }
) {
  try {
    const { businessId } = await context.params;
    const auth = await resolveAuthorizedBusiness(businessId);
    if (!auth.ok) return auth.response;

    const { business } = auth;
    if (!isBusinessEntitled(business, "brandedPdf")) {
      return fail(
        "Branded PDF invoices & quotations require an active Pro Seller or Enterprise Partner subscription.",
        403,
        { upgradeRequired: true, requiredPlan: "pro" }
      );
    }

    const parsed = brandingUpdateSchema.parse(await request.json());

    business.branding = {
      logoUrl: parsed.logoUrl,
      primaryColor: parsed.primaryColor.toLowerCase(),
      accentColor: parsed.accentColor.toLowerCase(),
      invoiceTagline: parsed.invoiceTagline,
      signatoryName: parsed.signatoryName,
      signatoryTitle: parsed.signatoryTitle,
    };
    await business.save();

    return ok({
      message:
        "PDF branding saved! All newly generated quotations and invoices will use this styling.",
      branding: business.branding,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
