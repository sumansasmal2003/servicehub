import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { unstable_rethrow } from "next/navigation";

export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function isNextInternalBailout(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const digest = (error as { digest?: unknown }).digest;
  return (
    digest === "HANGING_PROMISE_REJECTION" ||
    digest === "DYNAMIC_SERVER_USAGE" ||
    digest === "NEXT_PRERENDER_INTERRUPTED"
  );
}

export function fail(
  message: string,
  status = 400,
  errors?: Record<string, string[]> | Record<string, unknown> | unknown
) {
  return NextResponse.json(
    { success: false, message, ...(errors ? { errors } : {}) },
    { status }
  );
}

export function handleApiError(error: unknown) {
  unstable_rethrow(error);
  if (isNextInternalBailout(error)) {
    throw error;
  }
  if (error instanceof ZodError) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of error.issues) {
      const key = issue.path.join(".") || "root";
      if (!fieldErrors[key]) fieldErrors[key] = [];
      fieldErrors[key].push(issue.message);
    }
    return fail("Validation failed.", 422, fieldErrors);
  }

  const err = error as {
    code?: number;
    name?: string;
    keyValue?: Record<string, unknown>;
    message?: string;
  };

  if (err?.code === 11000) {
    const keys = Object.keys(err.keyValue ?? {});
    if (keys.includes("portal")) {
      const primary = keys.find((k) => k !== "portal") ?? "account";
      const portalName = String(err.keyValue?.portal ?? "this");
      return fail(
        `An account with this ${primary} is already registered in the ${portalName} portal.`,
        409
      );
    }
    const field = keys[0] ?? "field";
    return fail(`A record with this ${field} already exists.`, 409);
  }

  if (err?.name === "CastError") {
    return fail("Invalid identifier format.", 400);
  }

  console.error("[API_ERROR]", error);
  return fail("An unexpected server error occurred.", 500);
}
