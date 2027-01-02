import mongoose, { Schema, model, models, type Document, type Types } from "mongoose";

export type KycStatus = "pending" | "approved" | "rejected";

export interface BusinessGeoPoint {
  type: "Point";
  coordinates: [number, number]; // [longitude, latitude]
}

export interface IBusiness extends Document {
  _id: Types.ObjectId;
  ownerId: Types.ObjectId;
  sectorId: Types.ObjectId;
  name: string;
  slug: string;
  description: string;
  logoUrl: string;
  contactEmail: string;
  contactPhone: string;
  website: string;
  pendingPayoutBalance: number;
  address: {
    line1: string;
    line2?: string;
    city: string;
    state: string;
    pincode: string;
  };
  storeLocation?: BusinessGeoPoint;
  servicePincodes: string[];
  kyc: {
    status: KycStatus;
    gstNumber: string;
    panNumber: string;
    tradeLicenseNumber: string;
    documentUrls: string[];
    rejectionReason: string;
    reviewedBy?: Types.ObjectId | null;
    reviewedAt?: Date | null;
  };
  taxConfig: {
    isGstRegistered: boolean;
    defaultTaxRate: number;
    invoicePrefix: string;
    nextInvoiceSeq: number;
    quotePrefix: string;
    nextQuoteSeq: number;
  };
  commissionOverride?: number | null;
  walletBalance: number;
  ratingAvg: number;
  ratingCount: number;
  isActive: boolean;
  suspensionReason: string;
  suspendedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const StoreGeoPointSchema = new Schema<BusinessGeoPoint>(
  {
    type: {
      type: String,
      enum: ["Point"],
      required: true,
      default: "Point",
    },
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (v: number[]) =>
          Array.isArray(v) &&
          v.length === 2 &&
          v[0] >= -180 &&
          v[0] <= 180 &&
          v[1] >= -90 &&
          v[1] <= 90,
        message: "Invalid [longitude, latitude] coordinates",
      },
    },
  },
  { _id: false }
);

const BusinessSchema = new Schema<IBusiness>(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    sectorId: {
      type: Schema.Types.ObjectId,
      ref: "Sector",
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
    logoUrl: {
      type: String,
      trim: true,
      default: "",
    },
    contactEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    contactPhone: {
      type: String,
      required: true,
      trim: true,
    },
    website: {
      type: String,
      trim: true,
      default: "",
      maxlength: 200,
    },
    address: {
      line1: { type: String, required: true, trim: true },
      line2: { type: String, trim: true, default: "" },
      city: { type: String, required: true, trim: true },
      state: { type: String, required: true, trim: true },
      pincode: { type: String, required: true, trim: true },
    },
    storeLocation: {
      type: StoreGeoPointSchema,
      default: undefined,
    },
    servicePincodes: {
      type: [String],
      default: [],
      index: true,
    },
    kyc: {
      status: {
        type: String,
        enum: ["pending", "approved", "rejected"],
        default: "pending",
        index: true,
      },
      gstNumber: { type: String, trim: true, uppercase: true, default: "" },
      panNumber: { type: String, trim: true, uppercase: true, default: "" },
      tradeLicenseNumber: { type: String, trim: true, default: "" },
      documentUrls: { type: [String], default: [] },
      rejectionReason: { type: String, trim: true, default: "", maxlength: 500 },
      reviewedBy: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },
      reviewedAt: { type: Date, default: null },
    },
    taxConfig: {
      isGstRegistered: { type: Boolean, default: false },
      defaultTaxRate: { type: Number, default: 18, min: 0, max: 28 },
      invoicePrefix: {
        type: String,
        trim: true,
        uppercase: true,
        default: "INV",
      },
      nextInvoiceSeq: { type: Number, default: 1001, min: 1 },
      quotePrefix: {
        type: String,
        trim: true,
        uppercase: true,
        default: "QTN",
      },
      nextQuoteSeq: { type: Number, default: 1001, min: 1 },
    },
    commissionOverride: {
      type: Number,
      min: 0,
      max: 50,
      default: null,
    },
    walletBalance: {
      type: Number,
      default: 0,
      min: 0,
    },
    ratingAvg: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    ratingCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    suspensionReason: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
    suspendedAt: {
      type: Date,
      default: null,
    },
    pendingPayoutBalance: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

BusinessSchema.index({ storeLocation: "2dsphere" }, { sparse: true });
BusinessSchema.index({ isActive: 1, "kyc.status": 1, sectorId: 1 });

export const Business =
  (models.Business as mongoose.Model<IBusiness>) ||
  model<IBusiness>("Business", BusinessSchema);
