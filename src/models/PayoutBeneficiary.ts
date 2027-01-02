import mongoose, { Schema, type Document, type Model } from "mongoose";

export type PayoutOwnerType = "business" | "technician" | "delivery";
export type PayoutPreferredMode = "bank_transfer" | "upi";

export interface IPayoutBeneficiary extends Document {
  ownerType: PayoutOwnerType;
  ownerId: mongoose.Types.ObjectId;
  ownerUserId: mongoose.Types.ObjectId;
  preferredMode: PayoutPreferredMode;
  accountHolderName: string;
  bankName: string;
  accountNumber: string;
  accountLast4: string;
  ifscCode: string;
  upiId: string;
  isVerified: boolean;
  updatedAt: Date;
  createdAt: Date;
}

const PayoutBeneficiarySchema = new Schema<IPayoutBeneficiary>(
  {
    ownerType: {
      type: String,
      enum: ["business", "technician", "delivery"],
      required: true,
      index: true,
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    ownerUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    preferredMode: {
      type: String,
      enum: ["bank_transfer", "upi"],
      default: "bank_transfer",
    },
    accountHolderName: { type: String, trim: true, default: "", maxlength: 120 },
    bankName: { type: String, trim: true, default: "", maxlength: 120 },
    accountNumber: { type: String, trim: true, default: "", maxlength: 24 },
    accountLast4: { type: String, trim: true, default: "", maxlength: 4 },
    ifscCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: "",
      maxlength: 11,
    },
    upiId: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
      maxlength: 100,
    },
    isVerified: { type: Boolean, default: false },
  },
  { timestamps: true }
);

PayoutBeneficiarySchema.index({ ownerType: 1, ownerId: 1 }, { unique: true });

export const PayoutBeneficiary: Model<IPayoutBeneficiary> =
  mongoose.models.PayoutBeneficiary ||
  mongoose.model<IPayoutBeneficiary>(
    "PayoutBeneficiary",
    PayoutBeneficiarySchema
  );
