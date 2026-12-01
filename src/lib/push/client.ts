"use client";

import { savePushSubscriptionAction, removePushSubscriptionAction } from "./actions";

/** Browser-side helpers for push notifications. All of them are safe to call where push isn't supported. */

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function keyBytes(base64url: string): ArrayBuffer {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes.buffer;
}

async function registration() {
  return (await navigator.serviceWorker.getRegistration()) ?? navigator.serviceWorker.register("/sw.js");
}

/** Subscribes this device (asking permission first if needed) and saves it. Returns true when notifications are on. */
export async function enablePush(publicKey: string): Promise<boolean> {
  if (!pushSupported() || !publicKey) return false;
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") return false;
  const reg = await registration();
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
  const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  const saved = await savePushSubscriptionAction(json, navigator.userAgent);
  return saved.ok;
}

export async function disablePush(): Promise<void> {
  if (!pushSupported()) return;
  const sub = await (await registration()).pushManager.getSubscription();
  if (!sub) return;
  await removePushSubscriptionAction(sub.endpoint);
  await sub.unsubscribe();
}

export async function pushIsOnHere(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  return !!(await (await registration()).pushManager.getSubscription());
}
