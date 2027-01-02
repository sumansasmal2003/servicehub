import { randomBytes } from "crypto";
import { round2 } from "@/lib/billing-math";
import { generateGrowthInvoicePdfBuffer } from "@/lib/growth-invoice-pdf";
import { sendEmail } from "@/lib/mailer";
import {
  SAC_SAAS_SUBSCRIPTION,
  SAC_SPONSORED_ADS,
  SUBSCRIPTION_GRACE_DAYS,
  syncBusinessSubscriptionSnapshot,
} from "@/lib/monetization-service";
import { notifyUsers, type NotifyPayload } from "@/lib/notifications";
import { Business } from "@/models/Business";
import { BusinessSubscription } from "@/models/BusinessSubscription";
import { LedgerEntry } from "@/models/LedgerEntry";
import { SponsoredCampaign } from "@/models/SponsoredCampaign";

const MS_PER_DAY = 86_400_000;

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * MS_PER_DAY);
}

function fmtShortDate(d?: Date | null): string {
  if (!d) return "-";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function buildBusinessAddressLine(address?: {
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
}): string {
  if (!address) return "";
  return [
    address.line1,
    address.line2,
    address.city,
    address.state,
    address.pincode,
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * Idempotently activates a paid Sponsored Listing campaign, posts a platform-revenue
 * LedgerEntry (without crediting Business.walletBalance), and emails the B2B GST PDF.
 */
export async function activateSponsoredCampaign(params: {
  campaignId: string;
  gatewayPaymentId: string;
  paymentMethod?: string;
}) {
  const campaign = await SponsoredCampaign.findById(params.campaignId);
  if (!campaign) {
    return { ok: false as const, reason: "Sponsored campaign not found." };
  }

  // Idempotent guard: already paid & activated
  if (
    campaign.paymentStatus === "paid" &&
    campaign.status !== "pending_payment"
  ) {
    return {
      ok: true as const,
      alreadyActive: true,
      campaignNumber: campaign.campaignNumber,
    };
  }

  const now = new Date();
  const dateTag = now.toISOString().slice(2, 10).replace(/-/g, "");

  // If this listing already has an active boost, queue this boost right after its endsAt
  const existingActive = await SponsoredCampaign.findOne({
    _id: { $ne: campaign._id },
    businessId: campaign.businessId,
    targetType: campaign.targetType,
    targetId: campaign.targetId,
    status: { $in: ["active", "paused"] },
    endsAt: { $gt: now },
  })
    .sort({ endsAt: -1 })
    .select("endsAt")
    .lean();

  const startsAt =
    existingActive?.endsAt && existingActive.endsAt.getTime() > now.getTime()
      ? existingActive.endsAt
      : now;
  const endsAt = addDays(startsAt, campaign.durationDays);

  if (!campaign.platformInvoiceNumber) {
    campaign.platformInvoiceNumber = `INV-AD-${dateTag}-${randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;
  }

  campaign.status = "active";
  campaign.paymentStatus = "paid";
  campaign.razorpayPaymentId = params.gatewayPaymentId;
  campaign.paymentMethod = params.paymentMethod || "online";
  campaign.paidAt = now;
  campaign.startsAt = startsAt;
  campaign.endsAt = endsAt;
  await campaign.save();

  const business = await Business.findById(campaign.businessId)
    .select("name ownerId contactEmail contactPhone address kyc.gstNumber")
    .lean();

  // Post idempotent LedgerEntry (business debit -> platform ad revenue; walletBalance untouched)
  const grandTotal = round2(campaign.grandTotal);
  const ledgerKey = `sponsored_campaign:${campaign._id.toString()}`;
  await LedgerEntry.updateOne(
    { idempotencyKey: ledgerKey },
    {
      $setOnInsert: {
        idempotencyKey: ledgerKey,
        entryNumber: `LED-AD-${dateTag}-${randomBytes(2)
          .toString("hex")
          .toUpperCase()}`,
        entityType: "business",
        entityId: campaign.businessId,
        entityName: business?.name || "Business Partner",
        userId: business?.ownerId ?? campaign.ownerUserId,
        businessId: campaign.businessId,
        businessName: business?.name || "Business Partner",
        direction: "debit",
        category: "sponsored_ad_spend",
        status: "posted",
        grossAmount: grandTotal,
        platformFee: grandTotal,
        deliveryDeduction: 0,
        netAmount: grandTotal,
        sourceType: "sponsored_campaign",
        sourceId: campaign._id,
        referenceNumber: campaign.platformInvoiceNumber,
        title: `Sponsored Boost · ${campaign.targetTitleSnapshot}`.slice(0, 180),
        description: `${campaign.durationDays}-day ${campaign.targetType} boost (${campaign.campaignNumber}) · Razorpay ${params.gatewayPaymentId}`,
        counterpartyName: process.env.PLATFORM_LEGAL_NAME || "ServiceHub Ads",
        paymentMethod: params.paymentMethod || "online",
        occurredAt: now,
      },
    },
    { upsert: true }
  ).catch((err) => console.warn("[SPONSORED_LEDGER_WARN]", err));

  const sideEffects: Promise<unknown>[] = [];

  if (business?.ownerId) {
    sideEffects.push(
      notifyUsers([
        {
          recipientUserId: business.ownerId,
          portal: "business",
          businessId: campaign.businessId,
          category: "invoice",
          title: `Sponsored Boost Live · ${campaign.campaignNumber}`,
          message: `"${campaign.targetTitleSnapshot}" is boosted for ${campaign.durationDays} days (until ${fmtShortDate(endsAt)}). Tax invoice ${campaign.platformInvoiceNumber} emailed.`,
          href: `/business/${campaign.businessId.toString()}/promotions`,
        },
      ])
    );
  }

  if (business?.contactEmail) {
    const pdfTask = generateGrowthInvoicePdfBuffer({
      kind: "sponsored_campaign",
      invoiceNumber: campaign.platformInvoiceNumber,
      referenceNumber: campaign.campaignNumber,
      sacCode: campaign.sacCode || SAC_SPONSORED_ADS,
      issuedAt: now,
      paymentId: params.gatewayPaymentId,
      paymentMethod: params.paymentMethod || "online",
      business: {
        name: business.name,
        contactEmail: business.contactEmail,
        contactPhone: business.contactPhone || "",
        gstNumber: business.kyc?.gstNumber || "",
        addressLine: buildBusinessAddressLine(business.address),
        state: business.address?.state || "",
      },
      lineDescription: `${campaign.durationDays}-Day Sponsored ${
        campaign.targetType === "service" ? "Service" : "Product"
      } Boost: ${campaign.targetTitleSnapshot}`,
      periodSummary: `Active Period: ${fmtShortDate(startsAt)} to ${fmtShortDate(endsAt)} | Pincodes: ${
        campaign.targetPincodes.length > 0
          ? campaign.targetPincodes.slice(0, 6).join(", ")
          : "All Business Pincodes"
      }`,
      baseAmount: campaign.baseAmount,
      discountOrCreditLabel: "Pro Partner Boost Discount",
      discountOrCreditAmount: campaign.discountAmount,
      taxableAmount: campaign.taxableAmount,
      taxRate: campaign.taxRate,
      cgstAmount: campaign.cgstAmount,
      sgstAmount: campaign.sgstAmount,
      igstAmount: campaign.igstAmount,
      grandTotal: campaign.grandTotal,
      isInterstate: campaign.isInterstate,
    })
      .then((pdfBytes) =>
        sendEmail({
          to: business.contactEmail,
          subject: `Sponsored Boost Active: ${campaign.campaignNumber} (${campaign.platformInvoiceNumber})`,
          heading: `Your Sponsored Listing Is Live`,
          bodyHtml: `
            <p>Hi ${business.name},</p>
            <p>Your <strong>${campaign.durationDays}-day Sponsored Boost</strong> for <strong>${campaign.targetTitleSnapshot}</strong> is now active.</p>
            <div style="margin: 16px 0; padding: 14px; background: #f4f4f5; border-left: 4px solid #09090b;">
              <p style="margin: 0 0 6px;"><strong>Campaign #:</strong> ${campaign.campaignNumber}</p>
              <p style="margin: 0 0 6px;"><strong>Active Window:</strong> ${fmtShortDate(startsAt)} – ${fmtShortDate(endsAt)}</p>
              <p style="margin: 0 0 6px;"><strong>Total Paid (incl. GST):</strong> ₹${grandTotal.toLocaleString("en-IN")}</p>
              <p style="margin: 0;"><strong>B2B Tax Invoice:</strong> ${campaign.platformInvoiceNumber}</p>
            </div>
            <p>Your GST tax invoice PDF is attached. Track live impressions, clicks, and CTR anytime in Business Hub → Promotions &amp; Boosts.</p>
          `,
          attachments: [
            {
              filename: `${campaign.platformInvoiceNumber}.pdf`,
              content: pdfBytes,
              contentType: "application/pdf",
            },
          ],
        })
      )
      .catch((err) => console.warn("[SPONSORED_MAIL_WARN]", err));

    sideEffects.push(pdfTask);
  }

  await Promise.allSettled(sideEffects);

  return {
    ok: true as const,
    alreadyActive: false,
    campaignNumber: campaign.campaignNumber,
    invoiceNumber: campaign.platformInvoiceNumber,
  };
}

/**
 * Idempotently activates a paid BusinessSubscription, supersedes prior active/grace records,
 * syncs Business.subscription + commissionOverride, posts LedgerEntry, and emails B2B GST PDF.
 */
export async function activateBusinessSubscription(params: {
  subscriptionId: string;
  gatewayPaymentId: string;
  paymentMethod?: string;
}) {
  const sub = await BusinessSubscription.findById(params.subscriptionId);
  if (!sub) {
    return { ok: false as const, reason: "Business subscription not found." };
  }

  if (sub.paymentStatus === "paid" && sub.status === "active") {
    await syncBusinessSubscriptionSnapshot(sub.businessId);
    return {
      ok: true as const,
      alreadyActive: true,
      subscriptionNumber: sub.subscriptionNumber,
    };
  }

  const now = new Date();
  const dateTag = now.toISOString().slice(2, 10).replace(/-/g, "");

  const previousActive = await BusinessSubscription.findOne({
    _id: { $ne: sub._id },
    businessId: sub.businessId,
    status: { $in: ["active", "grace_period"] },
  })
    .sort({ currentPeriodEnd: -1 })
    .lean();

  // Early renewal of the same tier extends seamlessly from existing currentPeriodEnd
  const isSamePlanEarlyRenewal = Boolean(
    previousActive &&
      previousActive.planCode === sub.planCode &&
      previousActive.currentPeriodEnd &&
      previousActive.currentPeriodEnd.getTime() > now.getTime()
  );

  const periodBaseEnd =
    isSamePlanEarlyRenewal && previousActive?.currentPeriodEnd
      ? previousActive.currentPeriodEnd
      : now;

  const currentPeriodStart = now;
  const currentPeriodEnd = addDays(periodBaseEnd, sub.durationDays);
  const graceEndsAt = addDays(currentPeriodEnd, SUBSCRIPTION_GRACE_DAYS);

  // Supersede any older active/grace subscription so exactly one record is active
  await BusinessSubscription.updateMany(
    {
      _id: { $ne: sub._id },
      businessId: sub.businessId,
      status: { $in: ["active", "grace_period"] },
    },
    { $set: { status: "superseded" } }
  );

  if (!sub.platformInvoiceNumber) {
    sub.platformInvoiceNumber = `INV-SUB-${dateTag}-${randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;
  }

  sub.status = "active";
  sub.paymentStatus = "paid";
  sub.razorpayPaymentId = params.gatewayPaymentId;
  sub.paymentMethod = params.paymentMethod || "online";
  sub.paidAt = now;
  sub.currentPeriodStart = currentPeriodStart;
  sub.currentPeriodEnd = currentPeriodEnd;
  sub.graceEndsAt = graceEndsAt;
  await sub.save();

  const business = await syncBusinessSubscriptionSnapshot(sub.businessId);

  const grandTotal = round2(sub.grandTotal);
  const ledgerKey = `business_subscription:${sub._id.toString()}`;
  await LedgerEntry.updateOne(
    { idempotencyKey: ledgerKey },
    {
      $setOnInsert: {
        idempotencyKey: ledgerKey,
        entryNumber: `LED-SUB-${dateTag}-${randomBytes(2)
          .toString("hex")
          .toUpperCase()}`,
        entityType: "business",
        entityId: sub.businessId,
        entityName: business?.name || "Business Partner",
        userId: business?.ownerId ?? sub.ownerUserId,
        businessId: sub.businessId,
        businessName: business?.name || "Business Partner",
        direction: "debit",
        category: "subscription_plan_spend",
        status: "posted",
        grossAmount: grandTotal,
        platformFee: grandTotal,
        deliveryDeduction: 0,
        netAmount: grandTotal,
        sourceType: "business_subscription",
        sourceId: sub._id,
        referenceNumber: sub.platformInvoiceNumber,
        title: `${sub.planName} Plan (${sub.billingCycle})`.slice(0, 180),
        description: `Subscription ${sub.subscriptionNumber} valid until ${fmtShortDate(currentPeriodEnd)} · Razorpay ${params.gatewayPaymentId}`,
        counterpartyName:
          process.env.PLATFORM_LEGAL_NAME || "ServiceHub Subscriptions",
        paymentMethod: params.paymentMethod || "online",
        occurredAt: now,
      },
    },
    { upsert: true }
  ).catch((err) => console.warn("[SUBSCRIPTION_LEDGER_WARN]", err));

  const sideEffects: Promise<unknown>[] = [];

  if (business?.ownerId) {
    sideEffects.push(
      notifyUsers([
        {
          recipientUserId: business.ownerId,
          portal: "business",
          businessId: sub.businessId,
          category: "invoice",
          title: `${sub.planName} Plan Activated · ${sub.subscriptionNumber}`,
          message: `${
            typeof sub.commissionRateCap === "number"
              ? `Commission capped at ${sub.commissionRateCap}%, `
              : ""
          }Priority Dispatch Analytics & Branded PDFs unlocked until ${fmtShortDate(currentPeriodEnd)}.`,
          href: `/business/${sub.businessId.toString()}/subscription`,
        },
      ])
    );
  }

  if (business?.contactEmail) {
    const pdfTask = generateGrowthInvoicePdfBuffer({
      kind: "business_subscription",
      invoiceNumber: sub.platformInvoiceNumber,
      referenceNumber: sub.subscriptionNumber,
      sacCode: sub.sacCode || SAC_SAAS_SUBSCRIPTION,
      issuedAt: now,
      paymentId: params.gatewayPaymentId,
      paymentMethod: params.paymentMethod || "online",
      business: {
        name: business.name,
        contactEmail: business.contactEmail,
        contactPhone: business.contactPhone || "",
        gstNumber: business.kyc?.gstNumber || "",
        addressLine: buildBusinessAddressLine(business.address),
        state: business.address?.state || "",
      },
      lineDescription: `${sub.planName} Subscription (${
        sub.billingCycle === "annual" ? "Annual" : "Monthly"
      } Plan)`,
      periodSummary: `Valid From: ${fmtShortDate(currentPeriodStart)} to ${fmtShortDate(currentPeriodEnd)} | Commission Cap: ${
        typeof sub.commissionRateCap === "number"
          ? `${sub.commissionRateCap}%`
          : "Standard"
      }`,
      baseAmount: sub.baseAmount,
      discountOrCreditLabel: "Mid-Cycle Upgrade Proration Credit",
      discountOrCreditAmount: sub.prorationCredit,
      taxableAmount: sub.taxableAmount,
      taxRate: sub.taxRate,
      cgstAmount: sub.cgstAmount,
      sgstAmount: sub.sgstAmount,
      igstAmount: sub.igstAmount,
      grandTotal: sub.grandTotal,
      isInterstate: sub.isInterstate,
    })
      .then((pdfBytes) =>
        sendEmail({
          to: business.contactEmail,
          subject: `${sub.planName} Activated: ${sub.platformInvoiceNumber}`,
          heading: `Welcome to ${sub.planName}`,
          bodyHtml: `
            <p>Hi ${business.name},</p>
            <p>Your <strong>${sub.planName} (${sub.billingCycle})</strong> subscription is now active.</p>
            <div style="margin: 16px 0; padding: 14px; background: #f4f4f5; border-left: 4px solid #09090b;">
              <p style="margin: 0 0 6px;"><strong>Subscription #:</strong> ${sub.subscriptionNumber}</p>
              <p style="margin: 0 0 6px;"><strong>Valid Until:</strong> ${fmtShortDate(currentPeriodEnd)}</p>
              <p style="margin: 0 0 6px;"><strong>Platform Commission Cap:</strong> ${
                typeof sub.commissionRateCap === "number"
                  ? `${sub.commissionRateCap}%`
                  : "Standard"
              }</p>
              <p style="margin: 0 0 6px;"><strong>Total Paid (incl. GST):</strong> ₹${grandTotal.toLocaleString("en-IN")}</p>
              <p style="margin: 0;"><strong>B2B Tax Invoice:</strong> ${sub.platformInvoiceNumber}</p>
            </div>
            <p>Your GST tax invoice PDF is attached. Configure your custom PDF branding and view Priority Dispatch Analytics from Business Hub → Pro Plan &amp; Branding.</p>
          `,
          attachments: [
            {
              filename: `${sub.platformInvoiceNumber}.pdf`,
              content: pdfBytes,
              contentType: "application/pdf",
            },
          ],
        })
      )
      .catch((err) => console.warn("[SUBSCRIPTION_MAIL_WARN]", err));

    sideEffects.push(pdfTask);
  }

  await Promise.allSettled(sideEffects);

  return {
    ok: true as const,
    alreadyActive: false,
    subscriptionNumber: sub.subscriptionNumber,
    invoiceNumber: sub.platformInvoiceNumber,
  };
}

/**
 * Daily/hourly lifecycle sweep for Sponsored Campaigns & Business Subscriptions:
 * 1. Expires ended campaigns and sends T-2d expiry reminders.
 * 2. Sends T-7 / T-3 / T-1 subscription renewal reminders.
 * 3. Moves lapsed subscriptions to 3-day grace_period, then expires & reverts commissionOverride.
 * 4. Cancels abandoned pending_payment drafts older than 48 hours.
 */
export async function runMonetizationLifecycleSweep() {
  const now = new Date();
  const in2Days = addDays(now, 2);
  const staleCutoff = new Date(now.getTime() - 48 * 60 * 60 * 1000);

  let expiredCampaigns = 0;
  let campaignRemindersSent = 0;
  let subscriptionRemindersSent = 0;
  let movedToGrace = 0;
  let expiredSubscriptions = 0;
  let cleanedPending = 0;

  // 1. Expire finished Sponsored Campaigns
  const finishedCampaigns = await SponsoredCampaign.find({
    status: { $in: ["active", "paused"] },
    endsAt: { $ne: null, $lte: now },
  })
    .select("_id campaignNumber businessId ownerUserId targetTitleSnapshot totals")
    .limit(200)
    .lean();

  if (finishedCampaigns.length > 0) {
    await SponsoredCampaign.updateMany(
      { _id: { $in: finishedCampaigns.map((c) => c._id) } },
      { $set: { status: "expired" } }
    );
    expiredCampaigns = finishedCampaigns.length;

    const alerts: NotifyPayload[] = finishedCampaigns.map((c) => ({
      recipientUserId: c.ownerUserId,
      portal: "business",
      businessId: c.businessId,
      category: "system",
      title: `Boost Completed · ${c.campaignNumber}`,
      message: `Your boost for "${c.targetTitleSnapshot}" ended (${c.totals?.impressions || 0} views, ${c.totals?.clicks || 0} clicks). Relaunch anytime to stay pinned.`,
      href: `/business/${c.businessId.toString()}/promotions`,
    }));
    await notifyUsers(alerts).catch(() => {});
  }

  // 2. T-2d Campaign Expiry Reminders
  const expiringSoonCampaigns = await SponsoredCampaign.find({
    status: "active",
    expiryReminderSent: { $ne: true },
    endsAt: { $gt: now, $lte: in2Days },
  })
    .select("_id campaignNumber businessId ownerUserId targetTitleSnapshot endsAt")
    .limit(100)
    .lean();

  if (expiringSoonCampaigns.length > 0) {
    await SponsoredCampaign.updateMany(
      { _id: { $in: expiringSoonCampaigns.map((c) => c._id) } },
      { $set: { expiryReminderSent: true } }
    );
    campaignRemindersSent = expiringSoonCampaigns.length;

    await notifyUsers(
      expiringSoonCampaigns.map((c) => ({
        recipientUserId: c.ownerUserId,
        portal: "business" as const,
        businessId: c.businessId,
        category: "system" as const,
        title: `Boost Ending Soon · ${c.campaignNumber}`,
        message: `"${c.targetTitleSnapshot}" boost ends on ${fmtShortDate(c.endsAt)}. Extend now to avoid dropping out of top search slots.`,
        href: `/business/${c.businessId.toString()}/promotions`,
      }))
    ).catch(() => {});
  }

  // 3. Subscription Renewal Reminders (T-7, T-3, T-1)
  const activeSubs = await BusinessSubscription.find({
    status: "active",
    currentPeriodEnd: { $gt: now, $lte: addDays(now, 7) },
  }).limit(200);

  for (const sub of activeSubs) {
    if (!sub.currentPeriodEnd) continue;
    const daysLeft = Math.ceil(
      (sub.currentPeriodEnd.getTime() - now.getTime()) / MS_PER_DAY
    );

    let bucket: "d7" | "d3" | "d1" | null = null;
    if (daysLeft <= 1 && !sub.remindersSent?.d1) bucket = "d1";
    else if (daysLeft <= 3 && !sub.remindersSent?.d3) bucket = "d3";
    else if (daysLeft <= 7 && !sub.remindersSent?.d7) bucket = "d7";

    if (!bucket) continue;

    sub.remindersSent = {
      d7: Boolean(sub.remindersSent?.d7 || bucket === "d7"),
      d3: Boolean(sub.remindersSent?.d3 || bucket === "d3"),
      d1: Boolean(sub.remindersSent?.d1 || bucket === "d1"),
    };
    await sub.save();
    subscriptionRemindersSent += 1;

    await notifyUsers([
      {
        recipientUserId: sub.ownerUserId,
        portal: "business",
        businessId: sub.businessId,
        category: "invoice",
        title: `${sub.planName} Renews in ${daysLeft} Day${daysLeft === 1 ? "" : "s"}`,
        message: `Renew ${sub.planName} before ${fmtShortDate(sub.currentPeriodEnd)} to keep your reduced commission rate, dispatch analytics, and branded PDFs.`,
        href: `/business/${sub.businessId.toString()}/subscription`,
      },
    ]).catch(() => {});
  }

  // 4. Move Lapsed Active Subscriptions -> 3-Day Grace Period
  const lapsedActive = await BusinessSubscription.find({
    status: "active",
    currentPeriodEnd: { $ne: null, $lte: now },
  }).limit(200);

  for (const sub of lapsedActive) {
    const graceEnd =
      sub.graceEndsAt && sub.graceEndsAt.getTime() > now.getTime()
        ? sub.graceEndsAt
        : addDays(sub.currentPeriodEnd || now, SUBSCRIPTION_GRACE_DAYS);

    sub.status = "grace_period";
    sub.graceEndsAt = graceEnd;
    await sub.save();
    await syncBusinessSubscriptionSnapshot(sub.businessId);
    movedToGrace += 1;

    await notifyUsers([
      {
        recipientUserId: sub.ownerUserId,
        portal: "business",
        businessId: sub.businessId,
        category: "invoice",
        title: `${sub.planName} in ${SUBSCRIPTION_GRACE_DAYS}-Day Grace Period`,
        message: `Your plan expired on ${fmtShortDate(sub.currentPeriodEnd)}. Renew before ${fmtShortDate(graceEnd)} to avoid reverting to standard Starter commission rates.`,
        href: `/business/${sub.businessId.toString()}/subscription`,
      },
    ]).catch(() => {});
  }

  // 5. Expire Subscriptions Past Grace Period -> Revert Business to Starter
  const pastGrace = await BusinessSubscription.find({
    status: "grace_period",
    graceEndsAt: { $ne: null, $lte: now },
  }).limit(200);

  for (const sub of pastGrace) {
    sub.status = "expired";
    await sub.save();
    const updatedBiz = await syncBusinessSubscriptionSnapshot(sub.businessId);
    expiredSubscriptions += 1;

    await notifyUsers([
      {
        recipientUserId: sub.ownerUserId,
        portal: "business",
        businessId: sub.businessId,
        category: "invoice",
        title: `${sub.planName} Expired — Reverted to Starter`,
        message: `Your grace period ended. Standard commission rates now apply to new bookings/orders. Your saved PDF branding is preserved and unlocks immediately upon renewal.`,
        href: `/business/${sub.businessId.toString()}/subscription`,
      },
    ]).catch(() => {});

    if (updatedBiz?.contactEmail) {
      await sendEmail({
        to: updatedBiz.contactEmail,
        subject: `${sub.planName} Subscription Expired (${updatedBiz.name})`,
        heading: `Your ${sub.planName} Plan Has Expired`,
        bodyHtml: `
          <p>Hi ${updatedBiz.name},</p>
          <p>Your ${SUBSCRIPTION_GRACE_DAYS}-day grace period ended and your account has reverted to the <strong>Starter</strong> tier. Your saved PDF branding settings remain safely stored and will re-enable immediately when you renew.</p>
        `,
      }).catch(() => {});
    }
  }

  // 6. Clean Up Abandoned Unpaid Drafts (> 48 hours old)
  const [abandonedCampaigns, abandonedSubs] = await Promise.all([
    SponsoredCampaign.updateMany(
      { status: "pending_payment", createdAt: { $lte: staleCutoff } },
      { $set: { status: "cancelled" } }
    ),
    BusinessSubscription.updateMany(
      { status: "pending_payment", createdAt: { $lte: staleCutoff } },
      { $set: { status: "cancelled" } }
    ),
  ]);
  cleanedPending =
    (abandonedCampaigns.modifiedCount || 0) + (abandonedSubs.modifiedCount || 0);

  return {
    expiredCampaigns,
    campaignRemindersSent,
    subscriptionRemindersSent,
    movedToGrace,
    expiredSubscriptions,
    cleanedPending,
  };
}
