import mongoose, { Schema, model, models, type Document, type Types } from "mongoose";

export interface ISponsoredMetricDaily extends Document {
  _id: Types.ObjectId;
  campaignId: Types.ObjectId;
  businessId: Types.ObjectId;
  date: string; // YYYY-MM-DD (IST/UTC date bucket)
  impressions: number;
  uniqueImpressions: number;
  clicks: number;
  uniqueClicks: number;
  conversions: number;
  conversionRevenue: number;
  createdAt: Date;
  updatedAt: Date;
}

const SponsoredMetricDailySchema = new Schema<ISponsoredMetricDaily>(
  {
    campaignId: {
      type: Schema.Types.ObjectId,
      ref: "SponsoredCampaign",
      required: true,
    },
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
    },
    date: {
      type: String,
      required: true,
      trim: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    impressions: { type: Number, default: 0, min: 0 },
    uniqueImpressions: { type: Number, default: 0, min: 0 },
    clicks: { type: Number, default: 0, min: 0 },
    uniqueClicks: { type: Number, default: 0, min: 0 },
    conversions: { type: Number, default: 0, min: 0 },
    conversionRevenue: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

SponsoredMetricDailySchema.index({ campaignId: 1, date: 1 }, { unique: true });
SponsoredMetricDailySchema.index({ businessId: 1, date: -1 });

export const SponsoredMetricDaily =
  (models.SponsoredMetricDaily as mongoose.Model<ISponsoredMetricDaily>) ||
  model<ISponsoredMetricDaily>(
    "SponsoredMetricDaily",
    SponsoredMetricDailySchema
  );
