export const WARRANTY_REVISIT_SLA_HOURS = 4; // Business must dispatch/respond within 4 hrs
export const WARRANTY_TECH_OFFER_TIMEOUT_MINS = 10; // Tighter technician SLA vs standard offer

export interface WarrantyStatus {
  hasWarranty: boolean;
  isActive: boolean;
  isExpiringSoon: boolean;
  totalDays: number;
  remainingDays: number;
  expiresAt: string | null;
  periodLabel: string;
  progressPercent: number;
}

const MS_PER_DAY = 86_400_000;

export function computeBookingWarrantyStatus(
  completedAt?: Date | string | null,
  warrantyDays?: number | null,
  now = new Date()
): WarrantyStatus {
  const days = Math.max(0, Math.floor(Number(warrantyDays || 0)));
  if (!completedAt || days <= 0) {
    return {
      hasWarranty: false,
      isActive: false,
      isExpiringSoon: false,
      totalDays: 0,
      remainingDays: 0,
      expiresAt: null,
      periodLabel: "",
      progressPercent: 0,
    };
  }

  const start = new Date(completedAt);
  if (Number.isNaN(start.getTime())) {
    return {
      hasWarranty: false,
      isActive: false,
      isExpiringSoon: false,
      totalDays: 0,
      remainingDays: 0,
      expiresAt: null,
      periodLabel: "",
      progressPercent: 0,
    };
  }

  const expiry = new Date(start.getTime() + days * MS_PER_DAY);
  const diffMs = expiry.getTime() - now.getTime();
  const remainingDays = Math.max(0, Math.ceil(diffMs / MS_PER_DAY));
  const isActive = diffMs > 0;
  const progressPercent = Math.min(
    100,
    Math.max(0, Math.round((remainingDays / days) * 100))
  );

  return {
    hasWarranty: true,
    isActive,
    isExpiringSoon: isActive && remainingDays <= 5,
    totalDays: days,
    remainingDays,
    expiresAt: expiry.toISOString(),
    periodLabel: `${days}-Day Service Warranty`,
    progressPercent,
  };
}

export function computeProductWarrantyStatus(
  deliveredAt?: Date | string | null,
  warrantyMonths?: number | null,
  now = new Date()
): WarrantyStatus {
  const months = Math.max(0, Math.floor(Number(warrantyMonths || 0)));
  if (!deliveredAt || months <= 0) {
    return {
      hasWarranty: false,
      isActive: false,
      isExpiringSoon: false,
      totalDays: 0,
      remainingDays: 0,
      expiresAt: null,
      periodLabel: "",
      progressPercent: 0,
    };
  }

  const start = new Date(deliveredAt);
  if (Number.isNaN(start.getTime())) {
    return {
      hasWarranty: false,
      isActive: false,
      isExpiringSoon: false,
      totalDays: 0,
      remainingDays: 0,
      expiresAt: null,
      periodLabel: "",
      progressPercent: 0,
    };
  }

  const expiry = new Date(start.getTime());
  expiry.setUTCMonth(expiry.getUTCMonth() + months);

  const totalDays = Math.max(
    1,
    Math.round((expiry.getTime() - start.getTime()) / MS_PER_DAY)
  );
  const diffMs = expiry.getTime() - now.getTime();
  const remainingDays = Math.max(0, Math.ceil(diffMs / MS_PER_DAY));
  const isActive = diffMs > 0;
  const progressPercent = Math.min(
    100,
    Math.max(0, Math.round((remainingDays / totalDays) * 100))
  );

  return {
    hasWarranty: true,
    isActive,
    isExpiringSoon: isActive && remainingDays <= 15,
    totalDays,
    remainingDays,
    expiresAt: expiry.toISOString(),
    periodLabel: `${months}-Month Product Warranty`,
    progressPercent,
  };
}

export function formatWarrantyExpiryDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
