import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface IAmcPlan extends Document {
  businessId: mongoose.Types.ObjectId;
  sectorId: mongoose.Types.ObjectId;
  serviceId: mongoose.Types.ObjectId;
  title: string;
  description: string;
  durationMonths: number;
  totalVisits: number;
  intervalDays: number;
  price: number;
  taxRate: number;
  partsDiscountPercent: number;
  prioritySupport: boolean;
  inclusions: string[];
  isActive: boolean;
  totalSubscribers: number;
  createdAt: Date;
  updatedAt: Date;
}

const AmcPlanSchema = new Schema<IAmcPlan>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true,
    },
    sectorId: {
      type: Schema.Types.ObjectId,
      ref: "Sector",
      required: true,
      index: true,
    },
    serviceId: {
      type: Schema.Types.ObjectId,
      ref: "Service",
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
    durationMonths: {
      type: Number,
      required: true,
      min: 1,
      max: 60,
      default: 12,
    },
    totalVisits: {
      type: Number,
      required: true,
      min: 2,
      max: 52,
      default: 4,
    },
    intervalDays: {
      type: Number,
      required: true,
      min: 7,
      max: 365,
      default: 90,
    },
    price: {
      type: Number,
      required: true,
      min: 1,
    },
    taxRate: {
      type: Number,
      default: 18,
      min: 0,
      max: 28,
    },
    partsDiscountPercent: {
      type: Number,
      default: 0,
      min: 0,
      max: 50,
    },
    prioritySupport: {
      type: Boolean,
      default: true,
    },
    inclusions: {
      type: [String],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    totalSubscribers: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { timestamps: true }
);

AmcPlanSchema.index({ businessId: 1, isActive: 1, createdAt: -1 });

export const AmcPlan: Model<IAmcPlan> =
  mongoose.models.AmcPlan || mongoose.model<IAmcPlan>("AmcPlan", AmcPlanSchema);
