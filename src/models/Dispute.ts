import mongoose, { Schema, type Document, type Model } from "mongoose";

export type DisputeTargetType = "order" | "booking";
export type DisputeCategory =
  | "damaged_item"
  | "missing_item"
  | "poor_service"
  | "no_show"
  | "overcharged"
  | "other";
export type DisputeStatus =
  | "open"
  | "business_responded"
  | "under_review"
  | "resolved_refunded"
  | "resolved_partial"
  | "rejected";

export interface IDispute extends Document {
  disputeNumber: string;
  targetType: DisputeTargetType;
  targetId: mongoose.Types.ObjectId;
  referenceNumber: string;
  customerId: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  invoiceId: mongoose.Types.ObjectId | null;
  category: DisputeCategory;
  reason: string;
  evidenceUrls: string[];
  originalPaidAmount: number;
  requestedRefundAmount: number;
  approvedRefundAmount: number;
  referralCreditRestored: number;
  gatewayRefundId: string;
  refundChannel: "razorpay" | "wallet_credit" | "manual_cod" | "none";
  creditNoteId: mongoose.Types.ObjectId | null;
  creditNoteNumber: string;
  status: DisputeStatus;
  businessResponse: string;
  businessRespondedAt: Date | null;
  adminResolutionNote: string;
  resolvedBy: mongoose.Types.ObjectId | null;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const DisputeSchema = new Schema<IDispute>(
  {
    disputeNumber: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    targetType: {
      type: String,
      enum: ["order", "booking"],
      required: true,
      index: true,
    },
    targetId: {
      type: Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    referenceNumber: { type: String, required: true, trim: true },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true,
    },
    invoiceId: {
      type: Schema.Types.ObjectId,
      ref: "Invoice",
      default: null,
    },
    category: {
      type: String,
      enum: [
        "damaged_item",
        "missing_item",
        "poor_service",
        "no_show",
        "overcharged",
        "other",
      ],
      required: true,
    },
    reason: { type: String, required: true, trim: true, maxlength: 1500 },
    evidenceUrls: { type: [String], default: [] },
    originalPaidAmount: { type: Number, default: 0, min: 0 },
    requestedRefundAmount: { type: Number, required: true, min: 0 },
    approvedRefundAmount: { type: Number, default: 0, min: 0 },
    referralCreditRestored: { type: Number, default: 0, min: 0 },
    gatewayRefundId: { type: String, default: "", trim: true },
    refundChannel: {
      type: String,
      enum: ["razorpay", "wallet_credit", "manual_cod", "none"],
      default: "none",
    },
    creditNoteId: {
      type: Schema.Types.ObjectId,
      ref: "CreditNote",
      default: null,
    },
    creditNoteNumber: { type: String, default: "", trim: true },
    status: {
      type: String,
      enum: [
        "open",
        "business_responded",
        "under_review",
        "resolved_refunded",
        "resolved_partial",
        "rejected",
      ],
      default: "open",
      index: true,
    },
    businessResponse: { type: String, default: "", trim: true, maxlength: 1500 },
    businessRespondedAt: { type: Date, default: null },
    adminResolutionNote: {
      type: String,
      default: "",
      trim: true,
      maxlength: 1500,
    },
    resolvedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

DisputeSchema.index({ businessId: 1, status: 1, createdAt: -1 });
DisputeSchema.index({ customerId: 1, createdAt: -1 });

export const Dispute: Model<IDispute> =
  mongoose.models.Dispute || mongoose.model<IDispute>("Dispute", DisputeSchema);
