import mongoose, { Schema, model, models, type Document, type Types } from "mongoose";
import type { IBusinessEntitlements, SubscriptionPlanCode } from "@/models/Business";

export type SubscriptionBillingCycle = "monthly" | "annual";
export type BusinessSubRecordStatus =
  | "pending_payment"
  | "active"
  | "grace_period"
  | "expired"
  | "cancelled"
  | "superseded";

export interface IBusinessSubscription extends Document {
  _id: Types.ObjectId;
  subscriptionNumber: string;
  businessId: Types.ObjectId;
  ownerUserId: Types.ObjectId;
  planId: Types.ObjectId;
  planCode: SubscriptionPlanCode;
  planName: string;
  billingCycle: SubscriptionBillingCycle;
  durationDays: number;
  commissionRateCap: number | null;
  entitlementsSnapshot: IBusinessEntitlements;
  status: BusinessSubRecordStatus;
  baseAmount: number;
  prorationCredit: number;
  taxableAmount: number;
  taxRate: number;
  taxAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  grandTotal: number;
  isInterstate: boolean;
  paymentStatus: "unpaid" | "paid" | "waived";
  razorpayPaymentId: string;
  paymentMethod: string;
  paidAt?: Date | null;
  platformInvoiceNumber: string;
  sacCode: string;
  currentPeriodStart?: Date | null;
  currentPeriodEnd?: Date | null;
  graceEndsAt?: Date | null;
  remindersSent: {
    d7: boolean;
    d3: boolean;
    d1: boolean;
  };
  grantedByAdminId?: Types.ObjectId | null;
  adminNote: string;
  createdAt: Date;
  updatedAt: Date;
}

const BusinessSubscriptionSchema = new Schema<IBusinessSubscription>(
  {
    subscriptionNumber: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true,
    },
    ownerUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    planId: {
      type: Schema.Types.ObjectId,
      ref: "SubscriptionPlan",
      required: true,
    },
    planCode: {
      type: String,
      enum: ["starter", "pro", "enterprise"],
      required: true,
      index: true,
    },
    planName: { type: String, required: true, trim: true },
    billingCycle: {
      type: String,
      enum: ["monthly", "annual"],
      default: "monthly",
    },
    durationDays: { type: Number, required: true, min: 1 },
    commissionRateCap: { type: Number, min: 0, max: 50, default: null },
    entitlementsSnapshot: {
      priorityDispatchAnalytics: { type: Boolean, default: false },
      brandedPdf: { type: Boolean, default: false },
      boostDiscountPercent: { type: Number, default: 0, min: 0, max: 50 },
      monthlyFreeBoosts: { type: Number, default: 0, min: 0 },
      partnerBadgeLabel: { type: String, trim: true, default: "" },
    },
    status: {
      type: String,
      enum: [
        "pending_payment",
        "active",
        "grace_period",
        "expired",
        "cancelled",
        "superseded",
      ],
      default: "pending_payment",
      index: true,
    },
    baseAmount: { type: Number, required: true, min: 0 },
    prorationCredit: { type: Number, default: 0, min: 0 },
    taxableAmount: { type: Number, required: true, min: 0 },
    taxRate: { type: Number, default: 18, min: 0, max: 28 },
    taxAmount: { type: Number, default: 0, min: 0 },
    cgstAmount: { type: Number, default: 0, min: 0 },
    sgstAmount: { type: Number, default: 0, min: 0 },
    igstAmount: { type: Number, default: 0, min: 0 },
    grandTotal: { type: Number, required: true, min: 0 },
    isInterstate: { type: Boolean, default: false },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "paid", "waived"],
      default: "unpaid",
    },
    razorpayPaymentId: { type: String, trim: true, default: "" },
    paymentMethod: { type: String, trim: true, default: "" },
    paidAt: { type: Date, default: null },
    platformInvoiceNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: "",
    },
    sacCode: { type: String, trim: true, default: "998314" },
    currentPeriodStart: { type: Date, default: null },
    currentPeriodEnd: { type: Date, default: null },
    graceEndsAt: { type: Date, default: null },
    remindersSent: {
      d7: { type: Boolean, default: false },
      d3: { type: Boolean, default: false },
      d1: { type: Boolean, default: false },
    },
    grantedByAdminId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    adminNote: { type: String, trim: true, default: "", maxlength: 400 },
  },
  { timestamps: true }
);

BusinessSubscriptionSchema.index({ businessId: 1, status: 1, createdAt: -1 });
BusinessSubscriptionSchema.index({ status: 1, currentPeriodEnd: 1 });
BusinessSubscriptionSchema.index({ status: 1, graceEndsAt: 1 });

export const BusinessSubscription =
  (models.BusinessSubscription as mongoose.Model<IBusinessSubscription>) ||
  model<IBusinessSubscription>(
    "BusinessSubscription",
    BusinessSubscriptionSchema
  );
