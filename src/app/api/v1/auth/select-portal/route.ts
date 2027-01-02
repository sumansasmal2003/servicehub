import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { createSessionCookie } from "@/lib/auth";
import { getPortalForRole } from "@/lib/portal";
import {
  checkLoginAccountEligibility,
  computePostLoginRedirect,
  verifyPortalSelectionToken,
} from "@/lib/portal-selection";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { User } from "@/models/User";

const selectPortalSchema = z.object({
  selectionToken: z.string().trim().min(10, "Invalid selection session"),
  userId: z.string().trim().min(1, "Select a portal account"),
});

export async function POST(request: Request) {
  try {
    await connectDB();

    const body = await request.json();
    const parsed = selectPortalSchema.parse(body);

    const tokenData = await verifyPortalSelectionToken(parsed.selectionToken);
    if (!tokenData) {
      return fail(
        "Your portal selection session expired. Please sign in again.",
        401
      );
    }

    if (
      !mongoose.Types.ObjectId.isValid(parsed.userId) ||
      !tokenData.allowedUserIds.includes(parsed.userId)
    ) {
      return fail("Invalid portal selection.", 403);
    }

    const user = await User.findOne({
      _id: parsed.userId,
      email: tokenData.email,
    });

    if (!user) {
      return fail("Selected account was not found.", 404);
    }

    const check = await checkLoginAccountEligibility(user);
    if (!check.eligible) {
      return fail(check.reason, 403);
    }

    user.lastLoginAt = new Date();
    await user.save();

    await createSessionCookie({
      userId: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
      permissions: user.permissions ?? [],
      linkedUserIds: tokenData.allowedUserIds,
    });


    const redirectTo = await computePostLoginRedirect(user);
    const portal = user.portal || getPortalForRole(user.role);

    return ok({
      message: "Signed in successfully.",
      redirectTo,
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        portal,
        role: user.role,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
