import mongoose, { Schema, model, models, type Document, type Types } from "mongoose";
import type { SponsoredTargetType } from "@/models/SponsoredPackage";

export type SponsoredCampaignStatus =
  | "pending_payment"
  | "active"
  | "paused"
  | "expired"
  | "revoked_by_admin"
  | "cancelled";

export interface ISponsoredCampaign extends Document {
  _id: Types.ObjectId;
  campaignNumber: string;
  businessId: Types.ObjectId;
  ownerUserId: Types.ObjectId;
  sectorId: Types.ObjectId;
  targetType: SponsoredTargetType;
  targetId: Types.ObjectId;
  targetTitleSnapshot: string;
  targetPincodes: string[];
  packageCode: string;
  durationDays: number;
  status: SponsoredCampaignStatus;
  startsAt?: Date | null;
  endsAt?: Date | null;
  baseAmount: number;
  discountAmount: number;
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
  totals: {
    impressions: number;
    uniqueImpressions: number;
    clicks: number;
    uniqueClicks: number;
    conversions: number;
    conversionRevenue: number;
  };
  expiryReminderSent: boolean;
  revokedReason: string;
  revokedByAdminId?: Types.ObjectId | null;
  revokedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const SponsoredCampaignSchema = new Schema<ISponsoredCampaign>(
  {
    campaignNumber: {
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
    sectorId: {
      type: Schema.Types.ObjectId,
      ref: "Sector",
      required: true,
    },
    targetType: {
      type: String,
      enum: ["service", "product"],
      required: true,
    },
    targetId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    targetTitleSnapshot: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    targetPincodes: {
      type: [String],
      default: [],
    },
    packageCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    durationDays: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: [
        "pending_payment",
        "active",
        "paused",
        "expired",
        "revoked_by_admin",
        "cancelled",
      ],
      default: "pending_payment",
      index: true,
    },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    baseAmount: { type: Number, required: true, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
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
    sacCode: { type: String, trim: true, default: "998365" },
    totals: {
      impressions: { type: Number, default: 0, min: 0 },
      uniqueImpressions: { type: Number, default: 0, min: 0 },
      clicks: { type: Number, default: 0, min: 0 },
      uniqueClicks: { type: Number, default: 0, min: 0 },
      conversions: { type: Number, default: 0, min: 0 },
      conversionRevenue: { type: Number, default: 0, min: 0 },
    },
    expiryReminderSent: { type: Boolean, default: false },
    revokedReason: { type: String, trim: true, default: "", maxlength: 500 },
    revokedByAdminId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

SponsoredCampaignSchema.index({
  status: 1,
  targetType: 1,
  sectorId: 1,
  endsAt: 1,
});
SponsoredCampaignSchema.index({
  status: 1,
  targetType: 1,
  targetPincodes: 1,
  endsAt: 1,
});
SponsoredCampaignSchema.index({ businessId: 1, createdAt: -1 });
SponsoredCampaignSchema.index({ targetType: 1, targetId: 1, status: 1 });

export const SponsoredCampaign =
  (models.SponsoredCampaign as mongoose.Model<ISponsoredCampaign>) ||
  model<ISponsoredCampaign>("SponsoredCampaign", SponsoredCampaignSchema);
