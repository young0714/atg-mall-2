// web-push v4 ships as an ES module without TypeScript types; only the parts ATG Mall uses.
declare module "web-push" {
  export interface PushSubscriptionJSON {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }
  export interface SendResult {
    statusCode: number;
    headers: Record<string, string>;
    body: string;
  }
  export class WebPushError extends Error {
    statusCode: number;
    headers: Record<string, string>;
    body: string;
    endpoint: string;
  }
  export function setVapidDetails(subject: string, publicKey: string, privateKey: string): void;
  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
  export function sendNotification(
    subscription: PushSubscriptionJSON,
    payload?: string,
    options?: { TTL?: number; urgency?: "very-low" | "low" | "normal" | "high"; topic?: string; timeout?: number },
  ): Promise<SendResult>;
}
