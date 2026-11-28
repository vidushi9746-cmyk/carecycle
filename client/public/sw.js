/* CareCycle service worker: device push reminders with Taken / Snooze actions. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("push", event => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "CareCycle", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "CareCycle";
  const options = {
    body: data.body || "",
    tag: data.tag || undefined,
    renotify: !!data.tag,
    requireInteraction: !!data.token,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    actions: Array.isArray(data.actions) ? data.actions.slice(0, 2) : [],
    data: { url: data.url || "/app", token: data.token || null },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

async function openUrl(url) {
  const target = new URL(url, self.location.origin).href;
  const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const c of all) {
    if (c.url.startsWith(self.location.origin) && "focus" in c) {
      try {
        await c.navigate(target);
      } catch {
        /* cross-origin or unsupported navigate */
      }
      return c.focus();
    }
  }
  return self.clients.openWindow(target);
}

self.addEventListener("notificationclick", event => {
  const n = event.notification;
  const { url, token } = n.data || {};
  n.close();
  if ((event.action === "taken" || event.action === "snooze") && token) {
    event.waitUntil(
      fetch("/api/push/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, action: event.action }),
      })
        .then(async r => {
          if (!r.ok) throw new Error(await r.text());
          const done = event.action === "taken" ? "Marked as taken" : "Snoozed for 15 minutes";
          return self.registration.showNotification(done, { body: n.body, tag: n.tag, icon: "/icon-192.png", silent: true });
        })
        .catch(() => openUrl(url || "/app"))
    );
    return;
  }
  event.waitUntil(openUrl(url || "/app"));
});
