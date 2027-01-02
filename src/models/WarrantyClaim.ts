import mongoose, {
  Schema,
  model,
  models,
  type Document,
  type Types,
} from "mongoose";

export type WarrantySourceType = "booking" | "order";
export type WarrantyIssueCategory =
  | "issue_recurred"
  | "part_defective"
  | "improper_installation"
  | "product_malfunction"
  | "other";
export type WarrantyClaimStatus =
  | "open"
  | "revisit_scheduled"
  | "replacement_approved"
  | "replacement_dispatched"
  | "resolved"
  | "rejected";

export interface IWarrantyClaim extends Document {
  _id: Types.ObjectId;
  claimNumber: string;
  sourceType: WarrantySourceType;
  sourceId: Types.ObjectId;
  sourceReference: string;
  productId?: Types.ObjectId | null;
  itemTitle: string;
  customerId: Types.ObjectId;
  businessId: Types.ObjectId;
  warrantyPeriodLabel: string;
  warrantyExpiresAt: Date;
  remainingDaysAtClaim: number;
  issueCategory: WarrantyIssueCategory;
  issueDescription: string;
  preferredDate: string;
  preferredSlot: string;
  revisitBookingId?: Types.ObjectId | null;
  revisitBookingNumber: string;
  resolutionType:
    | "revisit_service"
    | "product_replacement"
    | "repair_pickup"
    | "pending";
  status: WarrantyClaimStatus;
  slaResponseDueAt: Date;
  slaMetAt?: Date | null;
  businessResponseNote: string;
  replacementTrackingRef: string;
  resolvedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const WarrantyClaimSchema = new Schema<IWarrantyClaim>(
  {
    claimNumber: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    sourceType: {
      type: String,
      enum: ["booking", "order"],
      required: true,
      index: true,
    },
    sourceId: {
      type: Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    sourceReference: { type: String, required: true, trim: true },
    productId: {
      type: Schema.Types.ObjectId,
      ref: "Product",
      default: null,
    },
    itemTitle: { type: String, required: true, trim: true, maxlength: 200 },
    customerId: {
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
    warrantyPeriodLabel: { type: String, required: true, trim: true },
    warrantyExpiresAt: { type: Date, required: true },
    remainingDaysAtClaim: { type: Number, required: true, min: 0 },
    issueCategory: {
      type: String,
      enum: [
        "issue_recurred",
        "part_defective",
        "improper_installation",
        "product_malfunction",
        "other",
      ],
      required: true,
    },
    issueDescription: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1200,
    },
    preferredDate: { type: String, trim: true, default: "" },
    preferredSlot: { type: String, trim: true, default: "" },
    revisitBookingId: {
      type: Schema.Types.ObjectId,
      ref: "Booking",
      default: null,
      index: true,
    },
    revisitBookingNumber: { type: String, trim: true, default: "" },
    resolutionType: {
      type: String,
      enum: [
        "revisit_service",
        "product_replacement",
        "repair_pickup",
        "pending",
      ],
      default: "pending",
    },
    status: {
      type: String,
      enum: [
        "open",
        "revisit_scheduled",
        "replacement_approved",
        "replacement_dispatched",
        "resolved",
        "rejected",
      ],
      default: "open",
      index: true,
    },
    slaResponseDueAt: { type: Date, required: true, index: true },
    slaMetAt: { type: Date, default: null },
    businessResponseNote: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
    replacementTrackingRef: {
      type: String,
      trim: true,
      default: "",
      maxlength: 120,
    },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

WarrantyClaimSchema.index({ businessId: 1, status: 1, createdAt: -1 });
WarrantyClaimSchema.index({ customerId: 1, createdAt: -1 });
WarrantyClaimSchema.index({ sourceType: 1, sourceId: 1, productId: 1 });

export const WarrantyClaim =
  (models.WarrantyClaim as mongoose.Model<IWarrantyClaim>) ||
  model<IWarrantyClaim>("WarrantyClaim", WarrantyClaimSchema);
