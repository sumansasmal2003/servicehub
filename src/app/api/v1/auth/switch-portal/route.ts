import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import {
  clearSessionCookie,
  createSessionCookie,
  getSession,
  verifyPassword,
} from "@/lib/auth";
import { getPortalForRole, getPortalLabel } from "@/lib/portal";
import {
  buildPortalChoiceOptions,
  checkLoginAccountEligibility,
  computePostLoginRedirect,
  signPortalSelectionToken,
  type LoginCandidateUser,
} from "@/lib/portal-selection";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { User } from "@/models/User";

const sameEmailSwitchSchema = z.object({
  mode: z.literal("same_email").optional().default("same_email"),
  targetUserId: z.string().trim().min(1, "Select a destination portal."),
  password: z.string().optional().default(""),
});

const credentialsSwitchSchema = z.object({
  mode: z.literal("credentials"),
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

async function getEligibleSameEmailAccounts(
  email: string,
  includePasswordHash = false
) {
  const query = User.find({ email: email.toLowerCase().trim() });
  if (includePasswordHash) {
    query.select("+passwordHash");
  }
  const allAccounts = await query;

  const eligible: typeof allAccounts = [];
  for (const acc of allAccounts) {
    const check = await checkLoginAccountEligibility(
      acc as unknown as LoginCandidateUser
    );
    if (check.eligible) {
      eligible.push(acc);
    }
  }
  return eligible;
}

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return fail("Authentication required.", 401);
    }

    await connectDB();

    const currentUser = await User.findById(session.userId)
      .select("name email portal role status isEmailVerified permissions")
      .lean();

    if (!currentUser || currentUser.status !== "active") {
      await clearSessionCookie();
      return fail("Session is no longer active.", 401);
    }

    const currentId = currentUser._id.toString();
    const currentPortal =
      currentUser.portal || getPortalForRole(currentUser.role);

    // Always include current account; if email is verified, also surface all eligible sibling portals on this email
    const eligibleAccounts = currentUser.isEmailVerified
      ? await getEligibleSameEmailAccounts(currentUser.email, false)
      : [currentUser];

    const hasCurrent = eligibleAccounts.some(
      (u) => u._id.toString() === currentId
    );
    const accountsToBuild = hasCurrent
      ? eligibleAccounts
      : [currentUser, ...eligibleAccounts];

    const hasVerifiedLinkedList = Array.isArray(session.linkedUserIds);
    const verifiedSet = new Set(
      hasVerifiedLinkedList ? session.linkedUserIds!.map(String) : []
    );

    const options = await buildPortalChoiceOptions(
      accountsToBuild as unknown as LoginCandidateUser[]
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          currentUserId: currentId,
          currentPortal,
          currentPortalLabel: getPortalLabel(currentPortal),
          email: currentUser.email,
          portals: options.map((opt) => ({
            ...opt,
            isCurrent: opt.userId === currentId,
            requiresPassword:
              opt.userId !== currentId &&
              !(
                hasVerifiedLinkedList &&
                verifiedSet.has(currentId) &&
                verifiedSet.has(opt.userId)
              ),
          })),
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return fail("Authentication required.", 401);
    }

    const rawBody = (await request.json()) as Record<string, unknown>;
    await connectDB();

    const currentUser = await User.findById(session.userId).select(
      "+passwordHash"
    );
    if (!currentUser || currentUser.status !== "active") {
      await clearSessionCookie();
      return fail("Your current session is no longer active.", 401);
    }

    // -----------------------------------------------------------------------
    // MODE A: Direct credential login into any account/portal without logout
    // -----------------------------------------------------------------------
    if (rawBody?.mode === "credentials") {
      const parsed = credentialsSwitchSchema.parse(rawBody);
      const normalizedEmail = parsed.email.toLowerCase().trim();

      const candidates = await User.find({ email: normalizedEmail }).select(
        "+passwordHash"
      );

      if (candidates.length === 0) {
        return fail("Invalid email or password.", 401);
      }

      const passwordMatched: typeof candidates = [];
      for (const candidate of candidates) {
        if (await verifyPassword(parsed.password, candidate.passwordHash)) {
          passwordMatched.push(candidate);
        }
      }

      if (passwordMatched.length === 0) {
        return fail("Invalid email or password.", 401);
      }

      const eligible: typeof candidates = [];
      let firstIneligibleReason = "";

      for (const candidate of passwordMatched) {
        const check = await checkLoginAccountEligibility(
          candidate as unknown as LoginCandidateUser
        );
        if (check.eligible) {
          eligible.push(candidate);
        } else if (!firstIneligibleReason) {
          firstIneligibleReason = check.reason;
        }
      }

      if (eligible.length === 0) {
        return fail(
          firstIneligibleReason || "This account is not eligible to sign in.",
          403
        );
      }

      // Multiple portals match the entered credentials -> let user pick inside dropdown
      if (eligible.length > 1) {
        const [choices, selectionToken] = await Promise.all([
          buildPortalChoiceOptions(
            eligible as unknown as LoginCandidateUser[]
          ),
          signPortalSelectionToken({
            email: normalizedEmail,
            allowedUserIds: eligible.map((u) => u._id.toString()),
          }),
        ]);

        return ok({
          switched: false,
          requiresPortalSelection: true,
          selectionToken,
          email: normalizedEmail,
          portals: choices,
        });
      }

      // Single matching portal -> rotate session cookie immediately
      const targetUser = eligible[0];
      const targetId = targetUser._id.toString();

      targetUser.lastLoginAt = new Date();
      await targetUser.save();

      await createSessionCookie({
        userId: targetId,
        email: targetUser.email,
        name: targetUser.name,
        role: targetUser.role,
        permissions: targetUser.permissions ?? [],
        linkedUserIds: [targetId],
      });

      const portal = targetUser.portal || getPortalForRole(targetUser.role);
      const redirectTo = await computePostLoginRedirect(targetUser);

      return ok({
        switched: true,
        requiresPortalSelection: false,
        message: `Switched to ${getPortalLabel(portal)}.`,
        redirectTo,
        portal,
        portalLabel: getPortalLabel(portal),
      });
    }

    // -----------------------------------------------------------------------
    // MODE B: Same-email portal switch (1-click if linked, or password step-up)
    // -----------------------------------------------------------------------
    const parsed = sameEmailSwitchSchema.parse(rawBody);
    if (!mongoose.Types.ObjectId.isValid(parsed.targetUserId)) {
      return fail("Invalid destination portal.", 400);
    }

    if (!currentUser.isEmailVerified) {
      return fail("Verify your email address before switching portals.", 403);
    }

    const currentId = currentUser._id.toString();

    if (parsed.targetUserId === currentId) {
      const redirectTo = await computePostLoginRedirect(currentUser);
      return ok({
        switched: true,
        message: "Already signed in to this portal.",
        redirectTo,
        portal: currentUser.portal || getPortalForRole(currentUser.role),
      });
    }

    const targetUser = await User.findOne({
      _id: parsed.targetUserId,
      email: currentUser.email.toLowerCase().trim(),
    }).select("+passwordHash");

    if (!targetUser) {
      return fail(
        "Destination portal account not found for your credentials.",
        404
      );
    }

    const eligibility = await checkLoginAccountEligibility(
      targetUser as unknown as LoginCandidateUser
    );
    if (!eligibility.eligible) {
      return fail(eligibility.reason, 403);
    }

    const targetId = targetUser._id.toString();
    const hasVerifiedLinkedList = Array.isArray(session.linkedUserIds);
    const isPreVerified =
      hasVerifiedLinkedList &&
      session.linkedUserIds!.includes(currentId) &&
      session.linkedUserIds!.includes(targetId);

    let nextLinkedUserIds: string[] = [];

    if (isPreVerified) {
      const eligibleAccounts = await getEligibleSameEmailAccounts(
        currentUser.email,
        false
      );
      const eligibleIdSet = new Set(
        eligibleAccounts.map((u) => u._id.toString())
      );
      nextLinkedUserIds = session.linkedUserIds!.filter((id) =>
        eligibleIdSet.has(id)
      );
      if (!nextLinkedUserIds.includes(targetId)) {
        nextLinkedUserIds.push(targetId);
      }
    } else {
      if (!parsed.password) {
        return fail(
          "Please verify your password to switch to this portal.",
          403,
          { requiresPassword: true }
        );
      }

      const targetMatches = await verifyPassword(
        parsed.password,
        targetUser.passwordHash
      );
      if (!targetMatches) {
        return fail("Incorrect password for the selected portal.", 401, {
          requiresPassword: true,
        });
      }

      // Only link same-email portals whose password matches this newly verified password
      const eligibleWithHashes = await getEligibleSameEmailAccounts(
        currentUser.email,
        true
      );
      const matchedIds: string[] = [];
      for (const acc of eligibleWithHashes) {
        if (acc._id.toString() === targetId) {
          matchedIds.push(targetId);
          continue;
        }
        if (await verifyPassword(parsed.password, acc.passwordHash)) {
          matchedIds.push(acc._id.toString());
        }
      }
      nextLinkedUserIds = matchedIds;
    }

    targetUser.lastLoginAt = new Date();
    await targetUser.save();

    await createSessionCookie({
      userId: targetId,
      email: targetUser.email,
      name: targetUser.name,
      role: targetUser.role,
      permissions: targetUser.permissions ?? [],
      linkedUserIds: nextLinkedUserIds,
    });

    const portal = targetUser.portal || getPortalForRole(targetUser.role);
    const redirectTo = await computePostLoginRedirect(targetUser);

    return ok({
      switched: true,
      message: `Switched to ${getPortalLabel(portal)}.`,
      redirectTo,
      portal,
      portalLabel: getPortalLabel(portal),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
