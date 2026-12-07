/* Fiesta Service Worker v2 — Loud Push + Visible Client Overlay */
self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data = {};
  try {
    data = event.data.json();
  } catch {
    data = { title: "Fiesta.", body: event.data.text() };
  }

  const title = data.title || "Fiesta.";
  const tag = data.tag || data.kind || "fiesta";
  const isImportant = Boolean(data.important || data.kind === "snacks_ready");

  const options = {
    body: data.body || "",
    icon: data.icon || "/icon-192.png",
    badge: data.badge || "/icon-192.png",
    tag,
    renotify: true,
    requireInteraction: isImportant,
    vibrate: [200, 100, 200, 100, 200],
    silent: false,
    timestamp: data.sentAt ? Date.parse(data.sentAt) : Date.now(),
    data: data.data || { id: data.id, url: "/" },
  };

  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, options);
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const visibleClients = clients.filter((c) => c.visibilityState === "visible");
      if (visibleClients.length > 0) {
        for (const client of visibleClients) {
          client.postMessage({
            type: "fiesta-notification",
            id: data.id,
            kind: data.kind || "custom",
            title,
            body: data.body || "",
            sentAt: data.sentAt || new Date().toISOString(),
            important: isImportant,
          });
        }
        setTimeout(async () => {
          const shown = await self.registration.getNotifications({ tag });
          shown.forEach((n) => n.close());
        }, 1000);
      }
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const notifData = event.notification.data || {};
  const targetUrl = notifData.url || "/";
  const urlWithId = notifData.id ? `${targetUrl}?notif=${notifData.id}` : targetUrl;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.focus();
          if (notifData.id) {
            client.postMessage({ type: "fiesta-notification-open", id: notifData.id });
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(urlWithId);
      }
    })
  );
});
