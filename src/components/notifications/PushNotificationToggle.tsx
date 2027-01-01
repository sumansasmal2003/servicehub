"use client";

import { useCallback, useEffect, useState } from "react";
import { BellOff, BellRing, Check, Loader2, Send } from "lucide-react";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

interface PushNotificationToggleProps {
  compact?: boolean;
}

export function PushNotificationToggle({
  compact = false,
}: PushNotificationToggleProps) {
  const [supported, setSupported] = useState(false);
  const [permission, setPermission] =
    useState<NotificationPermission>("default");
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{
    text: string;
    tone: "ok" | "err";
  } | null>(null);

  const showFeedback = useCallback((text: string, tone: "ok" | "err" = "ok") => {
    setFeedback({ text, tone });
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 4500);
    return () => clearTimeout(t);
  }, [feedback]);

  const syncSubscriptionState = useCallback(async () => {
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window)
    ) {
      setSupported(false);
      return;
    }

    setSupported(true);
    setPermission(Notification.permission);

    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      if (!reg) {
        setSubscribed(false);
        return;
      }
      const existing = await reg.pushManager.getSubscription();
      setSubscribed(Boolean(existing));
    } catch {
      setSubscribed(false);
    }
  }, []);

  useEffect(() => {
    syncSubscriptionState();
  }, [syncSubscriptionState]);

  async function handleEnable() {
    if (busy) return;
    setBusy(true);
    setFeedback(null);

    try {
      const metaRes = await fetch("/api/v1/push/subscribe", {
        cache: "no-store",
      });
      const metaJson = await metaRes.json();
      if (!metaRes.ok || !metaJson.success) {
        showFeedback(metaJson.message || "Sign in to enable push alerts.", "err");
        return;
      }

      const publicKey = String(metaJson.data?.vapidPublicKey || "");
      if (!publicKey) {
        showFeedback("VAPID keys are not configured on the server.", "err");
        return;
      }

      const perm = await Notification.requestPermission();
      setPermission(perm);

      if (perm !== "granted") {
        showFeedback(
          perm === "denied"
            ? "Blocked in browser settings. Allow notifications for this site."
            : "Notification permission dismissed.",
          "err"
        );
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
      });
      await navigator.serviceWorker.ready;

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }

      const jsonSub = sub.toJSON();
      if (!jsonSub.endpoint || !jsonSub.keys?.p256dh || !jsonSub.keys?.auth) {
        showFeedback("Browser returned an incomplete subscription.", "err");
        return;
      }

      const saveRes = await fetch("/api/v1/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: jsonSub.endpoint,
          keys: {
            p256dh: jsonSub.keys.p256dh,
            auth: jsonSub.keys.auth,
          },
        }),
      });
      const saveJson = await saveRes.json();
      if (!saveRes.ok || !saveJson.success) {
        showFeedback(
          saveJson.message || "Could not save push subscription.",
          "err"
        );
        return;
      }

      setSubscribed(true);
      showFeedback("Device push alerts enabled.", "ok");
    } catch (err) {
      showFeedback(
        err instanceof Error ? err.message : "Could not enable push alerts.",
        "err"
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable() {
    if (busy) return;
    setBusy(true);
    setFeedback(null);

    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();

      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe();
        await fetch("/api/v1/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint }),
        });
      }

      setSubscribed(false);
      showFeedback("Push alerts paused on this device.", "ok");
    } catch {
      showFeedback("Could not disable push alerts.", "err");
    } finally {
      setBusy(false);
    }
  }

  async function handleSendTest() {
    if (testing) return;
    setTesting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/push/test", { method: "POST" });
      const json = await res.json();
      if (res.ok && json.success) {
        showFeedback("Test push sent to this device.", "ok");
      } else {
        showFeedback(json.message || "Test push failed.", "err");
      }
    } catch {
      showFeedback("Network error sending test push.", "err");
    } finally {
      setTesting(false);
    }
  }

  if (!supported) return null;

  return (
    <div
      className={
        compact
          ? "border-b border-[#09090b] bg-[#f5f6f2] px-4 py-2.5"
          : "border border-[#09090b] bg-[#f5f6f2] px-4 py-3"
      }
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center border border-[#09090b] ${
              subscribed
                ? "bg-[#b3fc00] text-[#09090b]"
                : "bg-white text-zinc-700"
            }`}
          >
            {subscribed ? (
              <BellRing className="h-3.5 w-3.5" />
            ) : (
              <BellOff className="h-3.5 w-3.5" />
            )}
          </span>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="truncate font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-950">
                Desktop Push
              </p>
              <span
                className={`border px-1.5 py-0.2 font-mono text-[8px] font-black uppercase ${
                  permission === "denied"
                    ? "border-red-600 bg-red-50 text-red-700"
                    : subscribed
                    ? "border-[#09090b] bg-[#09090b] text-[#b3fc00]"
                    : "border-zinc-400 bg-white text-zinc-600"
                }`}
              >
                {permission === "denied"
                  ? "Blocked"
                  : subscribed
                  ? "Active"
                  : "Off"}
              </span>
            </div>
            <p className="truncate text-[10px] text-zinc-600">
              {permission === "denied"
                ? "Allow notifications in browser site settings"
                : subscribed
                ? "Instant OS alerts even when tab is closed"
                : "Get instant browser alerts for new updates"}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {/* {subscribed && (
            <button
              type="button"
              disabled={testing}
              onClick={handleSendTest}
              title="Send a test browser notification"
              className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-2 py-1 font-mono text-[9px] font-extrabold uppercase text-zinc-900 transition-colors hover:bg-[#f7ffe6] disabled:opacity-50"
            >
              {testing ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Send className="h-3 w-3" />
              )}
              Test
            </button>
          )} */}

          <button
            type="button"
            disabled={busy || permission === "denied"}
            onClick={subscribed ? handleDisable : handleEnable}
            className={`inline-flex items-center gap-1 border border-[#09090b] px-2.5 py-1 font-mono text-[9px] font-extrabold uppercase transition-colors disabled:opacity-45 ${
              subscribed
                ? "bg-white text-zinc-900 hover:border-red-600 hover:bg-red-50 hover:text-red-700"
                : "bg-[#b3fc00] text-[#09090b] hover:bg-[#a1e300]"
            }`}
          >
            {busy && <Loader2 className="h-3 w-3 animate-spin" />}
            {permission === "denied"
              ? "Blocked"
              : subscribed
              ? "Disable"
              : "Enable"}
          </button>
        </div>
      </div>

      {feedback && (
        <p
          className={`mt-2 flex items-center gap-1 border-t border-zinc-200 pt-1.5 font-mono text-[10px] font-bold ${
            feedback.tone === "err" ? "text-red-600" : "text-[#364c00]"
          }`}
        >
          {feedback.tone === "ok" && <Check className="h-3 w-3 shrink-0" />}
          <span>{feedback.text}</span>
        </p>
      )}
    </div>
  );
}
