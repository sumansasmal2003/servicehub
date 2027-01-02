import mongoose, { Schema, type Document, type Model } from "mongoose";

export type CreditNoteGstr1Bucket = "CDNR" | "CDNUR" | "B2CS_ADJ";

export interface ICreditNote extends Document {
  creditNoteNumber: string;
  businessId: mongoose.Types.ObjectId;
  customerId: mongoose.Types.ObjectId;
  disputeId: mongoose.Types.ObjectId | null;
  invoiceId: mongoose.Types.ObjectId | null;
  originalInvoiceNumber: string;
  originalInvoiceDate: Date;
  sourceType: "order" | "booking";
  sourceId: mongoose.Types.ObjectId;
  referenceNumber: string;
  gstr1Bucket: CreditNoteGstr1Bucket;
  supplierGstin: string;
  recipientGstin: string;
  recipientName: string;
  placeOfSupply: string;
  isInterState: boolean;
  reason: string;
  taxRate: number;
  taxableValue: number;
  igstAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  cessAmount: number;
  noteValue: number;
  issuedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const CreditNoteSchema = new Schema<ICreditNote>(
  {
    creditNoteNumber: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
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
      required: true,
      index: true,
    },
    disputeId: {
      type: Schema.Types.ObjectId,
      ref: "Dispute",
      default: null,
      index: true,
    },
    invoiceId: {
      type: Schema.Types.ObjectId,
      ref: "Invoice",
      default: null,
      index: true,
    },
    originalInvoiceNumber: { type: String, required: true, trim: true },
    originalInvoiceDate: { type: Date, required: true },
    sourceType: {
      type: String,
      enum: ["order", "booking"],
      required: true,
    },
    sourceId: { type: Schema.Types.ObjectId, required: true },
    referenceNumber: { type: String, required: true, trim: true },
    gstr1Bucket: {
      type: String,
      enum: ["CDNR", "CDNUR", "B2CS_ADJ"],
      required: true,
      index: true,
    },
    supplierGstin: { type: String, default: "UNREGISTERED", trim: true },
    recipientGstin: { type: String, default: "", trim: true, uppercase: true },
    recipientName: { type: String, required: true, trim: true },
    placeOfSupply: { type: String, required: true, trim: true },
    isInterState: { type: Boolean, default: false },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    taxRate: { type: Number, default: 0, min: 0 },
    taxableValue: { type: Number, required: true, min: 0 },
    igstAmount: { type: Number, default: 0, min: 0 },
    cgstAmount: { type: Number, default: 0, min: 0 },
    sgstAmount: { type: Number, default: 0, min: 0 },
    cessAmount: { type: Number, default: 0, min: 0 },
    noteValue: { type: Number, required: true, min: 0 },
    issuedAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

CreditNoteSchema.index({ businessId: 1, issuedAt: 1 });

export const CreditNote: Model<ICreditNote> =
  mongoose.models.CreditNote ||
  mongoose.model<ICreditNote>("CreditNote", CreditNoteSchema);
