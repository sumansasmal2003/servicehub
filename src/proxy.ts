import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE_NAME, verifySessionToken } from "@/lib/jwt";
import { getRoleHomePath } from "@/lib/routes";

const AUTH_ROUTES = ["/login", "/register", "/verify-otp"];

const PORTAL_GUARDS: Array<{
  prefix: string;
  portal: "customer" | "business" | "technician" | "delivery" | "admin";
  allowedRoles: string[];
}> = [
  {
    prefix: "/customer",
    portal: "customer",
    allowedRoles: ["customer"],
  },
  {
    prefix: "/business",
    portal: "business",
    allowedRoles: ["business_owner"],
  },
  {
    prefix: "/technician",
    portal: "technician",
    allowedRoles: ["technician"],
  },
  {
    prefix: "/delivery",
    portal: "delivery",
    allowedRoles: ["delivery_partner"],
  },
  {
    prefix: "/admin",
    portal: "admin",
    allowedRoles: ["admin", "super_admin"],
  },
];

function resolveSafeRedirectForRole(
  nextParam: string | null,
  role: string
): string {
  const fallback = getRoleHomePath(role);
  if (!nextParam || !nextParam.startsWith("/") || nextParam.startsWith("//")) {
    return fallback;
  }

  const nextPathOnly = nextParam.split("?")[0];
  const matchedPortal = PORTAL_GUARDS.find(
    (g) => nextPathOnly === g.prefix || nextPathOnly.startsWith(`${g.prefix}/`)
  );

  if (matchedPortal && matchedPortal.allowedRoles.includes(role)) {
    return nextParam;
  }

  if (
    role === "customer" &&
    (nextPathOnly.startsWith("/store/") ||
      nextPathOnly === "/explore" ||
      nextPathOnly.startsWith("/explore/"))
  ) {
    return nextParam;
  }

  return fallback;
}

export async function proxy(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;

  // 1. Auth pages (/login, /register, /verify-otp): redirect if already logged in
  const isAuthRoute = AUTH_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  );

  if (isAuthRoute) {
    if (!token) return NextResponse.next();

    const session = await verifySessionToken(token);
    if (!session) {
      const response = NextResponse.next();
      response.cookies.delete(AUTH_COOKIE_NAME);
      return response;
    }

    // Allow intentional portal switching via /login?switch=1
    if (searchParams.get("switch") === "1") {
      return NextResponse.next();
    }

    const destination = resolveSafeRedirectForRole(
      searchParams.get("next"),
      session.role
    );
    return NextResponse.redirect(new URL(destination, request.url));
  }

  // 2. Protected portal routes
  const matchedGuard = PORTAL_GUARDS.find(
    (g) => pathname === g.prefix || pathname.startsWith(`${g.prefix}/`)
  );

  if (!matchedGuard) {
    return NextResponse.next();
  }

  if (!token) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("portal", matchedGuard.portal);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  const session = await verifySessionToken(token);

  if (!session) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("portal", matchedGuard.portal);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    const response = NextResponse.redirect(loginUrl);
    response.cookies.delete(AUTH_COOKIE_NAME);
    return response;
  }

  if (!matchedGuard.allowedRoles.includes(session.role)) {
    const homePath = getRoleHomePath(session.role);
    return NextResponse.redirect(new URL(homePath, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/login",
    "/register",
    "/verify-otp",
    "/customer/:path*",
    "/business/:path*",
    "/technician/:path*",
    "/delivery/:path*",
    "/admin/:path*",
  ],
};
