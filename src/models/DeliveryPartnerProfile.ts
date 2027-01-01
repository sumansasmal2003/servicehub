import mongoose, { Schema, model, models, type Document, type Types } from "mongoose";

export type DeliveryApprovalStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "suspended";

export type DeliveryVehicleType =
  | "bicycle"
  | "two_wheeler"
  | "three_wheeler"
  | "mini_truck";

export type DeliveryAvailability = "online" | "busy" | "offline";
export type DeliveryPayoutType = "fixed_per_delivery" | "base_plus_km";

export interface GeoPoint {
  type: "Point";
  coordinates: [number, number]; // [longitude, latitude]
}

export interface IDeliveryPartnerProfile extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  businessId: Types.ObjectId;
  approvalStatus: DeliveryApprovalStatus;
  rejectionReason: string;
  approvedBy?: Types.ObjectId | null;
  approvedAt?: Date | null;

  kyc: {
    panNumberEncrypted: string;
    panMasked: string;
    aadhaarNumberEncrypted: string;
    aadhaarLast4: string;
    aadhaarMasked: string;
    drivingLicenseNumber: string;
    dateOfBirth: string;
  };

  vehicle: {
    vehicleType: DeliveryVehicleType;
    vehicleNumber: string;
    vehicleModel: string;
  };

  bankDetails: {
    accountHolderName: string;
    bankName: string;
    accountNumberEncrypted: string;
    accountNumberLast4: string;
    accountNumberMasked: string;
    ifscCode: string;
    upiId: string;
    preferredMethod: "bank_transfer" | "upi";
  };

  address: {
    line1: string;
    city: string;
    state: string;
    pincode: string;
  };

  servicePincodes: string[];
  maxRadiusKm: number;
  currentLocation?: GeoPoint | null;
  locationUpdatedAt?: Date | null;

  availabilityStatus: DeliveryAvailability;
  activeOrderCount: number;
  maxConcurrentOrders: number;

  payoutType: DeliveryPayoutType;
  basePayoutAmount: number;
  perKmRate: number;

  codCashInHand: number;
  codCashLimit: number;
  totalCodCollected: number;
  totalCodRemitted: number;
  lastCodRemittedAt: Date | null;

  walletBalance: number;
  totalDeliveriesCompleted: number;
  ratingAvg: number;
  ratingCount: number;
  isActive: boolean;

  createdAt: Date;
  updatedAt: Date;
}

const GeoPointSchema = new Schema<GeoPoint>(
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

const DeliveryPartnerProfileSchema = new Schema<IDeliveryPartnerProfile>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true,
    },
    approvalStatus: {
      type: String,
      enum: ["pending", "approved", "rejected", "suspended"],
      default: "pending",
      index: true,
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
    approvedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    kyc: {
      panNumberEncrypted: { type: String, required: true, select: false },
      panMasked: { type: String, required: true, trim: true, uppercase: true },
      aadhaarNumberEncrypted: { type: String, required: true, select: false },
      aadhaarLast4: { type: String, required: true, trim: true },
      aadhaarMasked: { type: String, required: true, trim: true },
      drivingLicenseNumber: {
        type: String,
        trim: true,
        uppercase: true,
        default: "",
      },
      dateOfBirth: { type: String, trim: true, default: "" },
    },
    vehicle: {
      vehicleType: {
        type: String,
        enum: ["bicycle", "two_wheeler", "three_wheeler", "mini_truck"],
        required: true,
        default: "two_wheeler",
      },
      vehicleNumber: {
        type: String,
        trim: true,
        uppercase: true,
        default: "",
      },
      vehicleModel: { type: String, trim: true, default: "" },
    },
    bankDetails: {
      accountHolderName: {
        type: String,
        required: true,
        trim: true,
        maxlength: 120,
      },
      bankName: { type: String, required: true, trim: true, maxlength: 120 },
      accountNumberEncrypted: { type: String, required: true, select: false },
      accountNumberLast4: { type: String, required: true, trim: true },
      accountNumberMasked: { type: String, required: true, trim: true },
      ifscCode: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        maxlength: 20,
      },
      upiId: { type: String, trim: true, default: "", maxlength: 120 },
      preferredMethod: {
        type: String,
        enum: ["bank_transfer", "upi"],
        default: "bank_transfer",
      },
    },
    address: {
      line1: { type: String, required: true, trim: true },
      city: { type: String, required: true, trim: true },
      state: { type: String, required: true, trim: true },
      pincode: { type: String, required: true, trim: true },
    },
    servicePincodes: {
      type: [String],
      default: [],
      index: true,
    },
    maxRadiusKm: {
      type: Number,
      default: 12,
      min: 1,
      max: 100,
    },
    currentLocation: {
      type: GeoPointSchema,
      default: null,
    },
    locationUpdatedAt: {
      type: Date,
      default: null,
    },
    availabilityStatus: {
      type: String,
      enum: ["online", "busy", "offline"],
      default: "offline",
      index: true,
    },
    activeOrderCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxConcurrentOrders: {
      type: Number,
      default: 3,
      min: 1,
      max: 15,
    },
    payoutType: {
      type: String,
      enum: ["fixed_per_delivery", "base_plus_km"],
      default: "fixed_per_delivery",
    },
    basePayoutAmount: {
      type: Number,
      default: 40,
      min: 0,
    },
    perKmRate: {
      type: Number,
      default: 6,
      min: 0,
    },
    walletBalance: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalDeliveriesCompleted: {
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
    codCashInHand: { type: Number, default: 0, min: 0 },
    codCashLimit: { type: Number, default: 5000, min: 0 },
    totalCodCollected: { type: Number, default: 0, min: 0 },
    totalCodRemitted: { type: Number, default: 0, min: 0 },
    lastCodRemittedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

DeliveryPartnerProfileSchema.index(
  { userId: 1, businessId: 1 },
  { unique: true }
);
DeliveryPartnerProfileSchema.index({
  businessId: 1,
  approvalStatus: 1,
  availabilityStatus: 1,
});
DeliveryPartnerProfileSchema.index({ currentLocation: "2dsphere" });

export const DeliveryPartnerProfile =
  (models.DeliveryPartnerProfile as mongoose.Model<IDeliveryPartnerProfile>) ||
  model<IDeliveryPartnerProfile>(
    "DeliveryPartnerProfile",
    DeliveryPartnerProfileSchema
  );
