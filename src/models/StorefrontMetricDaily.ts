import mongoose, {
  Schema,
  model,
  models,
  type Document,
  type Types,
} from "mongoose";

export interface IStorefrontMetricDaily extends Document {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  date: string; // YYYY-MM-DD (IST)
  views: number;
  uniqueViews: number;
  shares: number;
  shareChannels: {
    copy_link: number;
    whatsapp: number;
    native_share: number;
    qr_download: number;
  };
  createdAt: Date;
  updatedAt: Date;
}

const StorefrontMetricDailySchema = new Schema<IStorefrontMetricDaily>(
  {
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
    views: { type: Number, default: 0, min: 0 },
    uniqueViews: { type: Number, default: 0, min: 0 },
    shares: { type: Number, default: 0, min: 0 },
    shareChannels: {
      copy_link: { type: Number, default: 0, min: 0 },
      whatsapp: { type: Number, default: 0, min: 0 },
      native_share: { type: Number, default: 0, min: 0 },
      qr_download: { type: Number, default: 0, min: 0 },
    },
  },
  { timestamps: true }
);

StorefrontMetricDailySchema.index({ businessId: 1, date: 1 }, { unique: true });
StorefrontMetricDailySchema.index({ businessId: 1, date: -1 });

export const StorefrontMetricDaily =
  (models.StorefrontMetricDaily as mongoose.Model<IStorefrontMetricDaily>) ||
  model<IStorefrontMetricDaily>(
    "StorefrontMetricDaily",
    StorefrontMetricDailySchema
  );
