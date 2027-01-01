/* ServiceHub Web Push Service Worker */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {};

  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = {
        title: "ServiceHub Update",
        body: event.data.text(),
      };
    }
  }

  const title = payload.title || "ServiceHub Notification";
  const body =
    payload.body || payload.message || "You have a new update on ServiceHub.";
  const targetUrl = payload.url || payload.href || "/";

  const options = {
    body,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: payload.tag || `servicehub-${payload.category || "general"}`,
    renotify: true,
    vibrate: [120, 60, 120],
    data: {
      url: targetUrl,
      category: payload.category || "general",
    },
    actions: Array.isArray(payload.actions) ? payload.actions : [],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const targetPath = event.notification.data?.url || "/";
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clientList) => {
        for (const client of clientList) {
          if (
            client.url.startsWith(self.location.origin) &&
            "focus" in client
          ) {
            if ("navigate" in client && client.url !== targetUrl) {
              try {
                await client.navigate(targetUrl);
              } catch {
                // Ignore if browser restricts navigation on this client
              }
            }
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
