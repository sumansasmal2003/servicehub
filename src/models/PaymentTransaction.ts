import mongoose, { Schema, type Document, type Model } from "mongoose";

export type PaymentTargetType =
  | "invoice"
  | "order"
  | "order_group"
  | "booking"
  | "amc_subscription"
  | "sponsored_campaign"
  | "business_subscription";

export type PaymentTxStatus = "created" | "captured" | "failed" | "refunded";

export interface IPaymentTransaction extends Document {
  receiptNumber: string;
  gateway: "razorpay";
  gatewayOrderId: string;
  gatewayPaymentId: string;
  gatewaySignature: string;
  targetType: PaymentTargetType;
  targetId: mongoose.Types.ObjectId;
  targetIds: mongoose.Types.ObjectId[];
  orderGroupId: string;
  businessId: mongoose.Types.ObjectId;
  customerId: mongoose.Types.ObjectId | null;
  payerName: string;
  payerEmail: string;
  payerPhone: string;
  amount: number; // INR
  amountPaise: number;
  currency: string;
  method: string;
  status: PaymentTxStatus;
  failureReason: string;
  webhookEventIds: string[];
  capturedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentTransactionSchema = new Schema<IPaymentTransaction>(
  {
    receiptNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    gateway: {
      type: String,
      enum: ["razorpay"],
      default: "razorpay",
    },
    gatewayOrderId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    gatewayPaymentId: {
      type: String,
      default: "",
      index: true,
    },
    gatewaySignature: {
      type: String,
      default: "",
    },
    targetType: {
      type: String,
      enum: [
        "invoice",
        "order",
        "order_group",
        "booking",
        "amc_subscription",
        "sponsored_campaign",
        "business_subscription",
      ],
      required: true,
      index: true,
    },
    targetId: {
      type: Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    targetIds: {
      type: [Schema.Types.ObjectId],
      default: [],
    },
    orderGroupId: {
      type: String,
      trim: true,
      default: "",
      index: true,
    },
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    payerName: { type: String, trim: true, default: "" },
    payerEmail: { type: String, trim: true, default: "" },
    payerPhone: { type: String, trim: true, default: "" },
    amount: { type: Number, required: true, min: 1 },
    amountPaise: { type: Number, required: true, min: 100 },
    currency: { type: String, default: "INR" },
    method: { type: String, default: "" },
    status: {
      type: String,
      enum: ["created", "captured", "failed", "refunded"],
      default: "created",
      index: true,
    },
    failureReason: { type: String, default: "" },
    webhookEventIds: { type: [String], default: [] },
    capturedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

PaymentTransactionSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });

export const PaymentTransaction: Model<IPaymentTransaction> =
  mongoose.models.PaymentTransaction ||
  mongoose.model<IPaymentTransaction>(
    "PaymentTransaction",
    PaymentTransactionSchema
  );
