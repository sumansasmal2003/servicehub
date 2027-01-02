import mongoose, { Schema, model, models, type Document, type Types } from "mongoose";

export type LedgerEntityType =
  | "business"
  | "technician"
  | "delivery_partner"
  | "customer";

export type LedgerDirection = "credit" | "debit";

export type LedgerCategory =
  | "product_order_revenue"
  | "service_booking_revenue"
  | "direct_invoice_revenue"
  | "technician_job_earning"
  | "delivery_order_earning"
  | "payout_withdrawal"
  | "customer_order_spend"
  | "customer_service_spend"
  | "customer_invoice_payment"
  | "customer_refund"
  | "sponsored_ad_spend"
  | "subscription_plan_spend";

export type LedgerStatus = "posted" | "pending" | "reversed";
export type LedgerSourceType =
  | "order"
  | "booking"
  | "invoice"
  | "payout"
  | "sponsored_campaign"
  | "business_subscription";

export interface ILedgerEntry extends Document {
  _id: Types.ObjectId;
  idempotencyKey: string;
  entryNumber: string;
  entityType: LedgerEntityType;
  entityId: Types.ObjectId;
  entityName: string;
  userId?: Types.ObjectId | null;
  businessId?: Types.ObjectId | null;
  businessName: string;
  direction: LedgerDirection;
  category: LedgerCategory;
  status: LedgerStatus;
  grossAmount: number;
  platformFee: number;
  deliveryDeduction: number;
  netAmount: number;
  sourceType: LedgerSourceType;
  sourceId: Types.ObjectId;
  referenceNumber: string;
  title: string;
  description: string;
  counterpartyName: string;
  paymentMethod: string;
  occurredAt: Date;
  createdAt: Date;
}

const LedgerEntrySchema = new Schema<ILedgerEntry>(
  {
    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    entryNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    entityType: {
      type: String,
      enum: ["business", "technician", "delivery_partner", "customer"],
      required: true,
      index: true,
    },
    entityId: {
      type: Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    entityName: {
      type: String,
      trim: true,
      default: "",
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      default: null,
      index: true,
    },
    businessName: {
      type: String,
      trim: true,
      default: "",
    },
    direction: {
      type: String,
      enum: ["credit", "debit"],
      required: true,
      index: true,
    },
    category: {
      type: String,
      enum: [
        "product_order_revenue",
        "service_booking_revenue",
        "direct_invoice_revenue",
        "technician_job_earning",
        "delivery_order_earning",
        "payout_withdrawal",
        "customer_order_spend",
        "customer_service_spend",
        "customer_invoice_payment",
        "customer_refund",
        "sponsored_ad_spend",
        "subscription_plan_spend",
      ],
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ["posted", "pending", "reversed"],
      default: "posted",
      index: true,
    },
    grossAmount: { type: Number, default: 0, min: 0 },
    platformFee: { type: Number, default: 0, min: 0 },
    deliveryDeduction: { type: Number, default: 0, min: 0 },
    netAmount: { type: Number, required: true, min: 0 },
    sourceType: {
      type: String,
      enum: [
        "order",
        "booking",
        "invoice",
        "payout",
        "sponsored_campaign",
        "business_subscription",
      ],
      required: true,
    },
    sourceId: {
      type: Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    referenceNumber: {
      type: String,
      trim: true,
      default: "",
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, trim: true, default: "", maxlength: 400 },
    counterpartyName: { type: String, trim: true, default: "" },
    paymentMethod: { type: String, trim: true, default: "" },
    occurredAt: { type: Date, required: true, index: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

LedgerEntrySchema.index({ entityType: 1, entityId: 1, occurredAt: -1 });
LedgerEntrySchema.index({ entityType: 1, userId: 1, occurredAt: -1 });
LedgerEntrySchema.index({ businessId: 1, entityType: 1, occurredAt: -1 });
LedgerEntrySchema.index({ occurredAt: -1 });

export const LedgerEntry =
  (models.LedgerEntry as mongoose.Model<ILedgerEntry>) ||
  model<ILedgerEntry>("LedgerEntry", LedgerEntrySchema);
