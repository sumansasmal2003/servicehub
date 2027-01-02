import mongoose, { Schema, model, models, type Document, type Types } from "mongoose";
import type { AdminPermission, UserRole } from "@/lib/jwt";
import { getPortalForRole, normalizePhone, type PortalType } from "@/lib/portal";

export interface IAddress {
  _id?: Types.ObjectId;
  label: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

export interface IUser extends Document {
  _id: Types.ObjectId;
  name: string;
  email: string;
  phone?: string;
  passwordHash: string;
  portal: PortalType;
  role: UserRole;
  permissions: AdminPermission[];
  avatarUrl?: string;
  addresses: IAddress[];
  isEmailVerified: boolean;
  mustChangePassword: boolean;
  otpHash?: string | null;
  otpExpiresAt?: Date | null;
  status: "active" | "suspended" | "pending";
  createdBy?: Types.ObjectId | null;
  lastLoginAt?: Date | null;
  loginOtpHash?: string | null;
  loginOtpExpiresAt?: Date | null;
  loginOtpSentAt?: Date | null;
  loginOtpAttempts: number;
  referralCode?: string;
  referredByUserId?: mongoose.Types.ObjectId | null;
  referralCreditBalance: number;
  firstPurchaseRewarded: boolean;
  walletBalance: number;
  pendingPayoutBalance: number;
  createdAt: Date;
  updatedAt: Date;
}

const AddressSchema = new Schema<IAddress>(
  {
    label: { type: String, required: true, trim: true, default: "Home" },
    line1: { type: String, required: true, trim: true },
    line2: { type: String, trim: true, default: "" },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    pincode: { type: String, required: true, trim: true },
    isDefault: { type: Boolean, default: false },
  },
  { _id: true }
);

const UserSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      lowercase: true,
      trim: true,
      index: true,
    },
    phone: {
      type: String,
      trim: true,
      default: "",
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    portal: {
      type: String,
      enum: ["customer", "business", "technician", "delivery", "admin"],
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: ["super_admin", "admin", "business_owner", "technician", "customer", "delivery_partner"],
      required: true,
      default: "customer",
      index: true,
    },
    permissions: {
      type: [String],
      enum: [
        "manage_kyc",
        "manage_sectors",
        "manage_disputes",
        "manage_payouts",
        "manage_moderation",
      ],
      default: [],
    },
    avatarUrl: {
      type: String,
      default: "",
    },
    addresses: {
      type: [AddressSchema],
      default: [],
    },
    isEmailVerified: {
      type: Boolean,
      default: false,
    },
    mustChangePassword: {
      type: Boolean,
      default: false,
    },
    otpHash: {
      type: String,
      default: null,
      select: false,
    },
    otpExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
        loginOtpHash: {
      type: String,
      default: null,
      select: false,
    },
    loginOtpExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
    loginOtpSentAt: {
      type: Date,
      default: null,
      select: false,
    },
    loginOtpAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
    status: {
      type: String,
      enum: ["active", "suspended", "pending"],
      default: "active",
      index: true,
    },
    referralCode: {
      type: String,
      trim: true,
      uppercase: true,
      unique: true,
      sparse: true,
      index: true,
    },
    referredByUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    referralCreditBalance: { type: Number, default: 0, min: 0 },
    firstPurchaseRewarded: { type: Boolean, default: false },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    walletBalance: { type: Number, default: 0, min: 0 },
    pendingPayoutBalance: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

UserSchema.pre("validate", async function () {
  if (!this.portal && this.role) {
    this.portal = getPortalForRole(this.role);
  }
  if (typeof this.phone === "string") {
    this.phone = normalizePhone(this.phone);
  }
});

// Unique email per portal (same email allowed across different portals)
UserSchema.index({ email: 1, portal: 1 }, { unique: true });

// Unique non-empty phone per portal (same phone allowed across different portals)
UserSchema.index(
  { phone: 1, portal: 1 },
  {
    unique: true,
    partialFilterExpression: { phone: { $type: "string", $gt: "" } },
  }
);

UserSchema.index({ role: 1, status: 1 });

export const User =
  (models.User as mongoose.Model<IUser>) || model<IUser>("User", UserSchema);
