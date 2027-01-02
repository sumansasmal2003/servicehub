import mongoose, { Schema, model, models, type Document, type Types } from "mongoose";

export type SponsoredTargetType = "service" | "product";

export interface ISponsoredPackage extends Document {
  _id: Types.ObjectId;
  code: string;
  label: string;
  targetType: SponsoredTargetType;
  durationDays: 7 | 15 | 30;
  basePrice: number; // INR excl. GST
  taxRate: number; // default 18%
  description: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

const SponsoredPackageSchema = new Schema<ISponsoredPackage>(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    label: { type: String, required: true, trim: true, maxlength: 80 },
    targetType: {
      type: String,
      enum: ["service", "product"],
      required: true,
    },
    durationDays: {
      type: Number,
      enum: [7, 15, 30],
      required: true,
    },
    basePrice: { type: Number, required: true, min: 1 },
    taxRate: { type: Number, default: 18, min: 0, max: 28 },
    description: { type: String, trim: true, default: "", maxlength: 300 },
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

SponsoredPackageSchema.index({ targetType: 1, durationDays: 1, isActive: 1 });

export const SponsoredPackage =
  (models.SponsoredPackage as mongoose.Model<ISponsoredPackage>) ||
  model<ISponsoredPackage>("SponsoredPackage", SponsoredPackageSchema);
