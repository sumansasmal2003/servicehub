import { randomBytes, randomInt } from "crypto";
import mongoose from "mongoose";
import {
  computeBillingTotals,
  generateNextDocumentNumber,
  round2,
} from "@/lib/billing-math";
import { emailInvoicePdf } from "@/lib/billing-service";
import { sendEmail } from "@/lib/mailer";
import { notifyUsers, type NotifyPayload } from "@/lib/notifications";
import { AmcPlan } from "@/models/AmcPlan";
import { AmcSubscription, type IAmcVisit } from "@/models/AmcSubscription";
import { Booking } from "@/models/Booking";
import { Business } from "@/models/Business";
import { Invoice } from "@/models/Invoice";
import { Service } from "@/models/Service";
import { User } from "@/models/User";

function addDaysYmd(baseYmd: string, days: number): string {
  const dt = new Date(`${baseYmd}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function addMonthsYmd(baseYmd: string, months: number): string {
  const dt = new Date(`${baseYmd}T00:00:00.000Z`);
  dt.setUTCMonth(dt.getUTCMonth() + months);
  return dt.toISOString().slice(0, 10);
}

export function todayYmd(): string {
  return new Date().toISOString().slice(0, 10);
}

export function buildVisitSchedule(params: {
  startDate: string;
  totalVisits: number;
  intervalDays: number;
  preferredSlot: string;
}): IAmcVisit[] {
  const visits: IAmcVisit[] = [];
  for (let i = 0; i < params.totalVisits; i++) {
    visits.push({
      visitNumber: i + 1,
      scheduledDate: addDaysYmd(params.startDate, i * params.intervalDays),
      scheduledSlot: params.preferredSlot,
      status: "upcoming",
      bookingId: null,
      bookingNumber: "",
      reminderSentAt: null,
      completedAt: null,
    });
  }
  return visits;
}

export function computeEndDate(startDate: string, durationMonths: number): string {
  return addMonthsYmd(startDate, durationMonths);
}

/**
 * Creates a prepaid ₹0 Booking for a specific visit inside an active AMC contract
 * and notifies both the customer and the business owner.
 */
export async function spawnBookingForAmcVisit(
  subscriptionId: string | mongoose.Types.ObjectId,
  visitNumber: number
): Promise<{
  created: boolean;
  bookingId?: string;
  bookingNumber?: string;
  reason?: string;
}> {
  const sub = await AmcSubscription.findById(subscriptionId);
  if (!sub) return { created: false, reason: "AMC subscription not found." };
  if (sub.status !== "active") {
    return {
      created: false,
      reason: `Cannot schedule visit while contract is ${sub.status}.`,
    };
  }

  const visit = sub.visits.find((v) => v.visitNumber === visitNumber);
  if (!visit) return { created: false, reason: "Visit slot not found." };

  if (visit.bookingId || visit.status !== "upcoming") {
    return {
      created: false,
      bookingId: visit.bookingId?.toString(),
      bookingNumber: visit.bookingNumber,
      reason: "A booking already exists or visit is already completed.",
    };
  }

  const [service, business, customer] = await Promise.all([
    Service.findById(sub.serviceId).lean(),
    Business.findById(sub.businessId).lean(),
    User.findById(sub.customerId).select("name email phone").lean(),
  ]);

  if (!business) return { created: false, reason: "Owning business not found." };

  const dateTag = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  const bookingNumber = `BK-AMC-${dateTag}-${randomBytes(2)
    .toString("hex")
    .toUpperCase()}`;
  const startOtp = randomInt(1000, 10000).toString();
  const completionOtp = randomInt(1000, 10000).toString();

  const booking = await Booking.create({
    bookingNumber,
    customerId: sub.customerId,
    businessId: sub.businessId,
    sectorId: sub.sectorId,
    serviceId: sub.serviceId,
    serviceSnapshot: {
      title: `${sub.planSnapshot.serviceTitle} [AMC Visit ${visit.visitNumber}/${sub.visitsTotal}]`,
      pricingType: "fixed",
      basePrice: 0,
      durationMinutes: Number(service?.durationMinutes ?? 60),
      warrantyDays: Number(service?.warrantyDays ?? 30),
    },
    scheduledDate: visit.scheduledDate,
    scheduledSlot: visit.scheduledSlot || sub.preferredSlot,
    address: {
      line1: sub.address.line1,
      line2: sub.address.line2 || "",
      city: sub.address.city,
      state: sub.address.state,
      pincode: sub.address.pincode,
    },
    customerPhone: sub.customerPhone,
    customerNotes: [
      `Auto-scheduled under AMC ${sub.subscriptionNumber} (${sub.planSnapshot.title} · Visit ${visit.visitNumber} of ${sub.visitsTotal}).`,
      sub.customerNotes,
    ]
      .filter(Boolean)
      .join(" "),
    pricing: {
      serviceAmount: 0,
      taxAmount: 0,
      totalAmount: 0,
      platformCommissionRate: 0,
      platformCommissionAmount: 0,
      businessNetAmount: 0,
    },
    status: "confirmed",
    paymentStatus: "paid",
    startOtp,
    completionOtp,
  });

  visit.status = "booking_created";
  visit.bookingId = booking._id;
  visit.bookingNumber = booking.bookingNumber;
  visit.reminderSentAt = new Date();
  await sub.save();

  const alerts: NotifyPayload[] = [
    {
      recipientUserId: sub.customerId,
      portal: "customer",
      category: "booking",
      title: `AMC Visit ${visit.visitNumber}/${sub.visitsTotal} Scheduled`,
      message: `${sub.planSnapshot.title} visit scheduled for ${visit.scheduledDate} (${visit.scheduledSlot}) · Booking ${booking.bookingNumber}.`,
      href: "/customer/bookings",
    },
  ];

  if (business.ownerId) {
    alerts.push({
      recipientUserId: business.ownerId,
      portal: "business",
      businessId: business._id,
      category: "booking",
      title: `AMC Visit Due · ${booking.bookingNumber}`,
      message: `Assign a technician for ${customer?.name || "Customer"}'s AMC visit ${visit.visitNumber}/${sub.visitsTotal} on ${visit.scheduledDate}.`,
      href: `/business/${business._id.toString()}/bookings`,
    });
  }

  await notifyUsers(alerts).catch(() => {});

  if (customer?.email) {
    sendEmail({
      to: customer.email,
      subject: `Upcoming AMC Visit ${visit.visitNumber}/${sub.visitsTotal}: ${booking.bookingNumber}`,
      heading: `Your Scheduled Maintenance Visit is Confirmed`,
      bodyHtml: `
        <p>Hi ${customer.name || "Customer"},</p>
        <p>Your upcoming maintenance visit under <strong>${sub.planSnapshot.title}</strong> (${sub.subscriptionNumber}) has been scheduled automatically with <strong>${business.name}</strong>.</p>
        <div style="margin: 16px 0; padding: 14px; background: #f4f4f5; border-left: 4px solid #09090b;">
          <p style="margin: 0 0 6px;"><strong>Booking Number:</strong> ${booking.bookingNumber}</p>
          <p style="margin: 0 0 6px;"><strong>Visit:</strong> ${visit.visitNumber} of ${sub.visitsTotal} (Covered by AMC — ₹0 Due)</p>
          <p style="margin: 0 0 6px;"><strong>Scheduled Date &amp; Slot:</strong> ${visit.scheduledDate} · ${visit.scheduledSlot}</p>
          <p style="margin: 0;"><strong>Start OTP:</strong> <code>${startOtp}</code></p>
        </div>
        <p>Track your technician assignment and OTPs anytime inside your Customer Portal → My Bookings.</p>
      `,
    }).catch(() => {});
  }

  return {
    created: true,
    bookingId: booking._id.toString(),
    bookingNumber: booking.bookingNumber,
  };
}

/**
 * Called once when Razorpay captures an AMC purchase.
 * Atomically transitions pending_payment -> active, creates a paid Invoice PDF,
 * credits the business wallet (net of platform fee), and spawns Visit #1 if due soon.
 */
export async function activateAmcSubscription(params: {
  subscriptionId: string;
  gatewayPaymentId: string;
  paymentMethod?: string;
}) {
  const sub = await AmcSubscription.findOneAndUpdate(
    {
      _id: params.subscriptionId,
      paymentStatus: { $ne: "paid" },
    },
    {
      $set: {
        paymentStatus: "paid",
        status: "active",
        activatedAt: new Date(),
      },
    },
    { new: true }
  );

  if (!sub) return null;

  await AmcPlan.updateOne(
    { _id: sub.planId },
    { $inc: { totalSubscribers: 1 } }
  );

  const [business, customer] = await Promise.all([
    Business.findById(sub.businessId),
    User.findById(sub.customerId).select("name email phone").lean(),
  ]);

  if (business && sub.pricing.businessNetAmount > 0) {
    await Business.updateOne(
      { _id: business._id },
      { $inc: { walletBalance: round2(sub.pricing.businessNetAmount) } }
    );
  }

  // Create paid Tax Invoice for the AMC contract
  if (business && !sub.invoiceId) {
    const totals = computeBillingTotals(
      [
        {
          description: `AMC Plan: ${sub.planSnapshot.title} (${sub.visitsTotal} Visits · ${sub.startDate} to ${sub.endDate})`,
          itemType: "service",
          quantity: 1,
          unitPrice: sub.pricing.basePrice,
          taxRate: sub.pricing.taxRate,
        },
      ],
      0
    );

    const invoiceNumber = await generateNextDocumentNumber(
      business._id.toString(),
      "invoice"
    );

    const addressStr = [
      sub.address.line1,
      sub.address.line2,
      sub.address.city,
      sub.address.state,
      sub.address.pincode,
    ]
      .filter(Boolean)
      .join(", ");

    const invoice = await Invoice.create({
      invoiceNumber,
      paymentToken: randomBytes(18).toString("hex"),
      businessId: business._id,
      customerUserId: sub.customerId,
      customerSnapshot: {
        name: customer?.name || "Customer",
        email: (customer?.email || "").toLowerCase().trim(),
        phone: sub.customerPhone,
        address: addressStr,
        gstNumber: "",
      },
      sourceType: "manual",
      title: `AMC Contract ${sub.subscriptionNumber} · ${sub.planSnapshot.title}`,
      lineItems: totals.lineItems,
      subtotal: totals.subtotal,
      discountAmount: 0,
      taxTotal: totals.taxTotal,
      grandTotal: totals.grandTotal,
      amountPaid: totals.grandTotal,
      balanceDue: 0,
      dueDate: sub.startDate,
      status: "paid",
      paidAt: new Date(),
      payments: [
        {
          amount: totals.grandTotal,
          method: "online",
          reference: `Razorpay (${params.gatewayPaymentId}) · ${sub.subscriptionNumber}`,
          recordedAt: new Date(),
        },
      ],
      notes: `Annual Maintenance Contract valid from ${sub.startDate} to ${sub.endDate} (${sub.visitsTotal} scheduled visits).`,
    });

    sub.invoiceId = invoice._id;
    await sub.save();

    await emailInvoicePdf(business, invoice, {
      reason: "payment_received",
      paidAmount: totals.grandTotal,
      paymentMethod: params.paymentMethod || "online",
    }).catch(() => {});
  }

  // If Visit #1 is scheduled within the next 7 days, auto-generate its Booking immediately
  const leadCutoff = addDaysYmd(todayYmd(), 7);
  const firstVisit = sub.visits[0];
  if (firstVisit && firstVisit.scheduledDate <= leadCutoff) {
    await spawnBookingForAmcVisit(sub._id, firstVisit.visitNumber).catch(
      () => {}
    );
  }

  const alerts: NotifyPayload[] = [
    {
      recipientUserId: sub.customerId,
      portal: "customer",
      category: "invoice",
      title: `AMC Activated · ${sub.subscriptionNumber}`,
      message: `${sub.planSnapshot.title} (${sub.visitsTotal} visits) is now active through ${sub.endDate}.`,
      href: "/customer/amc",
    },
  ];

  if (business?.ownerId) {
    alerts.push({
      recipientUserId: business.ownerId,
      portal: "business",
      businessId: business._id,
      category: "invoice",
      title: `New AMC Subscriber · ${sub.subscriptionNumber}`,
      message: `${customer?.name || "Customer"} subscribed to ${sub.planSnapshot.title} (₹${sub.pricing.grandTotal.toLocaleString("en-IN")} paid online).`,
      href: `/business/${business._id.toString()}/amc`,
    });
  }

  await notifyUsers(alerts).catch(() => {});
  return sub;
}

/**
 * Syncs visit completion statuses against linked Booking records and
 * automatically spawns upcoming Bookings due within `leadDays`.
 */
export async function runDueAmcVisitsAndReminders(options?: {
  businessId?: mongoose.Types.ObjectId | string;
  customerId?: mongoose.Types.ObjectId | string;
  leadDays?: number;
}) {
  const leadDays = options?.leadDays ?? 5;
  const cutoffYmd = addDaysYmd(todayYmd(), leadDays);
  const today = todayYmd();

  const filter: Record<string, unknown> = { status: "active" };
  if (options?.businessId) filter.businessId = options.businessId;
  if (options?.customerId) filter.customerId = options.customerId;

  const activeSubs = await AmcSubscription.find(filter);

  let visitsSyncedCompleted = 0;
  let bookingsSpawned = 0;
  let contractsCompleted = 0;

  for (const sub of activeSubs) {
    let dirty = false;

    // 1. Sync any booking_created visits whose Booking has now been completed or cancelled
    const openBookingIds = sub.visits
      .filter((v) => v.status === "booking_created" && v.bookingId)
      .map((v) => v.bookingId!);

    if (openBookingIds.length > 0) {
      const bookings = await Booking.find({ _id: { $in: openBookingIds } })
        .select("_id status updatedAt")
        .lean();
      const statusMap = new Map(
        bookings.map((b) => [b._id.toString(), b.status])
      );

      for (const visit of sub.visits) {
        if (visit.status === "booking_created" && visit.bookingId) {
          const bStatus = statusMap.get(visit.bookingId.toString());
          if (bStatus === "completed") {
            visit.status = "completed";
            visit.completedAt = new Date();
            visitsSyncedCompleted += 1;
            dirty = true;
          } else if (bStatus === "cancelled") {
            // Re-open the visit slot so customer/business can reschedule it
            visit.status = "upcoming";
            visit.bookingId = null;
            visit.bookingNumber = "";
            dirty = true;
          }
        }
      }
    }

    const completedCount = sub.visits.filter(
      (v) => v.status === "completed" || v.status === "skipped"
    ).length;

    if (completedCount !== sub.visitsCompleted) {
      sub.visitsCompleted = completedCount;
      dirty = true;
    }

    if (completedCount >= sub.visitsTotal) {
      sub.status = "completed";
      contractsCompleted += 1;
      dirty = true;
    } else if (sub.endDate < today && !sub.visits.some((v) => v.status === "booking_created")) {
      sub.status = "expired";
      dirty = true;
    }

    if (dirty) {
      await sub.save();
    }

    // 2. Spawn Booking for the next upcoming visit due within `leadDays`
    if (sub.status === "active") {
      const hasInFlightBooking = sub.visits.some(
        (v) => v.status === "booking_created"
      );
      if (!hasInFlightBooking) {
        const nextDue = sub.visits.find(
          (v) => v.status === "upcoming" && v.scheduledDate <= cutoffYmd
        );
        if (nextDue) {
          const spawned = await spawnBookingForAmcVisit(
            sub._id,
            nextDue.visitNumber
          );
          if (spawned.created) bookingsSpawned += 1;
        }
      }
    }
  }

  return {
    checkedContracts: activeSubs.length,
    visitsSyncedCompleted,
    bookingsSpawned,
    contractsCompleted,
  };
}
