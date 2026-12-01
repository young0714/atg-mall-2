"use client";

import { useEffect, useState } from "react";
import { disablePush, enablePush, pushIsOnHere, pushSupported } from "@/lib/push/client";

type State = "loading" | "unsupported" | "blocked" | "on" | "off";

/** "Notifications on this device" switch for the account Notifications page. */
export function PushToggle({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!pushSupported() || !publicKey) return setState("unsupported");
    if (Notification.permission === "denied") return setState("blocked");
    pushIsOnHere().then((on) => setState(on ? "on" : "off"), () => setState("off"));
  }, [publicKey]);

  const toggle = async () => {
    setBusy(true);
    try {
      if (state === "on") {
        await disablePush();
        setState("off");
      } else {
        const on = await enablePush(publicKey);
        setState(on ? "on" : Notification.permission === "denied" ? "blocked" : "off");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
      <div>
        <p className="font-semibold text-navy-900">🔔 Notifications on this device</p>
        <p className="text-sm text-navy-500">
          {state === "loading" && "Checking…"}
          {state === "unsupported" && "This browser can't receive notifications. On iPhone, add ATG Mall to your Home Screen first (Share → Add to Home Screen)."}
          {state === "blocked" && "Notifications are blocked for ATG Mall. Allow them in your phone or browser settings, then come back here."}
          {state === "on" && "On. You'll get order, wallet and airtime updates here."}
          {state === "off" && "Off. Turn on to get order, wallet and airtime updates."}
        </p>
      </div>
      {(state === "on" || state === "off") && (
        <button type="button" onClick={toggle} disabled={busy} className={state === "on" ? "btn-secondary" : "btn-primary"}>
          {busy ? "…" : state === "on" ? "Turn off" : "Turn on"}
        </button>
      )}
    </div>
  );
}
