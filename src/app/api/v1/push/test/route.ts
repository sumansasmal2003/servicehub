import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { sendWebPushNotifications } from "@/lib/web-push";
import { ok, fail, handleApiError } from "@/lib/api-response";

function resolvePortalFromRole(role?: string) {
  if (role === "business_owner") return { portal: "business", href: "/business" };
  if (role === "technician") return { portal: "technician", href: "/technician" };
  if (role === "delivery_partner") return { portal: "delivery", href: "/delivery" };
  if (role === "super_admin" || role === "admin" || role === "support_admin") {
    return { portal: "admin", href: "/admin" };
  }
  return { portal: "customer", href: "/customer" };
}

export async function POST() {
  try {
    const session = await getSession();
    if (!session) return fail("Authentication required.", 401);

    await connectDB();
    const { portal, href } = resolvePortalFromRole(session.role);

    const result = await sendWebPushNotifications([
      {
        recipientUserId: session.userId,
        portal,
        title: "ServiceHub Push Alerts Active",
        message: `Live browser push notifications are working for ${session.name}.`,
        href,
        category: "test",
      },
    ]);

    if (result.sent === 0) {
      return fail(
        "No active push subscription found for this device. Enable push notifications first.",
        400
      );
    }

    return ok({
      message: `Sent test push to ${result.sent} device${result.sent === 1 ? "" : "s"}.`,
      ...result,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
