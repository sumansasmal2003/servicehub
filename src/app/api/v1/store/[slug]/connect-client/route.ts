import { requireCustomer } from "@/lib/customer-guard";
import { normalizePhone } from "@/lib/portal";
import { notifyUser } from "@/lib/notifications";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { Business } from "@/models/Business";
import { BusinessCustomer } from "@/models/BusinessCustomer";

function isDuplicateKeyError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: number }).code === 11000
  );
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const guard = await requireCustomer();
    if (!guard.ok) return guard.response;

    const { slug } = await context.params;
    const cleanSlug = (slug || "").trim().toLowerCase();

    const business = await Business.findOne({
      slug: cleanSlug,
      isActive: true,
      "kyc.status": "approved",
    })
      .select("_id name ownerId")
      .lean();

    if (!business) {
      return fail("Business storefront not found.", 404);
    }

    const email = guard.actor.email.trim().toLowerCase();
    const phone = normalizePhone(guard.actor.phone || "");

    const matchConditions: Record<string, unknown>[] = [
      { email },
      { customerUserId: guard.actor.userId },
    ];
    if (phone) matchConditions.push({ phone });

    const existing = await BusinessCustomer.findOne({
      businessId: business._id,
      $or: matchConditions,
    })
      .select("_id tags")
      .lean();

    if (existing) {
      if (!existing.tags?.includes("storefront")) {
        await BusinessCustomer.updateOne(
          { _id: existing._id },
          {
            $addToSet: { tags: "storefront" },
            $set: { customerUserId: guard.actor.userId },
          }
        );
      }

      return ok({
        created: false,
        crmCustomerId: existing._id.toString(),
        message: `Connected to ${business.name}.`,
      });
    }

    try {
      const created = await BusinessCustomer.create({
        businessId: business._id,
        customerUserId: guard.actor.userId,
        name: guard.actor.name,
        email,
        phone,
        source: "marketplace",
        tags: ["storefront", "website-lead"],
      });

      if (business.ownerId) {
        await notifyUser({
          recipientUserId: business.ownerId,
          portal: "business",
          businessId: business._id,
          category: "system",
          title: `New website client · ${guard.actor.name}`,
          message: `${guard.actor.name} (${email}) signed in via your free business website and was added to your Clients list.`,
          href: `/business/${business._id.toString()}/customers`,
        }).catch(() => {});
      }

      return ok(
        {
          created: true,
          crmCustomerId: created._id.toString(),
          message: `Added to ${business.name} client portal.`,
        },
        201
      );
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        const fallback = await BusinessCustomer.findOne({
          businessId: business._id,
          $or: matchConditions,
        })
          .select("_id")
          .lean();

        return ok({
          created: false,
          crmCustomerId: fallback?._id?.toString() ?? "",
          message: `Connected to ${business.name}.`,
        });
      }
      throw err;
    }
  } catch (error) {
    return handleApiError(error);
  }
}
