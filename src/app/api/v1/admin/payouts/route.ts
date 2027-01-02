import { randomBytes } from "crypto";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-guard";
import { recordAuditLog } from "@/lib/audit";
import { round2 } from "@/lib/billing-math";
import { rowsToCsv } from "@/lib/gst-export";
import { sendEmail } from "@/lib/mailer";
import { notifyUsers, type NotifyPayload } from "@/lib/notifications";
import { generatePayoutAdvicePdfBuffer } from "@/lib/payout-advice-pdf";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { PayoutRequest, type IPayoutRequest } from "@/models/PayoutRequest";
import { Booking } from "@/models/Booking";
import { Order } from "@/models/Order";
import { Business } from "@/models/Business";
import { TechnicianProfile } from "@/models/TechnicianProfile";
import { DeliveryPartnerProfile } from "@/models/DeliveryPartnerProfile";
import { Sector } from "@/models/Sector";
import { SponsoredCampaign } from "@/models/SponsoredCampaign";
import { BusinessSubscription } from "@/models/BusinessSubscription";
import "@/models/User";

const batchActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_batch"),
    payoutIds: z
      .array(z.string().trim().min(1))
      .min(1, "Select at least one pending payout request"),
  }),
  z.object({
    action: z.literal("settle_batch"),
    batchCode: z.string().trim().min(4, "Batch code is required"),
    utrPrefix: z
      .string()
      .trim()
      .min(4, "Bank UTR / Batch Reference is required")
      .max(64),
    settlementChannel: z
      .string()
      .trim()
      .max(60)
      .optional()
      .default("NEFT Bulk Batch"),
    adminNotes: z.string().trim().max(500).optional().default(""),
  }),
]);

function getPortalTarget(p: IPayoutRequest): {
  portal: NotifyPayload["portal"];
  href: string;
} {
  if (p.recipientType === "business") {
    return {
      portal: "business",
      href: `/business/${p.businessId.toString()}/payouts`,
    };
  }
  if (p.recipientType === "technician") {
    return { portal: "technician", href: "/technician/payouts" };
  }
  return { portal: "delivery", href: "/delivery/payouts" };
}

async function emailAdvicePdf(payout: IPayoutRequest) {
  if (!payout.recipientEmail) return;
  const pdfBytes = await generatePayoutAdvicePdfBuffer(payout).catch(
    () => null
  );
  if (!pdfBytes) return;

  const netAmt =
    payout.netPayableAmount > 0 ? payout.netPayableAmount : payout.amount;

  await sendEmail({
    to: payout.recipientEmail,
    subject: `Payout Settled: ${payout.payoutNumber} (₹${netAmt.toLocaleString("en-IN")})`,
    heading: `Payout Advice · ${payout.payoutNumber}`,
    bodyHtml: `
      <p>Hi ${payout.recipientName},</p>
      <p>Your payout request <strong>${payout.payoutNumber}</strong> has been settled.</p>
      <div style="margin: 16px 0; padding: 14px; background: #f5f6f2; border-left: 4px solid #09090b;">
        <p style="margin: 0 0 6px;"><strong>Amount Transferred:</strong> ₹${netAmt.toLocaleString("en-IN")}</p>
        ${payout.batchCode ? `<p style="margin: 0 0 6px;"><strong>Settlement Batch:</strong> ${payout.batchCode}</p>` : ""}
        <p style="margin: 0 0 6px;"><strong>Channel:</strong> ${payout.settlementChannel || (payout.method === "upi" ? "UPI" : "NEFT / IMPS")}</p>
        <p style="margin: 0;"><strong>Bank UTR / Ref:</strong> ${payout.transactionReference}</p>
      </div>
      <p>Your official Payout Advice PDF is attached for your records.</p>
    `,
    attachments: [
      {
        filename: `${payout.payoutNumber}-Advice.pdf`,
        content: Buffer.from(pdfBytes),
        contentType: "application/pdf",
      },
    ],
  }).catch(() => {});
}

export async function GET(request: Request) {
  try {
    const guard = await requireAdmin(request, { permission: "manage_payouts" });
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || "all";
    const recipientType = searchParams.get("recipientType") || "all";
    const batchCode = (searchParams.get("batchCode") || "").trim();
    const format = (searchParams.get("format") || "json").toLowerCase();

    const query: Record<string, unknown> = {};
    if (
      status === "pending" ||
      status === "approved" ||
      status === "paid" ||
      status === "rejected"
    ) {
      query.status = status;
    }
    if (
      recipientType === "business" ||
      recipientType === "technician" ||
      recipientType === "delivery_partner"
    ) {
      query.recipientType = recipientType;
    }
    if (batchCode) {
      query.batchCode = batchCode;
    }

    // Bulk NEFT / RazorpayX Bank CSV Export
    if (format === "csv") {
      if (!batchCode && status === "all") {
        query.status = { $in: ["pending", "approved"] };
      }

      const rows = await PayoutRequest.find(query)
        .populate("businessId", "name")
        .populate("requestedByUserId", "phone")
        .sort({ createdAt: 1 })
        .lean();

      const csv = rowsToCsv(
        [
          "Payout Number",
          "Batch Code",
          "Recipient Type",
          "Recipient Name",
          "Business",
          "Method",
          "Account Holder Name",
          "Account Number",
          "IFSC Code",
          "Bank Name",
          "UPI ID",
          "Gross Amount (INR)",
          "TDS (INR)",
          "Net Payable (INR)",
          "Email",
          "Phone",
          "Status",
          "UTR / Reference",
        ],
        rows.map((p) => {
          const biz = p.businessId as unknown as { name?: string } | null;
          const reqUser = p.requestedByUserId as unknown as {
            phone?: string;
          } | null;
          const tds = round2(Number(p.tdsAmount || 0));
          const net =
            p.netPayableAmount && p.netPayableAmount > 0
              ? round2(p.netPayableAmount)
              : round2(Math.max(0, p.amount - tds));

          return [
            p.payoutNumber,
            p.batchCode || "UNBATCHED",
            p.recipientType.toUpperCase(),
            p.recipientName,
            biz?.name || "",
            p.method === "upi" ? "UPI" : "NEFT/IMPS",
            p.payoutDetails?.accountHolderName || p.recipientName,
            p.payoutDetails?.accountNumber || "",
            p.payoutDetails?.ifscCode || "",
            p.payoutDetails?.bankName || "",
            p.payoutDetails?.upiId || "",
            p.amount,
            tds,
            net,
            p.recipientEmail,
            reqUser?.phone || "",
            p.status.toUpperCase(),
            p.transactionReference || "",
          ];
        })
      );

      await recordAuditLog({
        actor: guard.actor,
        action: "ADMIN_PAYOUT_CSV_EXPORTED",
        targetCollection: "payout_requests",
        targetId: batchCode || status,
        summary: `Exported bulk bank payout CSV (${rows.length} rows)`,
        ipAddress: guard.ipAddress,
      }).catch(() => {});

      const tag = batchCode || new Date().toISOString().slice(0, 10);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="Bulk-Payouts-${tag}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const now = new Date();

    const [
      payouts,
      bookingAgg,
      orderAgg,
      bizWalletAgg,
      techWalletAgg,
      deliveryWalletAgg,
      payoutSummaryAgg,
      batchesAgg,
      sectorBookingAgg,
      sectorOrderAgg,
      sectors,
      sponsoredAgg,
      activeSponsoredCount,
      subscriptionAgg,
      activePaidSubs,
    ] = await Promise.all([
      PayoutRequest.find(query)
        .populate("businessId", "name")
        .populate("requestedByUserId", "name email phone")
        .populate("processedBy", "name")
        .sort({ createdAt: -1 })
        .limit(120)
        .lean(),
      Booking.aggregate([
        { $match: { status: "completed" } },
        {
          $group: {
            _id: null,
            gmv: { $sum: "$pricing.totalAmount" },
            commission: { $sum: "$pricing.platformCommissionAmount" },
            count: { $sum: 1 },
          },
        },
      ]),
      Order.aggregate([
        { $match: { fulfillmentStatus: "delivered" } },
        {
          $group: {
            _id: null,
            gmv: { $sum: "$pricing.grandTotal" },
            commission: { $sum: "$pricing.platformCommissionAmount" },
            count: { $sum: 1 },
          },
        },
      ]),
      Business.aggregate([
        { $group: { _id: null, total: { $sum: "$walletBalance" } } },
      ]),
      TechnicianProfile.aggregate([
        { $group: { _id: null, total: { $sum: "$walletBalance" } } },
      ]),
      DeliveryPartnerProfile.aggregate([
        { $group: { _id: null, total: { $sum: "$walletBalance" } } },
      ]),
      PayoutRequest.aggregate([
        {
          $group: {
            _id: "$status",
            total: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
      ]),
      PayoutRequest.aggregate([
        { $match: { batchCode: { $ne: "" } } },
        {
          $group: {
            _id: "$batchCode",
            totalCount: { $sum: 1 },
            approvedCount: {
              $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] },
            },
            paidCount: {
              $sum: { $cond: [{ $eq: ["$status", "paid"] }, 1, 0] },
            },
            totalAmount: { $sum: "$amount" },
            createdAt: { $max: "$createdAt" },
          },
        },
        { $sort: { createdAt: -1 } },
        { $limit: 12 },
      ]),
      Booking.aggregate([
        { $match: { status: "completed" } },
        {
          $group: {
            _id: "$sectorId",
            gmv: { $sum: "$pricing.totalAmount" },
            commission: { $sum: "$pricing.platformCommissionAmount" },
            transactions: { $sum: 1 },
          },
        },
      ]),
      Order.aggregate([
        { $match: { fulfillmentStatus: "delivered" } },
        {
          $group: {
            _id: "$sectorId",
            gmv: { $sum: "$pricing.grandTotal" },
            commission: { $sum: "$pricing.platformCommissionAmount" },
            transactions: { $sum: 1 },
          },
        },
      ]),
      Sector.find().select("name").lean(),
      SponsoredCampaign.aggregate([
        { $match: { paymentStatus: "paid" } },
        {
          $group: {
            _id: null,
            taxable: { $sum: "$taxableAmount" },
            tax: { $sum: "$taxAmount" },
            gross: { $sum: "$grandTotal" },
            count: { $sum: 1 },
          },
        },
      ]),
      SponsoredCampaign.countDocuments({
        status: "active",
        paymentStatus: "paid",
        endsAt: { $gt: now },
      }),
      BusinessSubscription.aggregate([
        { $match: { paymentStatus: "paid" } },
        {
          $group: {
            _id: null,
            taxable: { $sum: "$taxableAmount" },
            tax: { $sum: "$taxAmount" },
            gross: { $sum: "$grandTotal" },
            count: { $sum: 1 },
          },
        },
      ]),
      BusinessSubscription.find({
        status: { $in: ["active", "grace_period"] },
        planCode: { $ne: "starter" },
      })
        .select("billingCycle taxableAmount paymentStatus")
        .lean(),
    ]);

    const serviceGmv = round2(bookingAgg[0]?.gmv || 0);
    const serviceCommission = round2(bookingAgg[0]?.commission || 0);
    const completedBookingsCount = bookingAgg[0]?.count || 0;

    const orderGmv = round2(orderAgg[0]?.gmv || 0);
    const orderCommission = round2(orderAgg[0]?.commission || 0);
    const deliveredOrdersCount = orderAgg[0]?.count || 0;

    const commissionRevenue = round2(serviceCommission + orderCommission);

    const sponsoredAdTaxable = round2(sponsoredAgg[0]?.taxable || 0);
    const sponsoredAdGst = round2(sponsoredAgg[0]?.tax || 0);
    const sponsoredAdGross = round2(sponsoredAgg[0]?.gross || 0);
    const sponsoredAdCount = sponsoredAgg[0]?.count || 0;

    const subscriptionTaxable = round2(subscriptionAgg[0]?.taxable || 0);
    const subscriptionGst = round2(subscriptionAgg[0]?.tax || 0);
    const subscriptionGross = round2(subscriptionAgg[0]?.gross || 0);
    const subscriptionPaidCount = subscriptionAgg[0]?.count || 0;

    let estimatedMrr = 0;
    for (const sub of activePaidSubs) {
      if (sub.paymentStatus === "waived") continue;
      const monthlyEq =
        sub.billingCycle === "annual"
          ? round2(Number(sub.taxableAmount || 0) / 12)
          : round2(Number(sub.taxableAmount || 0));
      estimatedMrr = round2(estimatedMrr + monthlyEq);
    }

    const combinedPlatformRevenue = round2(
      commissionRevenue + sponsoredAdTaxable + subscriptionTaxable
    );

    const heldBusinessWallets = round2(bizWalletAgg[0]?.total || 0);
    const heldTechWallets = round2(techWalletAgg[0]?.total || 0);
    const heldDeliveryWallets = round2(deliveryWalletAgg[0]?.total || 0);

    const payoutByStatus = new Map<string, { total: number; count: number }>();
    for (const row of payoutSummaryAgg) {
      payoutByStatus.set(String(row._id), {
        total: round2(row.total || 0),
        count: row.count || 0,
      });
    }

    const pendingQueue = payoutByStatus.get("pending") ?? {
      total: 0,
      count: 0,
    };
    const approvedQueue = payoutByStatus.get("approved") ?? {
      total: 0,
      count: 0,
    };
    const paidQueue = payoutByStatus.get("paid") ?? { total: 0, count: 0 };

    const sectorNameMap = new Map(
      sectors.map((s) => [s._id.toString(), s.name])
    );
    const sectorTotals = new Map<
      string,
      {
        sectorName: string;
        gmv: number;
        commission: number;
        transactions: number;
      }
    >();

    for (const row of [...sectorBookingAgg, ...sectorOrderAgg]) {
      const key = row._id?.toString();
      if (!key) continue;
      const existing = sectorTotals.get(key) ?? {
        sectorName: sectorNameMap.get(key) ?? "Other Sector",
        gmv: 0,
        commission: 0,
        transactions: 0,
      };
      existing.gmv = round2(existing.gmv + (row.gmv || 0));
      existing.commission = round2(
        existing.commission + (row.commission || 0)
      );
      existing.transactions += row.transactions || 0;
      sectorTotals.set(key, existing);
    }

    const sectorRevenue = Array.from(sectorTotals.values()).sort(
      (a, b) => b.gmv - a.gmv
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          analytics: {
            serviceGmv,
            orderGmv,
            totalGmv: round2(serviceGmv + orderGmv),
            serviceCommission,
            orderCommission,
            totalPlatformRevenue: commissionRevenue,
            combinedPlatformRevenue,
            growthRevenue: {
              sponsoredAdTaxable,
              sponsoredAdGst,
              sponsoredAdGross,
              sponsoredAdCount,
              activeSponsoredCount,
              subscriptionTaxable,
              subscriptionGst,
              subscriptionGross,
              subscriptionPaidCount,
              activePaidSubscribers: activePaidSubs.length,
              estimatedMrr,
            },
            completedBookingsCount,
            deliveredOrdersCount,
            heldWalletLiability: round2(
              heldBusinessWallets + heldTechWallets + heldDeliveryWallets
            ),
            heldBusinessWallets,
            heldTechWallets,
            heldDeliveryWallets,
            pendingPayoutsCount: pendingQueue.count + approvedQueue.count,
            pendingPayoutsAmount: round2(
              pendingQueue.total + approvedQueue.total
            ),
            totalPaidOutAmount: paidQueue.total,
            totalPaidOutCount: paidQueue.count,
            sectorRevenue,
          },
          batches: batchesAgg.map(
            (b: {
              _id: string;
              totalCount: number;
              approvedCount: number;
              paidCount: number;
              totalAmount: number;
              createdAt: Date;
            }) => ({
              batchCode: b._id,
              totalCount: b.totalCount,
              approvedCount: b.approvedCount,
              paidCount: b.paidCount,
              totalAmount: round2(b.totalAmount || 0),
              createdAt: b.createdAt,
            })
          ),
          payouts: payouts.map((p) => {
            const biz = p.businessId as unknown as { name?: string } | null;
            const reqUser = p.requestedByUserId as unknown as {
              name?: string;
              email?: string;
              phone?: string;
            } | null;
            const procBy = p.processedBy as unknown as { name?: string } | null;

            return {
              id: p._id.toString(),
              payoutNumber: p.payoutNumber,
              batchCode: p.batchCode || "",
              recipientType: p.recipientType,
              recipientName: p.recipientName,
              recipientEmail: p.recipientEmail,
              businessName: biz?.name ?? "Business",
              requestedBy: reqUser?.name ?? p.recipientName,
              requestedByPhone: reqUser?.phone ?? "",
              amount: p.amount,
              tdsAmount: p.tdsAmount || 0,
              netPayableAmount:
                p.netPayableAmount && p.netPayableAmount > 0
                  ? p.netPayableAmount
                  : p.amount,
              method: p.method,
              payoutDetails: p.payoutDetails,
              status: p.status,
              transactionReference: p.transactionReference,
              settlementChannel: p.settlementChannel || "",
              adminNotes: p.adminNotes,
              rejectionReason: p.rejectionReason,
              processedByName: procBy?.name ?? null,
              paidAt: p.paidAt,
              createdAt: p.createdAt,
            };
          }),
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
    const guard = await requireAdmin(request, { permission: "manage_payouts" });
    if (!guard.ok) return guard.response;

    const parsed = batchActionSchema.parse(await request.json());

    if (parsed.action === "create_batch") {
      const validIds = parsed.payoutIds
        .filter((id) => mongoose.Types.ObjectId.isValid(id))
        .map((id) => new mongoose.Types.ObjectId(id));

      if (validIds.length === 0) {
        return fail("No valid payout request IDs provided.", 400);
      }

      const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      const batchCode = `BATCH-${dateTag}-${randomBytes(2)
        .toString("hex")
        .toUpperCase()}`;

      const res = await PayoutRequest.updateMany(
        { _id: { $in: validIds }, status: "pending" },
        {
          $set: {
            status: "approved",
            batchCode,
            processedBy: guard.actor.userId,
            processedAt: new Date(),
          },
        }
      );

      if (res.modifiedCount === 0) {
        return fail("No pending payouts were eligible for batching.", 409);
      }

      await recordAuditLog({
        actor: guard.actor,
        action: "ADMIN_PAYOUT_BATCH_CREATED",
        targetCollection: "payout_requests",
        targetId: batchCode,
        summary: `Created payout settlement batch ${batchCode} with ${res.modifiedCount} request(s)`,
        ipAddress: guard.ipAddress,
      }).catch(() => {});

      return ok({
        message: `Settlement batch ${batchCode} created (${res.modifiedCount} approved). Download Bank CSV to upload for NEFT/RazorpayX.`,
        batchCode,
        count: res.modifiedCount,
      });
    }

    // Settle all approved payouts in the batch
    const candidates = await PayoutRequest.find({
      batchCode: parsed.batchCode,
      status: "approved",
    });

    if (candidates.length === 0) {
      return fail(
        `No approved payouts remaining in batch ${parsed.batchCode}.`,
        404
      );
    }

    let settledCount = 0;
    const alerts: NotifyPayload[] = [];

    for (let i = 0; i < candidates.length; i++) {
      const item = candidates[i];
      const utr =
        candidates.length === 1
          ? parsed.utrPrefix
          : `${parsed.utrPrefix}-${String(i + 1).padStart(2, "0")}`;

      const updated = await PayoutRequest.findOneAndUpdate(
        { _id: item._id, status: "approved" },
        {
          $set: {
            status: "paid",
            transactionReference: utr,
            settlementChannel: parsed.settlementChannel,
            netPayableAmount: round2(
              Math.max(0, item.amount - Number(item.tdsAmount || 0))
            ),
            ...(parsed.adminNotes ? { adminNotes: parsed.adminNotes } : {}),
            processedBy: guard.actor.userId,
            processedAt: new Date(),
            paidAt: new Date(),
          },
        },
        { new: true }
      );

      if (!updated) continue;
      settledCount += 1;

      await emailAdvicePdf(updated);

      const target = getPortalTarget(updated);
      alerts.push({
        recipientUserId: updated.requestedByUserId,
        portal: target.portal,
        ...(updated.recipientType === "business"
          ? { businessId: updated.businessId }
          : {}),
        category: "payout",
        title: `Payout settled · ${updated.payoutNumber}`,
        message: `₹${updated.amount.toLocaleString("en-IN")} transferred via ${updated.settlementChannel} (UTR: ${utr}). Advice PDF emailed.`,
        href: target.href,
      });
    }

    if (alerts.length > 0) {
      await notifyUsers(alerts).catch(() => {});
    }

    await recordAuditLog({
      actor: guard.actor,
      action: "ADMIN_PAYOUT_BATCH_SETTLED",
      targetCollection: "payout_requests",
      targetId: parsed.batchCode,
      summary: `Settled ${settledCount} payout(s) in ${parsed.batchCode} (UTR Prefix: ${parsed.utrPrefix})`,
      ipAddress: guard.ipAddress,
    }).catch(() => {});

    return ok({
      message: `Settled ${settledCount} payout(s) in ${parsed.batchCode} and emailed Payout Advice PDFs.`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
