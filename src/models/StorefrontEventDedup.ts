import mongoose, {
  Schema,
  model,
  models,
  type Document,
  type Types,
} from "mongoose";

export type StorefrontEventType = "view" | "share";
export type StorefrontShareChannel =
  | "copy_link"
  | "whatsapp"
  | "native_share"
  | "qr_download";

export interface IStorefrontEventDedup extends Document {
  _id: Types.ObjectId;
  dedupKey: string;
  businessId: Types.ObjectId;
  eventType: StorefrontEventType;
  channel: string;
  viewerHash: string;
  date: string;
  expiresAt: Date;
  createdAt: Date;
}

const StorefrontEventDedupSchema = new Schema<IStorefrontEventDedup>(
  {
    dedupKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
    },
    eventType: {
      type: String,
      enum: ["view", "share"],
      required: true,
    },
    channel: {
      type: String,
      trim: true,
      default: "page",
    },
    viewerHash: {
      type: String,
      required: true,
      trim: true,
    },
    date: {
      type: String,
      required: true,
      trim: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

StorefrontEventDedupSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
StorefrontEventDedupSchema.index({
  businessId: 1,
  eventType: 1,
  viewerHash: 1,
  date: 1,
});

export const StorefrontEventDedup =
  (models.StorefrontEventDedup as mongoose.Model<IStorefrontEventDedup>) ||
  model<IStorefrontEventDedup>(
    "StorefrontEventDedup",
    StorefrontEventDedupSchema
  );
