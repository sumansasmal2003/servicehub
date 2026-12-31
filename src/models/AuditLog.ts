import mongoose, { Schema, model, models, type Document, type Types } from "mongoose";
import type { UserRole } from "@/lib/jwt";

export interface IAuditLog extends Document {
  _id: Types.ObjectId;
  actorId: Types.ObjectId;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  changes?: Record<string, unknown>;
  actorName?: string;
  ipAddress?: string;
  createdAt: Date;
}

const AuditLogSchema = new Schema<IAuditLog>(
  {
    actorId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    actorEmail: { type: String, required: true, trim: true },
    actorRole: { type: String, required: true },
    action: { type: String, required: true, trim: true, index: true },
    targetCollection: { type: String, required: true, trim: true },
    targetId: { type: String, required: true, trim: true },
    summary: { type: String, required: true, trim: true },
    changes: { type: Schema.Types.Mixed, default: {} },
    actorName: { type: String, trim: true, default: "" },
    ipAddress: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

AuditLogSchema.index({ createdAt: -1 });

export const AuditLog =
  (models.AuditLog as mongoose.Model<IAuditLog>) ||
  model<IAuditLog>("AuditLog", AuditLogSchema);
