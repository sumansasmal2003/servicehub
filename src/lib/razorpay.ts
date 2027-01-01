import crypto from "crypto";

const RAZORPAY_API_BASE = "https://api.razorpay.com/v1";

export interface RazorpayOrderResponse {
  id: string;
  entity: "order";
  amount: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
  receipt: string;
  status: string;
}

export function getRazorpayCredentials() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || "";
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || "";
  if (!keyId || !keySecret) {
    throw new Error(
      "Razorpay keys are not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env.local."
    );
  }
  return { keyId, keySecret };
}

export async function createRazorpayOrder(params: {
  amountInr: number;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<{ order: RazorpayOrderResponse; keyId: string; amountPaise: number }> {
  const { keyId, keySecret } = getRazorpayCredentials();
  const amountPaise = Math.round(params.amountInr * 100);

  if (!Number.isFinite(amountPaise) || amountPaise < 100) {
    throw new Error("Minimum online payment amount is ₹1.00.");
  }

  const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString("base64");

  const res = await fetch(`${RAZORPAY_API_BASE}/orders`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${authHeader}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: "INR",
      receipt: params.receipt.slice(0, 40),
      notes: params.notes ?? {},
    }),
    cache: "no-store",
  });

  const data = await res.json();
  if (!res.ok) {
    const msg =
      data?.error?.description ||
      data?.error?.reason ||
      "Failed to create Razorpay order.";
    throw new Error(msg);
  }

  return { order: data as RazorpayOrderResponse, keyId, amountPaise };
}

function safeHexEqual(aHex: string, bHex: string): boolean {
  if (!aHex || !bHex || aHex.length !== bHex.length) return false;
  try {
    return crypto.timingSafeEqual(
      Buffer.from(aHex, "hex"),
      Buffer.from(bHex, "hex")
    );
  } catch {
    return false;
  }
}

/**
 * Verifies Checkout handler signature against the SERVER-STORED gatewayOrderId.
 */
export function verifyRazorpayPaymentSignature(params: {
  serverOrderId: string;
  paymentId: string;
  signature: string;
}): boolean {
  const { keySecret } = getRazorpayCredentials();
  const expected = crypto
    .createHmac("sha256", keySecret)
    .update(`${params.serverOrderId}|${params.paymentId}`)
    .digest("hex");

  return safeHexEqual(expected, params.signature.trim());
}

/**
 * Verifies raw HTTP webhook body against X-Razorpay-Signature.
 */
export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signature: string
): boolean {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || "";
  if (!webhookSecret || !signature) return false;

  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("hex");

  return safeHexEqual(expected, signature.trim());
}

export function buildInvoicePayUrl(paymentToken: string, origin?: string): string {
  const base = (
    origin ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "http://localhost:3000"
  ).replace(/\/+$/, "");
  return `${base}/pay/invoice/${paymentToken}`;
}
