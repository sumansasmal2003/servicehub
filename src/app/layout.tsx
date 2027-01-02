import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { getSiteUrl } from "@/lib/site-url";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const siteUrl = getSiteUrl();
const appName = process.env.NEXT_PUBLIC_APP_NAME || "ServiceHub";

export const viewport: Viewport = {
  themeColor: "#b3fc00",
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: `${appName} — Verified Home Services & Multi-Vendor Marketplace`,
    template: `%s | ${appName}`,
  },
  description:
    "Book KYC-verified professionals, approve transparent quotations, shop genuine parts, and get OTP-protected service with instant GST invoices.",
  applicationName: appName,
  openGraph: {
    type: "website",
    locale: "en_IN",
    url: siteUrl,
    siteName: appName,
    title: `${appName} — Verified Home Services & Multi-Vendor Marketplace`,
    description:
      "Book KYC-verified professionals, approve transparent quotations, shop genuine parts, and get OTP-protected service with instant GST invoices.",
  },
  twitter: {
    card: "summary_large_image",
    title: `${appName} — Verified Home Services & Multi-Vendor Marketplace`,
    description:
      "Book KYC-verified local businesses, shop genuine spare parts, and get OTP-protected service with GST invoices.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={plusJakartaSans.variable}>
      <body className="min-h-screen bg-white font-sans text-zinc-950 antialiased selection:bg-blue-100 selection:text-blue-900">
        {children}
      </body>
    </html>
  );
}
