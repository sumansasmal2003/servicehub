import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface ICommissionInvoiceDispatch extends Document {
  businessId: mongoose.Types.ObjectId;
  month: string; // YYYY-MM
  invoiceNumber: string;
  recipientEmail: string;
  taxableCommission: number;
  gstAmount: number;
  grandTotal: number;
  ecomTcsAmount: number;
  status: "sent" | "failed";
  sentAt: Date | null;
  errorMessage: string;
  triggeredBy: "cron" | "admin";
  createdAt: Date;
  updatedAt: Date;
}

const CommissionInvoiceDispatchSchema = new Schema<ICommissionInvoiceDispatch>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true,
    },
    month: {
      type: String,
      required: true,
      trim: true,
      match: /^\d{4}-(0[1-9]|1[0-2])$/,
      index: true,
    },
    invoiceNumber: {
      type: String,
      required: true,
      trim: true,
    },
    recipientEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    taxableCommission: { type: Number, required: true, min: 0 },
    gstAmount: { type: Number, required: true, min: 0 },
    grandTotal: { type: Number, required: true, min: 0 },
    ecomTcsAmount: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ["sent", "failed"],
      required: true,
      index: true,
    },
    sentAt: { type: Date, default: null },
    errorMessage: { type: String, default: "", maxlength: 500 },
    triggeredBy: {
      type: String,
      enum: ["cron", "admin"],
      default: "cron",
    },
  },
  { timestamps: true }
);

CommissionInvoiceDispatchSchema.index(
  { businessId: 1, month: 1 },
  { unique: true }
);

export const CommissionInvoiceDispatch: Model<ICommissionInvoiceDispatch> =
  mongoose.models.CommissionInvoiceDispatch ||
  mongoose.model<ICommissionInvoiceDispatch>(
    "CommissionInvoiceDispatch",
    CommissionInvoiceDispatchSchema
  );
