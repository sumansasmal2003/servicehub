import mongoose, { Schema, type Document, type Model } from "mongoose";

export type AmcVisitStatus =
  | "upcoming"
  | "booking_created"
  | "completed"
  | "skipped";

export type AmcSubscriptionStatus =
  | "pending_payment"
  | "active"
  | "paused"
  | "completed"
  | "cancelled"
  | "expired";

export interface IAmcVisit {
  visitNumber: number;
  scheduledDate: string; // YYYY-MM-DD
  scheduledSlot: string;
  status: AmcVisitStatus;
  bookingId: mongoose.Types.ObjectId | null;
  bookingNumber: string;
  reminderSentAt: Date | null;
  completedAt: Date | null;
}

export interface IAmcSubscription extends Document {
  subscriptionNumber: string;
  planId: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  sectorId: mongoose.Types.ObjectId;
  serviceId: mongoose.Types.ObjectId;
  customerId: mongoose.Types.ObjectId;
  planSnapshot: {
    title: string;
    serviceTitle: string;
    durationMonths: number;
    totalVisits: number;
    intervalDays: number;
    partsDiscountPercent: number;
    prioritySupport: boolean;
    inclusions: string[];
  };
  address: {
    line1: string;
    line2: string;
    city: string;
    state: string;
    pincode: string;
  };
  customerPhone: string;
  preferredSlot: string;
  customerNotes: string;
  pricing: {
    basePrice: number;
    taxRate: number;
    taxAmount: number;
    grandTotal: number;
    platformCommissionRate: number;
    platformCommissionAmount: number;
    businessNetAmount: number;
  };
  paymentStatus: "unpaid" | "paid" | "refunded";
  status: AmcSubscriptionStatus;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  visitsTotal: number;
  visitsCompleted: number;
  visits: IAmcVisit[];
  invoiceId: mongoose.Types.ObjectId | null;
  activatedAt: Date | null;
  cancelledReason: string;
  createdAt: Date;
  updatedAt: Date;
}

const AmcVisitSchema = new Schema<IAmcVisit>(
  {
    visitNumber: { type: Number, required: true, min: 1 },
    scheduledDate: { type: String, required: true },
    scheduledSlot: { type: String, default: "10:00 AM - 12:00 PM" },
    status: {
      type: String,
      enum: ["upcoming", "booking_created", "completed", "skipped"],
      default: "upcoming",
    },
    bookingId: {
      type: Schema.Types.ObjectId,
      ref: "Booking",
      default: null,
    },
    bookingNumber: { type: String, default: "" },
    reminderSentAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { _id: false }
);

const AmcSubscriptionSchema = new Schema<IAmcSubscription>(
  {
    subscriptionNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    planId: {
      type: Schema.Types.ObjectId,
      ref: "AmcPlan",
      required: true,
      index: true,
    },
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true,
    },
    sectorId: {
      type: Schema.Types.ObjectId,
      ref: "Sector",
      required: true,
    },
    serviceId: {
      type: Schema.Types.ObjectId,
      ref: "Service",
      required: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    planSnapshot: {
      title: { type: String, required: true },
      serviceTitle: { type: String, required: true },
      durationMonths: { type: Number, required: true },
      totalVisits: { type: Number, required: true },
      intervalDays: { type: Number, required: true },
      partsDiscountPercent: { type: Number, default: 0 },
      prioritySupport: { type: Boolean, default: true },
      inclusions: { type: [String], default: [] },
    },
    address: {
      line1: { type: String, required: true, trim: true },
      line2: { type: String, trim: true, default: "" },
      city: { type: String, required: true, trim: true },
      state: { type: String, required: true, trim: true },
      pincode: { type: String, required: true, trim: true },
    },
    customerPhone: { type: String, required: true, trim: true },
    preferredSlot: {
      type: String,
      default: "10:00 AM - 12:00 PM",
      trim: true,
    },
    customerNotes: { type: String, trim: true, default: "", maxlength: 1000 },
    pricing: {
      basePrice: { type: Number, required: true },
      taxRate: { type: Number, default: 18 },
      taxAmount: { type: Number, default: 0 },
      grandTotal: { type: Number, required: true },
      platformCommissionRate: { type: Number, default: 10 },
      platformCommissionAmount: { type: Number, default: 0 },
      businessNetAmount: { type: Number, default: 0 },
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "paid", "refunded"],
      default: "unpaid",
      index: true,
    },
    status: {
      type: String,
      enum: [
        "pending_payment",
        "active",
        "paused",
        "completed",
        "cancelled",
        "expired",
      ],
      default: "pending_payment",
      index: true,
    },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    visitsTotal: { type: Number, required: true },
    visitsCompleted: { type: Number, default: 0, min: 0 },
    visits: { type: [AmcVisitSchema], default: [] },
    invoiceId: {
      type: Schema.Types.ObjectId,
      ref: "Invoice",
      default: null,
    },
    activatedAt: { type: Date, default: null },
    cancelledReason: { type: String, default: "", maxlength: 500 },
  },
  { timestamps: true }
);

AmcSubscriptionSchema.index({ businessId: 1, status: 1, createdAt: -1 });
AmcSubscriptionSchema.index({ customerId: 1, status: 1, createdAt: -1 });

export const AmcSubscription: Model<IAmcSubscription> =
  mongoose.models.AmcSubscription ||
  mongoose.model<IAmcSubscription>("AmcSubscription", AmcSubscriptionSchema);
