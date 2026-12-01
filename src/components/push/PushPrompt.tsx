"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { enablePush, pushSupported } from "@/lib/push/client";

const DISMISS_KEY = "atg-push-prompt-dismissed";
const ASK_AGAIN_AFTER_MS = 30 * 86_400_000;
const HIDDEN_ON = ["/admin", "/checkout", "/login", "/register"];

/**
 * Our own friendly question ("Get order updates?") before the browser's
 * permission pop-up, shown to signed-in customers who have ordered. If they
 * already allowed notifications, it quietly makes sure this device is saved.
 */
export function PushPrompt({ signedIn, hasOrdered, publicKey }: { signedIn: boolean; hasOrdered: boolean; publicKey: string }) {
  const pathname = usePathname();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!signedIn || !publicKey || !pushSupported()) return;
    if (Notification.permission === "granted") {
      enablePush(publicKey).catch(() => undefined); // keep this device's subscription saved
      return;
    }
    if (Notification.permission !== "default" || !hasOrdered) return;
    let dismissedAt = 0;
    try {
      dismissedAt = Number(localStorage.getItem(DISMISS_KEY)) || 0;
    } catch {}
    if (Date.now() - dismissedAt < ASK_AGAIN_AFTER_MS) return;
    const t = setTimeout(() => setShow(true), 2500);
    return () => clearTimeout(t);
  }, [signedIn, hasOrdered, publicKey]);

  if (!show || HIDDEN_ON.some((p) => pathname.startsWith(p))) return null;

  const later = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
    setShow(false);
  };
  const yes = async () => {
    setBusy(true);
    try {
      await enablePush(publicKey);
    } finally {
      later();
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-x-0 bottom-[64px] z-40 px-3 lg:bottom-6 lg:left-auto lg:right-24 lg:w-96 lg:px-0" role="dialog" aria-label="Turn on notifications">
      <div className="rounded-xl2 bg-white p-4 shadow-2xl ring-1 ring-navy-100">
        <div className="flex gap-3">
          <span className="text-2xl" aria-hidden="true">🔔</span>
          <div>
            <p className="font-semibold text-navy-900">Get order updates?</p>
            <p className="mt-0.5 text-sm text-navy-500">
              We&apos;ll let you know when your order ships, arrives or is delivered, and when your airtime or wallet top-up goes through. Plus the
              occasional deal. No spam.
            </p>
          </div>
        </div>
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={yes} disabled={busy} className="btn-primary flex-1">
            {busy ? "Turning on…" : "Turn on notifications"}
          </button>
          <button type="button" onClick={later} className="rounded-lg px-3 text-sm font-medium text-navy-500 hover:text-navy-800">
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
