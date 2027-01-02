import mongoose, { Schema, model, models, type Document, type Types } from "mongoose";

export type BookingStatus =
  | "pending"
  | "confirmed"
  | "offer_sent"
  | "assigned"
  | "en_route"
  | "in_progress"
  | "completed"
  | "cancelled";

export type OfferStatus = "none" | "pending" | "accepted" | "declined" | "timed_out";

export interface IBooking extends Document {
  _id: Types.ObjectId;
  bookingNumber: string;
  customerId: Types.ObjectId;
  businessId: Types.ObjectId;
  sectorId: Types.ObjectId;
  serviceId: Types.ObjectId;
  serviceSnapshot: {
    title: string;
    pricingType: string;
    basePrice: number;
    durationMins: number;
    warrantyDays: number;
  };
  technicianProfileId?: Types.ObjectId | null;
  technicianUserId?: Types.ObjectId | null;
  offerStatus: OfferStatus;
  offerDeclineReason?: string;
  scheduledDate: string;
  scheduledSlot: string;
  address: {
    line1: string;
    line2?: string;
    city: string;
    state: string;
    pincode: string;
  };
  customerPhone: string;
  customerNotes: string;
  pricing: {
    serviceAmount: number;
    taxAmount: number;
    totalAmount: number;
    platformCommissionRate: number;
    platformCommissionAmount: number;
    technicianPayoutAmount: number;
    businessNetAmount: number;
    couponDiscount: number;
    referralCreditUsed: number;
  };
  couponCode?: string;
  paymentStatus: "unpaid" | "partial" | "paid" | "refunded";
  status: BookingStatus;
  startOtp: string;
  completionOtp: string;
  startedAt?: Date | null;
  completedAt?: Date | null;
  technicianNotes?: string;
  cancellationReason?: string;
  cancelledBy?: "customer" | "business" | "admin" | null;
  offerTechnicianProfileId: mongoose.Types.ObjectId | null;
  offerTechnicianUserId: mongoose.Types.ObjectId | null;
  offerSentAt: Date | null;
  offerExpiresAt: Date | null;
  offerSentWhileOnline: boolean;
  missedTechnicianProfileIds: mongoose.Types.ObjectId[];
  offerReassignmentCount: number;
  offerHistory: Array<{
    technicianProfileId: mongoose.Types.ObjectId;
    technicianUserId: mongoose.Types.ObjectId;
    sentAt: Date;
    expiresAt: Date | null;
    outcome: "pending" | "accepted" | "declined" | "timed_out";
    resolvedAt: Date | null;
  }>;
  isWarrantyRevisit?: boolean;
  parentBookingId?: Types.ObjectId | null;
  warrantyClaimId?: Types.ObjectId | null;
  slaPriority?: "standard" | "warranty_urgent";
  createdAt: Date;
  updatedAt: Date;
}

const BookingSchema = new Schema<IBooking>(
  {
    bookingNumber: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      index: true,
    },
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
    sectorId: {
      type: Schema.Types.ObjectId,
      ref: "Sector",
      required: true,
    },
    serviceId: {
      type: Schema.Types.ObjectId,
      ref: "Service",
      required: true,
    },
    serviceSnapshot: {
      title: { type: String, required: true },
      pricingType: { type: String, required: true },
      basePrice: { type: Number, required: true },
      durationMins: { type: Number, default: 60 },
      warrantyDays: { type: Number, default: 0 },
    },
    technicianProfileId: {
      type: Schema.Types.ObjectId,
      ref: "TechnicianProfile",
      default: null,
      index: true,
    },
    technicianUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    offerStatus: {
      type: String,
      enum: ["none", "pending", "accepted", "declined", "timed_out"],
      default: "none",
    },
    offerDeclineReason: { type: String, default: "" },
    scheduledDate: {
      type: String,
      required: true,
      trim: true,
    },
    scheduledSlot: {
      type: String,
      required: true,
      trim: true,
    },
    address: {
      line1: { type: String, required: true, trim: true },
      line2: { type: String, trim: true, default: "" },
      city: { type: String, required: true, trim: true },
      state: { type: String, required: true, trim: true },
      pincode: { type: String, required: true, trim: true },
    },
    customerPhone: { type: String, required: true, trim: true },
    customerNotes: { type: String, trim: true, default: "", maxlength: 1000 },
    pricing: {
      serviceAmount: { type: Number, required: true, min: 0 },
      taxAmount: { type: Number, default: 0, min: 0 },
      totalAmount: { type: Number, required: true, min: 0 },
      platformCommissionRate: { type: Number, default: 10, min: 0 },
      platformCommissionAmount: { type: Number, default: 0, min: 0 },
      technicianPayoutAmount: { type: Number, default: 0, min: 0 },
      businessNetAmount: { type: Number, default: 0, min: 0 },
      couponDiscount: { type: Number, default: 0, min: 0 },
      referralCreditUsed: { type: Number, default: 0, min: 0 },
    },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    technicianNotes: { type: String, trim: true, default: "", maxlength: 1000 },
    cancellationReason: { type: String, trim: true, default: "", maxlength: 600 },
    cancelledBy: {
      type: String,
      enum: ["customer", "business", "admin", null],
      default: null,
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "partial", "paid", "refunded"],
      default: "unpaid",
    },
    status: {
      type: String,
      enum: [
        "pending",
        "confirmed",
        "offer_sent",
        "assigned",
        "en_route",
        "in_progress",
        "completed",
        "cancelled",
      ],
      default: "pending",
      index: true,
    },
    startOtp: {
      type: String,
      required: true,
      select: false,
    },
    completionOtp: {
      type: String,
      required: true,
      select: false,
    },
    offerTechnicianProfileId: {
      type: Schema.Types.ObjectId,
      ref: "TechnicianProfile",
      default: null,
      index: true,
    },
    offerTechnicianUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    offerSentAt: { type: Date, default: null },
    offerExpiresAt: { type: Date, default: null, index: true },
    offerSentWhileOnline: { type: Boolean, default: false },
    missedTechnicianProfileIds: {
      type: [Schema.Types.ObjectId],
      ref: "TechnicianProfile",
      default: [],
    },
    couponCode: { type: String, trim: true, uppercase: true, default: "" },
    offerReassignmentCount: { type: Number, default: 0, min: 0 },
    offerHistory: {
      type: [
        {
          technicianProfileId: {
            type: Schema.Types.ObjectId,
            ref: "TechnicianProfile",
            required: true,
          },
          technicianUserId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
          },
          sentAt: { type: Date, required: true },
          expiresAt: { type: Date, default: null },
          outcome: {
            type: String,
            enum: ["pending", "accepted", "declined", "timed_out"],
            default: "pending",
          },
          resolvedAt: { type: Date, default: null },
        },
      ],
      default: [],
    },
    isWarrantyRevisit: { type: Boolean, default: false, index: true },
    parentBookingId: {
      type: Schema.Types.ObjectId,
      ref: "Booking",
      default: null,
      index: true,
    },
    warrantyClaimId: {
      type: Schema.Types.ObjectId,
      ref: "WarrantyClaim",
      default: null,
    },
    slaPriority: {
      type: String,
      enum: ["standard", "warranty_urgent"],
      default: "standard",
      index: true,
    },
  },
  { timestamps: true }
);

BookingSchema.index({ businessId: 1, status: 1, createdAt: -1 });
BookingSchema.index({ technicianUserId: 1, status: 1, createdAt: -1 });
BookingSchema.index({ customerId: 1, createdAt: -1 });

export const Booking =
  (models.Booking as mongoose.Model<IBooking>) ||
  model<IBooking>("Booking", BookingSchema);
