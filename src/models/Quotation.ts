import mongoose, { Schema, model, models, type Document, type Types } from "mongoose";

export type BillingLineItemType = "service" | "product" | "labor" | "other";

export interface IBillingLineItem {
  description: string;
  itemType: BillingLineItemType;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  taxAmount: number;
  lineTotal: number;
}

export type QuotationStatus =
  | "draft"
  | "sent"
  | "approved"
  | "rejected"
  | "revision_requested"
  | "converted";

export interface IQuotation extends Document {
  _id: Types.ObjectId;
  quoteNumber: string;
  businessId: Types.ObjectId;
  crmCustomerId?: Types.ObjectId | null;
  customerUserId?: Types.ObjectId | null;
  customerSnapshot: {
    name: string;
    email: string;
    phone: string;
    address: string;
    gstNumber?: string;
  };
  title: string;
  lineItems: IBillingLineItem[];
  subtotal: number;
  discountAmount: number;
  taxTotal: number;
  grandTotal: number;
  validUntil: string;
  notes: string;
  terms: string;
  status: QuotationStatus;
  sentAt?: Date | null;
  respondedAt?: Date | null;
  customerFeedback: string;
  convertedInvoiceId?: Types.ObjectId | null;
  bookingId?: Types.ObjectId | null;
  issuedByRole?: "business" | "technician";
  issuedByUserId?: Types.ObjectId | null;
  couponCode?: string;
  couponDiscount?: number;
  referralCreditUsed?: number;
  finalPayableAmount?: number;
  createdAt: Date;
  updatedAt: Date;
}

const BillingLineItemSchema = new Schema<IBillingLineItem>(
  {
    description: { type: String, required: true, trim: true, maxlength: 240 },
    itemType: {
      type: String,
      enum: ["service", "product", "labor", "other"],
      default: "service",
    },
    quantity: { type: Number, required: true, min: 0.01 },
    unitPrice: { type: Number, required: true, min: 0 },
    taxRate: { type: Number, default: 0, min: 0, max: 28 },
    taxAmount: { type: Number, default: 0, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const QuotationSchema = new Schema<IQuotation>(
  {
    quoteNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true,
    },
    crmCustomerId: {
      type: Schema.Types.ObjectId,
      ref: "BusinessCustomer",
      default: null,
    },
    customerUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    customerSnapshot: {
      name: { type: String, required: true, trim: true },
      email: { type: String, required: true, lowercase: true, trim: true },
      phone: { type: String, default: "", trim: true },
      address: { type: String, default: "", trim: true },
      gstNumber: { type: String, default: "", trim: true },
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    lineItems: {
      type: [BillingLineItemSchema],
      required: true,
      validate: [(v: unknown[]) => v.length > 0, "At least one line item is required"],
    },
    subtotal: { type: Number, required: true, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    taxTotal: { type: Number, default: 0, min: 0 },
    grandTotal: { type: Number, required: true, min: 0 },
    validUntil: { type: String, required: true, trim: true },
    notes: { type: String, default: "", maxlength: 1000 },
    terms: {
      type: String,
      default: "50% advance upon approval; balance due upon service completion.",
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: [
        "draft",
        "sent",
        "approved",
        "rejected",
        "revision_requested",
        "converted",
      ],
      default: "draft",
      index: true,
    },
    sentAt: { type: Date, default: null },
    respondedAt: { type: Date, default: null },
    customerFeedback: { type: String, default: "", maxlength: 800 },
    bookingId: {
      type: Schema.Types.ObjectId,
      ref: "Booking",
      default: null,
      index: true,
    },
    convertedInvoiceId: {
      type: Schema.Types.ObjectId,
      ref: "Invoice",
      default: null,
    },
    issuedByRole: {
      type: String,
      enum: ["business", "technician"],
      default: "business",
    },
    issuedByUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    couponCode: { type: String, trim: true, uppercase: true, default: "" },
    couponDiscount: { type: Number, default: 0, min: 0 },
    referralCreditUsed: { type: Number, default: 0, min: 0 },
    finalPayableAmount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

QuotationSchema.index({ businessId: 1, quoteNumber: 1 }, { unique: true });
QuotationSchema.index({ businessId: 1, status: 1, createdAt: -1 });

export const Quotation =
  (models.Quotation as mongoose.Model<IQuotation>) ||
  model<IQuotation>("Quotation", QuotationSchema);
