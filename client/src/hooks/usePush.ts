import { trpc } from "@/lib/trpc";
import { useCallback, useEffect, useState } from "react";
function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
export function pushSupported() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && typeof Notification !== "undefined";
}
/** Device push subscription for dose reminders and caregiver alerts. */
export function usePush() {
  const supported = pushSupported();
  const utils = trpc.useUtils();
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [checking, setChecking] = useState(supported);
  const [busy, setBusy] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(supported ? Notification.permission : "unsupported");
  const subscribeM = trpc.push.subscribe.useMutation();
  const unsubscribeM = trpc.push.unsubscribe.useMutation();
  const testM = trpc.push.test.useMutation();
  useEffect(() => {
    if (!supported) return;
    let alive = true;
    navigator.serviceWorker.ready
      .then(reg => reg.pushManager.getSubscription())
      .then(sub => {
        if (!alive) return;
        setEndpoint(sub?.endpoint ?? null);
        // Keep the server copy fresh (e.g. after a DB reset or a new login on this device).
        if (sub) {
          const j = sub.toJSON();
          if (j.keys?.p256dh && j.keys?.auth) subscribeM.mutate({ endpoint: sub.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth }, userAgent: navigator.userAgent.slice(0, 255) });
        }
      })
      .catch(() => undefined)
      .finally(() => alive && setChecking(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported]);
  const enable = useCallback(async () => {
    if (!supported) throw new Error("This browser doesn't support push notifications.");
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "granted") throw new Error("Notifications are blocked for this site. Allow them in your browser settings.");
      const { publicKey } = await utils.push.publicKey.fetch();
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
      const j = sub.toJSON();
      if (!j.keys?.p256dh || !j.keys?.auth) throw new Error("The browser returned an incomplete subscription.");
      await subscribeM.mutateAsync({ endpoint: sub.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth }, userAgent: navigator.userAgent.slice(0, 255) });
      setEndpoint(sub.endpoint);
      utils.push.devices.invalidate();
    } finally {
      setBusy(false);
    }
  }, [supported, utils, subscribeM]);
  const disable = useCallback(async () => {
    if (!supported) return;
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await unsubscribeM.mutateAsync({ endpoint: sub.endpoint }).catch(() => undefined);
        await sub.unsubscribe();
      }
      setEndpoint(null);
      utils.push.devices.invalidate();
    } finally {
      setBusy(false);
    }
  }, [supported, utils, unsubscribeM]);
  return {
    supported,
    permission,
    subscribed: !!endpoint,
    checking,
    busy,
    enable,
    disable,
    test: () => testM.mutateAsync(),
    testing: testM.isPending,
  };
}
