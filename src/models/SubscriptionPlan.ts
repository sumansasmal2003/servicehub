import mongoose, { Schema, model, models, type Document, type Types } from "mongoose";
import type { IBusinessEntitlements, SubscriptionPlanCode } from "@/models/Business";

export interface ISubscriptionPlan extends Document {
  _id: Types.ObjectId;
  code: SubscriptionPlanCode;
  name: string;
  tagline: string;
  description: string;
  monthlyPrice: number; // INR excl. GST
  annualPrice: number; // INR excl. GST
  taxRate: number; // default 18%
  commissionRateCap: number | null; // null = sector default
  entitlements: IBusinessEntitlements;
  featuresList: string[];
  isActive: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

const SubscriptionPlanSchema = new Schema<ISubscriptionPlan>(
  {
    code: {
      type: String,
      enum: ["starter", "pro", "enterprise"],
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    tagline: { type: String, trim: true, default: "", maxlength: 140 },
    description: { type: String, trim: true, default: "", maxlength: 600 },
    monthlyPrice: { type: Number, required: true, min: 0 },
    annualPrice: { type: Number, required: true, min: 0 },
    taxRate: { type: Number, default: 18, min: 0, max: 28 },
    commissionRateCap: { type: Number, min: 0, max: 50, default: null },
    entitlements: {
      priorityDispatchAnalytics: { type: Boolean, default: false },
      brandedPdf: { type: Boolean, default: false },
      boostDiscountPercent: { type: Number, default: 0, min: 0, max: 50 },
      monthlyFreeBoosts: { type: Number, default: 0, min: 0 },
      partnerBadgeLabel: { type: String, trim: true, default: "" },
    },
    featuresList: { type: [String], default: [] },
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

SubscriptionPlanSchema.index({ isActive: 1, sortOrder: 1 });

export const SubscriptionPlan =
  (models.SubscriptionPlan as mongoose.Model<ISubscriptionPlan>) ||
  model<ISubscriptionPlan>("SubscriptionPlan", SubscriptionPlanSchema);
