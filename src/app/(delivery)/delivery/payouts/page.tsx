"use client";

import { PayoutWalletPanel } from "@/components/payouts/PayoutWalletPanel";

export default function DeliveryPayoutsPage() {
  return (
    <PayoutWalletPanel
      scope="delivery"
      heading="Rider Earnings & Withdrawals"
      subtitle="Transfer your hyperlocal delivery payouts directly to your bank account or UPI."
    />
  );
}
