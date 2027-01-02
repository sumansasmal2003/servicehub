import mongoose, {
  Schema,
  model,
  models,
  type Document,
  type Types,
} from "mongoose";

export type PayoutRecipientType =
  | "business"
  | "technician"
  | "delivery_partner";
export type PayoutMethod = "upi" | "bank_transfer";
export type PayoutStatus = "pending" | "approved" | "paid" | "rejected";

export interface IPayoutRequest extends Document {
  _id: Types.ObjectId;
  payoutNumber: string;
  batchCode: string;
  recipientType: PayoutRecipientType;
  businessId: Types.ObjectId;
  technicianProfileId?: Types.ObjectId | null;
  deliveryPartnerProfileId?: Types.ObjectId | null;
  requestedByUserId: Types.ObjectId;
  recipientName: string;
  recipientEmail: string;
  amount: number;
  tdsAmount: number;
  netPayableAmount: number;
  method: PayoutMethod;
  payoutDetails: {
    accountHolderName: string;
    upiId: string;
    bankName: string;
    accountNumber: string;
    ifscCode: string;
  };
  status: PayoutStatus;
  transactionReference: string;
  settlementChannel: string;
  adminNotes: string;
  rejectionReason: string;
  processedBy?: Types.ObjectId | null;
  processedAt?: Date | null;
  paidAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const PayoutRequestSchema = new Schema<IPayoutRequest>(
  {
    payoutNumber: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    batchCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: "",
      index: true,
    },
    recipientType: {
      type: String,
      enum: ["business", "technician", "delivery_partner"],
      required: true,
      index: true,
    },
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true,
    },
    technicianProfileId: {
      type: Schema.Types.ObjectId,
      ref: "TechnicianProfile",
      default: null,
      index: true,
    },
    deliveryPartnerProfileId: {
      type: Schema.Types.ObjectId,
      ref: "DeliveryPartnerProfile",
      default: null,
      index: true,
    },
    requestedByUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    recipientName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    recipientEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 100,
    },
    tdsAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    netPayableAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    method: {
      type: String,
      enum: ["upi", "bank_transfer"],
      required: true,
    },
    payoutDetails: {
      accountHolderName: {
        type: String,
        required: true,
        trim: true,
        maxlength: 120,
      },
      upiId: { type: String, trim: true, default: "", maxlength: 120 },
      bankName: { type: String, trim: true, default: "", maxlength: 120 },
      accountNumber: { type: String, trim: true, default: "", maxlength: 40 },
      ifscCode: {
        type: String,
        trim: true,
        uppercase: true,
        default: "",
        maxlength: 20,
      },
    },
    status: {
      type: String,
      enum: ["pending", "approved", "paid", "rejected"],
      default: "pending",
      index: true,
    },
    transactionReference: {
      type: String,
      trim: true,
      default: "",
      maxlength: 120,
    },
    settlementChannel: {
      type: String,
      trim: true,
      default: "",
      maxlength: 60,
    },
    adminNotes: { type: String, trim: true, default: "", maxlength: 600 },
    rejectionReason: { type: String, trim: true, default: "", maxlength: 600 },
    processedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    processedAt: { type: Date, default: null },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true }
);

PayoutRequestSchema.index({ status: 1, createdAt: -1 });
PayoutRequestSchema.index({ businessId: 1, recipientType: 1, createdAt: -1 });
PayoutRequestSchema.index({ requestedByUserId: 1, createdAt: -1 });

export const PayoutRequest =
  (models.PayoutRequest as mongoose.Model<IPayoutRequest>) ||
  model<IPayoutRequest>("PayoutRequest", PayoutRequestSchema);
