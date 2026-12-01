import { PullToRefresh } from "@/components/ui/PullToRefresh";
import { TrackingSearch } from "@/components/tracking/TrackingResultView";
import { trackAction } from "./actions";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Track Your Order",
  description: "Track your ATG Mall order or shipment with your order number or ATG tracking number.",
  openGraph: {
    title: "Track Your Order",
    description: "Track your ATG Mall order or shipment with your order number or ATG tracking number.",
    images: ["/logo.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: "Track Your Order",
    description: "Track your ATG Mall order or shipment with your order number or ATG tracking number.",
    images: ["/logo.png"],
  },
};

export default function TrackPage() {
  return (
    <PullToRefresh>
      <TrackingSearch action={trackAction} />
      <div className="mx-auto max-w-5xl px-4 py-8">
        <div className="card p-10 text-center">
          <p className="text-lg font-semibold text-navy-900">Enter a number to track</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-navy-500">
            Your <strong>order number</strong> (e.g. ATG-NG-2026000123) is on your order confirmation email and in{" "}
            <a href="/account/orders" className="text-atgblue-600 underline">My Orders</a>. A <strong>package code</strong> starts with ATG-PKG.
          </p>
        </div>
      </div>
    </PullToRefresh>
  );
}
