"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { SUPPORT_PHONE } from "@/lib/constants";

// Hidden where it would get in the way: staff screens, and checkout (so nothing distracts from paying).
const HIDDEN_ON = ["/admin", "/checkout"];

const waNumber = SUPPORT_PHONE.replace(/\D/g, ""); // wa.me wants digits only: 2347043945345

/** What the chat starts with: the product (name + link) on a product page, otherwise the page they were on. */
function prefilledMessage(pathname: string): { text: string; productName: string | null } {
  const url = `${window.location.origin}${pathname}`;
  if (pathname.startsWith("/product/")) {
    const name = document.querySelector("main h1")?.textContent?.trim() || null;
    if (name) return { text: `Hi ATG Mall, I have a question about ${name} (${url})`, productName: name };
  }
  return { text: `Hi ATG Mall, I have a question. (I was on ${url})`, productName: null };
}

/** Floating WhatsApp button: opens a small card, then a chat with support with the message already typed. */
export function WhatsAppButton() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<{ text: string; productName: string | null } | null>(null);

  // Close the card when the visitor moves to another page.
  useEffect(() => setOpen(false), [pathname]);

  if (HIDDEN_ON.some((p) => pathname.startsWith(p))) return null;

  const toggle = () => {
    if (!open) setMsg(prefilledMessage(pathname));
    setOpen((o) => !o);
  };

  const startChat = () => {
    const w = window as unknown as { gtag?: (...args: unknown[]) => void };
    w.gtag?.("event", "whatsapp_click", { page_path: pathname });
    setOpen(false);
  };

  return (
    <div className="fixed bottom-[76px] right-4 z-30 flex flex-col items-end gap-3 lg:bottom-6 lg:right-6">
      {open && msg && (
        <div className="w-64 overflow-hidden rounded-xl2 bg-white text-sm shadow-xl ring-1 ring-black/5" role="dialog" aria-label="Chat on WhatsApp">
          <div className="bg-[#075e54] px-4 py-3 text-white">
            <p className="font-semibold">ATG Mall Support</p>
            <p className="text-xs text-white/80">Chat with us on WhatsApp</p>
          </div>
          <div className="bg-[#efeae2] p-3">
            <p className="rounded-lg bg-white px-3 py-2 text-navy-700 shadow-sm">
              Hi! 👋 {msg.productName ? <>Questions about <strong>{msg.productName}</strong>?</> : <>How can we help?</>} Send us a message.
            </p>
          </div>
          <a
            href={`https://wa.me/${waNumber}?text=${encodeURIComponent(msg.text)}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={startChat}
            className="block bg-[#25d366] px-4 py-2.5 text-center font-semibold text-white hover:bg-[#1ebe5b]"
          >
            Start chat on WhatsApp
          </a>
        </div>
      )}
      <button
        type="button"
        onClick={toggle}
        aria-label={open ? "Close WhatsApp chat" : "Chat with us on WhatsApp"}
        aria-expanded={open}
        className="grid h-14 w-14 place-items-center rounded-full bg-[#25d366] text-white shadow-lg transition hover:scale-105 hover:bg-[#1ebe5b]"
      >
        {open ? (
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="h-8 w-8" fill="currentColor" aria-hidden="true">
            <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7a2.8 2.8 0 0 0 1.8-1.3 2.3 2.3 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3z" />
          </svg>
        )}
      </button>
    </div>
  );
}
