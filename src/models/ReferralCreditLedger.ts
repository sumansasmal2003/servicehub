import mongoose, { Schema, type Document, type Model } from "mongoose";

export type CreditLedgerType =
  | "signup_bonus"
  | "referral_reward"
  | "checkout_redeem"
  | "refund_restore";

export interface IReferralCreditLedger extends Document {
  userId: mongoose.Types.ObjectId;
  type: CreditLedgerType;
  amount: number; // +INR for credits earned, -INR for credits spent
  balanceAfter: number;
  referenceType: "referral" | "order" | "booking" | "system";
  referenceId: string;
  counterpartyUserId: mongoose.Types.ObjectId | null;
  note: string;
  createdAt: Date;
}

const ReferralCreditLedgerSchema = new Schema<IReferralCreditLedger>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: [
        "signup_bonus",
        "referral_reward",
        "checkout_redeem",
        "refund_restore",
      ],
      required: true,
    },
    amount: { type: Number, required: true },
    balanceAfter: { type: Number, required: true, min: 0 },
    referenceType: {
      type: String,
      enum: ["referral", "order", "booking", "system"],
      default: "system",
    },
    referenceId: { type: String, default: "" },
    counterpartyUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    note: { type: String, trim: true, default: "", maxlength: 300 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

ReferralCreditLedgerSchema.index({ userId: 1, createdAt: -1 });

export const ReferralCreditLedger: Model<IReferralCreditLedger> =
  mongoose.models.ReferralCreditLedger ||
  mongoose.model<IReferralCreditLedger>(
    "ReferralCreditLedger",
    ReferralCreditLedgerSchema
  );
