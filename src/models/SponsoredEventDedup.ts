import mongoose, { Schema, model, models, type Document, type Types } from "mongoose";
import type { SponsoredTargetType } from "@/models/SponsoredPackage";

export type SponsoredEventType = "impression" | "click";

export interface ISponsoredEventDedup extends Document {
  _id: Types.ObjectId;
  dedupKey: string;
  campaignId: Types.ObjectId;
  businessId: Types.ObjectId;
  eventType: SponsoredEventType;
  targetType: SponsoredTargetType;
  targetId: Types.ObjectId;
  viewerUserId?: Types.ObjectId | null;
  expiresAt: Date;
  createdAt: Date;
}

const SponsoredEventDedupSchema = new Schema<ISponsoredEventDedup>(
  {
    dedupKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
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
    eventType: {
      type: String,
      enum: ["impression", "click"],
      required: true,
    },
    targetType: {
      type: String,
      enum: ["service", "product"],
      required: true,
    },
    targetId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    viewerUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// MongoDB automatically deletes expired dedup documents to keep M0 storage minimal
SponsoredEventDedupSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
// Fast 24-hour click attribution lookup when customer books/orders
SponsoredEventDedupSchema.index({
  viewerUserId: 1,
  targetType: 1,
  targetId: 1,
  eventType: 1,
});

export const SponsoredEventDedup =
  (models.SponsoredEventDedup as mongoose.Model<ISponsoredEventDedup>) ||
  model<ISponsoredEventDedup>(
    "SponsoredEventDedup",
    SponsoredEventDedupSchema
  );
