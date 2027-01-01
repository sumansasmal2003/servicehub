import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { verifyRazorpayWebhookSignature } from "@/lib/razorpay";
import { capturePaymentTransaction } from "@/lib/payment-settlement";
import { PaymentTransaction } from "@/models/PaymentTransaction";

export async function POST(request: Request) {
  try {
    // 1. Read exact raw bytes before any JSON parsing
    const rawBody = await request.text();
    const signature = request.headers.get("x-razorpay-signature") || "";
    const eventId = request.headers.get("x-razorpay-event-id") || "";

    if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
      return NextResponse.json(
        { success: false, message: "Invalid webhook signature." },
        { status: 400 }
      );
    }

    const payload = JSON.parse(rawBody) as {
      event?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            method?: string;
            error_description?: string;
          };
        };
        order?: {
          entity?: {
            id?: string;
          };
        };
      };
    };

    const eventName = payload.event || "";
    const paymentEntity = payload.payload?.payment?.entity;
    const orderEntity = payload.payload?.order?.entity;

    await connectDB();

    if (eventName === "payment.captured" || eventName === "order.paid") {
      const gatewayOrderId = paymentEntity?.order_id || orderEntity?.id || "";
      const gatewayPaymentId = paymentEntity?.id || "";

      if (gatewayOrderId && gatewayPaymentId) {
        await capturePaymentTransaction({
          gatewayOrderId,
          gatewayPaymentId,
          paymentMethod: paymentEntity?.method || "online",
          webhookEventId: eventId || undefined,
        });
      }
    } else if (eventName === "payment.failed") {
      const gatewayOrderId = paymentEntity?.order_id || "";
      if (gatewayOrderId) {
        await PaymentTransaction.updateOne(
          { gatewayOrderId, status: "created" },
          {
            $set: {
              status: "failed",
              gatewayPaymentId: paymentEntity?.id || "",
              failureReason:
                paymentEntity?.error_description || "Payment failed at gateway",
            },
            ...(eventId ? { $addToSet: { webhookEventIds: eventId } } : {}),
          }
        );
      }
    }

    return NextResponse.json({ success: true, received: true }, { status: 200 });
  } catch (error) {
    console.error("POST /api/v1/webhooks/razorpay error:", error);
    return NextResponse.json(
      { success: false, message: "Webhook processing error." },
      { status: 500 }
    );
  }
}
