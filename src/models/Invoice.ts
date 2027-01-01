import mongoose, { Schema, model, models, type Document, type Types } from "mongoose";
import type { IBillingLineItem } from "./Quotation";
import { randomBytes } from "crypto";

export type InvoiceSourceType = "quotation" | "booking" | "order" | "manual";
export type InvoiceStatus = "unpaid" | "partial" | "paid" | "overdue" | "void";

export interface IInvoicePayment {
  amount: number;
  method: "cash" | "upi" | "bank_transfer" | "card" | "online";
  reference?: string;
  recordedAt: Date;
}

export interface IInvoice extends Document {
  _id: Types.ObjectId;
  invoiceNumber: string;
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
  sourceType: InvoiceSourceType;
  sourceId?: Types.ObjectId | null;
  title: string;
  lineItems: IBillingLineItem[];
  subtotal: number;
  discountAmount: number;
  taxTotal: number;
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
  dueDate: string;
  status: InvoiceStatus;
  payments: IInvoicePayment[];
  paidAt?: Date | null;
  notes: string;
  terms: string;
  paymentToken: string;
  createdAt: Date;
  updatedAt: Date;
}

const InvoiceLineItemSchema = new Schema<IBillingLineItem>(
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

const PaymentRecordSchema = new Schema<IInvoicePayment>(
  {
    amount: { type: Number, required: true, min: 0.01 },
    method: {
      type: String,
      enum: ["cash", "upi", "bank_transfer", "card", "online"],
      default: "upi",
    },
    reference: { type: String, trim: true, default: "" },
    recordedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const InvoiceSchema = new Schema<IInvoice>(
  {
    invoiceNumber: {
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
    sourceType: {
      type: String,
      enum: ["quotation", "booking", "order", "manual"],
      default: "manual",
    },
    sourceId: {
      type: Schema.Types.ObjectId,
      default: null,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    lineItems: {
      type: [InvoiceLineItemSchema],
      required: true,
    },
    subtotal: { type: Number, required: true, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    taxTotal: { type: Number, default: 0, min: 0 },
    grandTotal: { type: Number, required: true, min: 0 },
    amountPaid: { type: Number, default: 0, min: 0 },
    balanceDue: { type: Number, required: true, min: 0 },
    dueDate: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["unpaid", "partial", "paid", "overdue", "void"],
      default: "unpaid",
      index: true,
    },
    payments: {
      type: [PaymentRecordSchema],
      default: [],
    },
    paidAt: { type: Date, default: null },
    notes: { type: String, default: "", maxlength: 1000 },
    terms: {
      type: String,
      default: "Payment due within 7 days of invoice issue date.",
      maxlength: 1000,
    },
    paymentToken: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
      default: () => randomBytes(18).toString("hex"),
    },
  },
  { timestamps: true }
);

InvoiceSchema.index({ businessId: 1, invoiceNumber: 1 }, { unique: true });
InvoiceSchema.index({ businessId: 1, status: 1, createdAt: -1 });
InvoiceSchema.index({ customerUserId: 1, createdAt: -1 });

export const Invoice =
  (models.Invoice as mongoose.Model<IInvoice>) ||
  model<IInvoice>("Invoice", InvoiceSchema);
