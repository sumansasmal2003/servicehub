import { SignJWT, jwtVerify, type JWTPayload } from "jose";

export type UserRole =
  | "super_admin"
  | "admin"
  | "business_owner"
  | "technician"
  | "delivery_partner"
  | "customer";

export type AdminPermission =
  | "manage_kyc"
  | "manage_sectors"
  | "manage_disputes"
  | "manage_payouts"
  | "manage_moderation";

export interface SessionPayload extends JWTPayload {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  permissions: AdminPermission[];
  linkedUserIds?: string[];
}

export const AUTH_COOKIE_NAME = "fsm_session";

function getSecretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("JWT_SECRET must be set and at least 16 characters long.");
  }
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(
  payload: Omit<SessionPayload, "iat" | "exp">
): Promise<string> {
  const expiresIn = process.env.JWT_EXPIRES_IN || "7d";

  const plainPayload: Record<string, unknown> = {
    userId: String(payload.userId),
    email: String(payload.email),
    name: String(payload.name),
    role: payload.role,
    permissions: Array.isArray(payload.permissions)
      ? (payload.permissions.map(String) as AdminPermission[])
      : [],
  };

  if (Array.isArray(payload.linkedUserIds)) {
    plainPayload.linkedUserIds = Array.from(
      new Set(payload.linkedUserIds.map(String).filter(Boolean))
    );
  }

  return new SignJWT(plainPayload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (!payload.userId || !payload.role) return null;
    return payload as SessionPayload;
  } catch {
    return null;
  }
}
