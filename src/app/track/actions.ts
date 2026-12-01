"use server";

import { redirect } from "next/navigation";

export async function trackAction(formData: FormData) {
  const trackingNumber = String(formData.get("trackingNumber") ?? "").trim();
  if (trackingNumber) redirect(`/track/${encodeURIComponent(trackingNumber.toUpperCase())}`);
}
