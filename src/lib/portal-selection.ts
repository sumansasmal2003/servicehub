import { SignJWT, jwtVerify } from "jose";
import { getPortalForRole, getPortalLabel } from "@/lib/portal";
import { getRoleHomePath } from "@/lib/routes";
import { Business } from "@/models/Business";
import { DeliveryPartnerProfile } from "@/models/DeliveryPartnerProfile";
import type { AdminPermission, UserRole } from "@/lib/jwt";

export type PortalKey =
  | "customer"
  | "business"
  | "technician"
  | "delivery"
  | "admin";

export interface LoginCandidateUser {
  _id: { toString(): string };
  name: string;
  email: string;
  portal?: PortalKey;
  role: UserRole;
  status: string;
  isEmailVerified?: boolean;
  permissions?: AdminPermission[];
}

export interface PortalChoiceOption {
  userId: string;
  portal: PortalKey;
  portalLabel: string;
  role: UserRole;
  name: string;
  redirectTo: string;
}

interface SelectionTokenPayload {
  purpose: "portal_select";
  email: string;
  allowedUserIds: string[];
}

function getSecretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("JWT_SECRET must be set and at least 16 characters long.");
  }
  return new TextEncoder().encode(secret);
}

export async function signPortalSelectionToken(params: {
  email: string;
  allowedUserIds: string[];
}): Promise<string> {
  return new SignJWT({
    purpose: "portal_select",
    email: params.email.toLowerCase(),
    allowedUserIds: params.allowedUserIds,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(getSecretKey());
}

export async function verifyPortalSelectionToken(
  token: string
): Promise<SelectionTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (
      payload.purpose !== "portal_select" ||
      typeof payload.email !== "string" ||
      !Array.isArray(payload.allowedUserIds)
    ) {
      return null;
    }

    return {
      purpose: "portal_select",
      email: payload.email,
      allowedUserIds: payload.allowedUserIds.map(String),
    };
  } catch {
    return null;
  }
}

export async function computePostLoginRedirect(
  user: Pick<LoginCandidateUser, "_id" | "role">
): Promise<string> {
  if (user.role === "business_owner") {
    const bizCount = await Business.countDocuments({
      ownerId: user._id.toString(),
    });
    return bizCount > 0 ? "/business" : "/business/new";
  }
  return getRoleHomePath(user.role);
}

export async function checkLoginAccountEligibility(
  user: LoginCandidateUser,
  options?: { allowUnverifiedEmail?: boolean }
): Promise<{ eligible: true } | { eligible: false; reason: string }> {
  if (user.status === "suspended") {
    return {
      eligible: false,
      reason:
        "Your account has been suspended. Please contact platform support.",
    };
  }

  if (!options?.allowUnverifiedEmail && !user.isEmailVerified) {
    return {
      eligible: false,
      reason:
        "Please verify your email address before signing in (or use the Email OTP tab).",
    };
  }

  if (user.role === "delivery_partner") {
    const hasApprovedProfile = await DeliveryPartnerProfile.exists({
      userId: user._id.toString(),
      approvalStatus: "approved",
      isActive: true,
    });
    if (!hasApprovedProfile) {
      return {
        eligible: false,
        reason:
          "Your delivery partner application is still awaiting business approval.",
      };
    }
  }

  if (!options?.allowUnverifiedEmail && user.status !== "active") {
    return {
      eligible: false,
      reason: "Your account is not active yet.",
    };
  }

  return { eligible: true };
}

export async function buildPortalChoiceOptions(
  users: LoginCandidateUser[]
): Promise<PortalChoiceOption[]> {
  const options = await Promise.all(
    users.map(async (u) => {
      const portal = (u.portal || getPortalForRole(u.role)) as PortalKey;
      const redirectTo = await computePostLoginRedirect(u);
      return {
        userId: u._id.toString(),
        portal,
        portalLabel: getPortalLabel(portal),
        role: u.role,
        name: u.name,
        redirectTo,
      };
    })
  );

  const order: PortalKey[] = [
    "customer",
    "business",
    "technician",
    "delivery",
    "admin",
  ];
  return options.sort(
    (a, b) => order.indexOf(a.portal) - order.indexOf(b.portal)
  );
}
