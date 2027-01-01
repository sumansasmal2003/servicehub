import mongoose, { Schema, type Document, type Model } from "mongoose";

export type CodSettlementMethod =
  | "cash_handover"
  | "upi_transfer"
  | "bank_deposit"
  | "wallet_offset";

export type CodSettlementStatus = "submitted" | "verified" | "rejected";

export interface ICodSettlement extends Document {
  settlementNumber: string;
  businessId: mongoose.Types.ObjectId;
  deliveryPartnerProfileId: mongoose.Types.ObjectId;
  riderUserId: mongoose.Types.ObjectId;
  amount: number;
  method: CodSettlementMethod;
  referenceNumber: string;
  notes: string;
  status: CodSettlementStatus;
  initiatedBy: "delivery_partner" | "business_owner";
  verifiedByUserId: mongoose.Types.ObjectId | null;
  verifiedAt: Date | null;
  rejectionReason: string;
  cashBalanceBefore: number;
  cashBalanceAfter: number | null;
  createdAt: Date;
  updatedAt: Date;
}

const CodSettlementSchema = new Schema<ICodSettlement>(
  {
    settlementNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true,
    },
    deliveryPartnerProfileId: {
      type: Schema.Types.ObjectId,
      ref: "DeliveryPartnerProfile",
      required: true,
      index: true,
    },
    riderUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 1,
    },
    method: {
      type: String,
      enum: ["cash_handover", "upi_transfer", "bank_deposit", "wallet_offset"],
      required: true,
    },
    referenceNumber: {
      type: String,
      trim: true,
      default: "",
      maxlength: 120,
    },
    notes: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
    status: {
      type: String,
      enum: ["submitted", "verified", "rejected"],
      default: "submitted",
      index: true,
    },
    initiatedBy: {
      type: String,
      enum: ["delivery_partner", "business_owner"],
      default: "delivery_partner",
    },
    verifiedByUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
    cashBalanceBefore: {
      type: Number,
      default: 0,
    },
    cashBalanceAfter: {
      type: Number,
      default: null,
    },
  },
  { timestamps: true }
);

CodSettlementSchema.index({ businessId: 1, status: 1, createdAt: -1 });
CodSettlementSchema.index({ riderUserId: 1, createdAt: -1 });

export const CodSettlement: Model<ICodSettlement> =
  mongoose.models.CodSettlement ||
  mongoose.model<ICodSettlement>("CodSettlement", CodSettlementSchema);
