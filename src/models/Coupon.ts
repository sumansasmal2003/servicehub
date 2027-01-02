import mongoose, { Schema, type Document, type Model } from "mongoose";

export type CouponScope = "business" | "platform";
export type CouponDiscountType = "percent" | "flat";
export type CouponAppliesTo = "all" | "products" | "services";

export interface ICoupon extends Document {
  code: string;
  scope: CouponScope;
  businessId: mongoose.Types.ObjectId | null;
  title: string;
  description: string;
  discountType: CouponDiscountType;
  discountValue: number;
  maxDiscountAmount: number; // 0 = uncapped (used when discountType === "percent")
  minOrderAmount: number;
  applicableTo: CouponAppliesTo;
  usageLimitTotal: number; // 0 = unlimited
  usageLimitPerUser: number; // 0 = unlimited
  usedCount: number;
  startsAt: Date;
  expiresAt: Date | null;
  isPublic: boolean;
  isActive: boolean;
  createdBy: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const CouponSchema = new Schema<ICoupon>(
  {
    code: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      maxlength: 32,
      index: true,
    },
    scope: {
      type: String,
      enum: ["business", "platform"],
      default: "business",
      index: true,
    },
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      default: null,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: 400,
    },
    discountType: {
      type: String,
      enum: ["percent", "flat"],
      required: true,
    },
    discountValue: {
      type: Number,
      required: true,
      min: 1,
    },
    maxDiscountAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    minOrderAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    applicableTo: {
      type: String,
      enum: ["all", "products", "services"],
      default: "all",
    },
    usageLimitTotal: {
      type: Number,
      default: 0,
      min: 0,
    },
    usageLimitPerUser: {
      type: Number,
      default: 1,
      min: 0,
    },
    usedCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    startsAt: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      default: null,
      index: true,
    },
    isPublic: {
      type: Boolean,
      default: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

// Same code cannot repeat within the same business (or platform-wide when businessId is null)
CouponSchema.index({ businessId: 1, code: 1 }, { unique: true });

export const Coupon: Model<ICoupon> =
  mongoose.models.Coupon || mongoose.model<ICoupon>("Coupon", CouponSchema);
