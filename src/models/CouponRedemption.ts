import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface ICouponRedemption extends Document {
  couponId: mongoose.Types.ObjectId;
  code: string;
  userId: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId | null;
  targetType: "order" | "booking";
  targetId: mongoose.Types.ObjectId;
  orderNumber: string;
  discountAmount: number;
  createdAt: Date;
}

const CouponRedemptionSchema = new Schema<ICouponRedemption>(
  {
    couponId: {
      type: Schema.Types.ObjectId,
      ref: "Coupon",
      required: true,
      index: true,
    },
    code: { type: String, required: true, uppercase: true, trim: true },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      default: null,
    },
    targetType: {
      type: String,
      enum: ["order", "booking"],
      required: true,
    },
    targetId: {
      type: Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    orderNumber: { type: String, default: "" },
    discountAmount: { type: Number, required: true, min: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

CouponRedemptionSchema.index({ couponId: 1, userId: 1 });

export const CouponRedemption: Model<ICouponRedemption> =
  mongoose.models.CouponRedemption ||
  mongoose.model<ICouponRedemption>("CouponRedemption", CouponRedemptionSchema);
