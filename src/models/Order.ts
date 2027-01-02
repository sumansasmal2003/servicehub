import mongoose, { Schema, model, models, type Document, type Types } from "mongoose";

export type OrderPaymentMethod = "cod" | "online";
export type OrderPaymentStatus = "unpaid" | "paid" | "refunded";
export type OrderFulfillmentStatus =
  | "pending"
  | "confirmed"
  | "packed"
  | "shipped"
  | "delivered"
  | "cancelled";

export type OrderDeliveryStatus =
  | "unassigned"
  | "assigned"
  | "accepted"
  | "picked_up"
  | "out_for_delivery"
  | "delivered";

export interface OrderGeoPoint {
  type: "Point";
  coordinates: [number, number]; // [longitude, latitude]
}

export interface IOrderItem {
  productId: Types.ObjectId;
  title: string;
  sku: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  taxAmount: number;
  lineTotal: number;
  warrantyMonths?: number;
}

export interface IOrder extends Document {
  _id: Types.ObjectId;
  orderGroupId: string;
  orderNumber: string;
  customerId: Types.ObjectId;
  businessId: Types.ObjectId;
  sectorId: Types.ObjectId;
  invoiceId?: Types.ObjectId | null;
  items: IOrderItem[];
  shippingAddress: {
    line1: string;
    line2?: string;
    city: string;
    state: string;
    pincode: string;
  };
  shippingLocation?: OrderGeoPoint;
  customerPhone: string;
  customerNotes: string;
  couponCode?: string;
  pricing: {
    subtotal: number;
    taxTotal: number;
    shippingFee: number;
    grandTotal: number;
    platformCommissionRate: number;
    platformCommissionAmount: number;
    businessNetAmount: number;
    couponDiscount: number;
    referralCreditUsed: number;
  };
  paymentMethod: OrderPaymentMethod;
  paymentStatus: OrderPaymentStatus;
  fulfillmentStatus: OrderFulfillmentStatus;
  courierName: string;
  trackingNumber: string;
  deliveryPartnerProfileId?: Types.ObjectId | null;
  deliveryPartnerUserId?: Types.ObjectId | null;
  deliveryStatus: OrderDeliveryStatus;
  deliveryOtp: string;
  deliveryDistanceKm: number;
  deliveryPayoutAmount: number;
  pickedUpAt?: Date | null;
  outForDeliveryAt?: Date | null;
  deliveredAt?: Date | null;
  cancelledAt?: Date | null;
  cancelledBy?: "customer" | "business" | "admin" | null;
  cancellationReason: string;
  createdAt: Date;
  updatedAt: Date;
}

const OrderGeoPointSchema = new Schema<OrderGeoPoint>(
  {
    type: {
      type: String,
      enum: ["Point"],
      required: true,
      default: "Point",
    },
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (v: number[]) =>
          Array.isArray(v) &&
          v.length === 2 &&
          v[0] >= -180 &&
          v[0] <= 180 &&
          v[1] >= -90 &&
          v[1] <= 90,
        message: "Invalid [longitude, latitude] coordinates",
      },
    },
  },
  { _id: false }
);

const OrderItemSchema = new Schema<IOrderItem>(
  {
    productId: {
      type: Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    title: { type: String, required: true, trim: true },
    sku: { type: String, trim: true, default: "" },
    unit: { type: String, trim: true, default: "piece" },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    taxRate: { type: Number, default: 0, min: 0 },
    taxAmount: { type: Number, default: 0, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 },
    warrantyMonths: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const OrderSchema = new Schema<IOrder>(
  {
    orderGroupId: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    orderNumber: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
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
      index: true,
    },
    invoiceId: {
      type: Schema.Types.ObjectId,
      ref: "Invoice",
      default: null,
    },
    items: {
      type: [OrderItemSchema],
      required: true,
    },
    shippingAddress: {
      line1: { type: String, required: true, trim: true },
      line2: { type: String, trim: true, default: "" },
      city: { type: String, required: true, trim: true },
      state: { type: String, required: true, trim: true },
      pincode: { type: String, required: true, trim: true },
    },
    shippingLocation: {
      type: OrderGeoPointSchema,
      default: undefined,
    },
    customerPhone: { type: String, required: true, trim: true },
    customerNotes: { type: String, trim: true, default: "", maxlength: 1000 },
    pricing: {
      subtotal: { type: Number, required: true, min: 0 },
      taxTotal: { type: Number, default: 0, min: 0 },
      shippingFee: { type: Number, default: 0, min: 0 },
      grandTotal: { type: Number, required: true, min: 0 },
      platformCommissionRate: { type: Number, default: 10, min: 0 },
      platformCommissionAmount: { type: Number, default: 0, min: 0 },
      businessNetAmount: { type: Number, default: 0, min: 0 },
      couponDiscount: { type: Number, default: 0, min: 0 },
      referralCreditUsed: { type: Number, default: 0, min: 0 },
    },
    paymentMethod: {
      type: String,
      enum: ["cod", "online"],
      default: "cod",
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "paid", "refunded"],
      default: "unpaid",
    },
    fulfillmentStatus: {
      type: String,
      enum: [
        "pending",
        "confirmed",
        "packed",
        "shipped",
        "delivered",
        "cancelled",
      ],
      default: "pending",
      index: true,
    },
    courierName: { type: String, trim: true, default: "", maxlength: 80 },
    trackingNumber: { type: String, trim: true, default: "", maxlength: 100 },
    deliveryPartnerProfileId: {
      type: Schema.Types.ObjectId,
      ref: "DeliveryPartnerProfile",
      default: null,
      index: true,
    },
    deliveryPartnerUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    deliveryStatus: {
      type: String,
      enum: [
        "unassigned",
        "assigned",
        "accepted",
        "picked_up",
        "out_for_delivery",
        "delivered",
      ],
      default: "unassigned",
      index: true,
    },
    deliveryOtp: {
      type: String,
      default: "",
      select: false,
    },
    deliveryDistanceKm: {
      type: Number,
      default: 0,
      min: 0,
    },
    deliveryPayoutAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    pickedUpAt: { type: Date, default: null },
    outForDeliveryAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancelledBy: {
      type: String,
      enum: ["customer", "business", "admin", null],
      default: null,
    },
    cancellationReason: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
    couponCode: { type: String, trim: true, uppercase: true, default: "" },
  },
  { timestamps: true }
);

OrderSchema.index({ shippingLocation: "2dsphere" }, { sparse: true });
OrderSchema.index({ businessId: 1, fulfillmentStatus: 1, createdAt: -1 });
OrderSchema.index({ deliveryPartnerUserId: 1, deliveryStatus: 1, createdAt: -1 });

export const Order =
  (models.Order as mongoose.Model<IOrder>) || model<IOrder>("Order", OrderSchema);
