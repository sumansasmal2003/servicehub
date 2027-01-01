import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { verifyRazorpayPaymentSignature } from "@/lib/razorpay";
import { capturePaymentTransaction } from "@/lib/payment-settlement";
import { ok, fail, handleApiError } from "@/lib/api-response";
import { PaymentTransaction } from "@/models/PaymentTransaction";

const verifySchema = z.object({
  transactionId: z.string().trim().min(1),
  razorpay_order_id: z.string().trim().min(1),
  razorpay_payment_id: z.string().trim().min(1),
  razorpay_signature: z.string().trim().min(1),
});

export async function POST(request: Request) {
  try {
    await connectDB();
    const body = await request.json();
    const parsed = verifySchema.parse(body);

    if (!mongoose.Types.ObjectId.isValid(parsed.transactionId)) {
      return fail("Invalid transaction ID.", 400);
    }

    const tx = await PaymentTransaction.findById(parsed.transactionId).lean();
    if (!tx) return fail("Payment transaction not found.", 404);

    // Always verify against the SERVER-STORED gatewayOrderId
    const valid = verifyRazorpayPaymentSignature({
      serverOrderId: tx.gatewayOrderId,
      paymentId: parsed.razorpay_payment_id,
      signature: parsed.razorpay_signature,
    });

    if (!valid) {
      return fail(
        "Payment signature verification failed. Please contact support if money was debited.",
        400
      );
    }

    const result = await capturePaymentTransaction({
      gatewayOrderId: tx.gatewayOrderId,
      gatewayPaymentId: parsed.razorpay_payment_id,
      gatewaySignature: parsed.razorpay_signature,
    });

    if (!result.ok) {
      return fail(result.reason || "Could not finalize payment.", 400);
    }

    return ok({
      message: `Payment of ₹${result.amount.toLocaleString("en-IN")} verified and recorded!`,
      paymentId: parsed.razorpay_payment_id,
      alreadyCaptured: result.alreadyCaptured,
      amount: result.amount,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
