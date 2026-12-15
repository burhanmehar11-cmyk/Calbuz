"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { connectWhatsApp } from "./actions";

type FB = {
  init: (o: Record<string, unknown>) => void;
  login: (cb: (r: { authResponse?: { code?: string } | null; status?: string }) => void, o: Record<string, unknown>) => void;
};
declare global {
  interface Window {
    FB?: FB;
    fbAsyncInit?: () => void;
  }
}

const SDK = "https://connect.facebook.net/en_US/sdk.js";

function loadSdk(appId: string, version: string): Promise<FB> {
  return new Promise((resolve, reject) => {
    if (window.FB) return resolve(window.FB);
    window.fbAsyncInit = () => {
      window.FB!.init({ appId, autoLogAppEvents: true, xfbml: false, version });
      resolve(window.FB!);
    };
    if (!document.querySelector(`script[src="${SDK}"]`)) {
      const s = document.createElement("script");
      s.src = SDK;
      s.async = true;
      s.defer = true;
      s.crossOrigin = "anonymous";
      s.onerror = () => reject(new Error("sdk"));
      document.body.appendChild(s);
    }
    setTimeout(() => (window.FB ? resolve(window.FB) : reject(new Error("timeout"))), 15_000);
  });
}

/**
 * Meta's Embedded Signup popup. The owner logs in to Facebook, picks "connect
 * my WhatsApp Business app", scans the QR code shown with the app on their
 * phone and confirms. Meta then posts the account ids to this window and gives
 * the login callback a 5-minute code; both go to the server together.
 */
export function WhatsAppConnect({
  appId,
  configId,
  version,
  mock,
  label,
}: {
  appId: string;
  configId: string;
  version: string;
  mock: boolean;
  label: string;
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "ok" | "error" | "info"; text: string } | null>(null);
  const session = useRef<{ wabaId?: string; phoneNumberId?: string }>({});
  const code = useRef<string | null>(null);
  const sent = useRef(false);

  const finish = () => {
    const { wabaId, phoneNumberId } = session.current;
    if (sent.current || !code.current || !wabaId || !phoneNumberId) return;
    sent.current = true;
    const input = { code: code.current, wabaId, phoneNumberId };
    start(async () => {
      setMsg({ tone: "info", text: "Connecting your number and setting up message templates…" });
      const r = await connectWhatsApp(input);
      setMsg(r.error ? { tone: "error", text: r.error } : { tone: "ok", text: r.ok ?? "Connected." });
    });
  };

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      let host = "";
      try {
        host = new URL(event.origin).hostname;
      } catch {
        return;
      }
      if (host !== "facebook.com" && !host.endsWith(".facebook.com")) return;
      let data: { type?: string; event?: string; data?: Record<string, string> };
      try {
        data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (data?.type !== "WA_EMBEDDED_SIGNUP") return;
      if (data.event === "FINISH" || data.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING" || data.event === "FINISH_ONLY_WABA") {
        session.current = { wabaId: data.data?.waba_id, phoneNumberId: data.data?.phone_number_id };
        finish();
      } else if (data.event === "CANCEL") {
        setMsg({ tone: "info", text: "Connection cancelled. You can start again any time." });
      } else if (data.event === "ERROR") {
        setMsg({ tone: "error", text: data.data?.error_message || "Meta reported a problem. Please try again." });
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const launch = async () => {
    setMsg(null);
    sent.current = false;
    code.current = null;
    session.current = {};
    if (mock) {
      // Test mode: what Meta would post back after the owner scans the QR code.
      const n = String(Date.now()).slice(-9);
      session.current = { wabaId: `10${n}`, phoneNumberId: `20${n}` };
      code.current = `mock_${n}`;
      finish();
      return;
    }
    let fb: FB;
    try {
      fb = await loadSdk(appId, version);
    } catch {
      setMsg({ tone: "error", text: "Facebook's sign-in couldn't load. Check that pop-ups and facebook.com aren't blocked." });
      return;
    }
    fb.login(
      (response) => {
        if (response.authResponse?.code) {
          code.current = response.authResponse.code;
          finish();
        } else if (!sent.current) {
          setMsg((m) => m ?? { tone: "info", text: "Connection cancelled. You can start again any time." });
        }
      },
      {
        config_id: configId,
        response_type: "code",
        override_default_response_type: true,
        extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
      },
    );
  };

  return (
    <div className="mt-4 space-y-2">
      <button type="button" onClick={launch} disabled={pending} className="btn-primary btn-sm inline-flex" data-testid="wa-connect">
        {pending ? "Connecting…" : label}
      </button>
      {msg ? (
        <p role={msg.tone === "error" ? "alert" : "status"} className={`text-sm ${msg.tone === "error" ? "text-alert" : msg.tone === "ok" ? "font-semibold text-success" : "text-muted"}`}>
          {msg.text}
        </p>
      ) : null}
    </div>
  );
}
