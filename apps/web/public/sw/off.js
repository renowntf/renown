// The kill switch: a worker that removes itself. /sw.js loads this file
// instead of the others when the site is built with RENOWN_SW_OFF=1
// (infra/dokploy/README.md, "Caching"). It takes over from any older worker,
// deletes every store the site's workers made, unregisters, and loads each
// open page again from the network, which then registers no worker.

self.addEventListener("install", () => {
	self.skipWaiting();
});

self.addEventListener("activate", (event) => {
	event.waitUntil(
		(async () => {
			const names = await caches.keys();
			await Promise.all(
				names
					.filter((name) => name.startsWith("renown-"))
					.map((name) => caches.delete(name))
			);
			// A page can only be sent to its address again by the worker that
			// controls it.
			await self.clients.claim();
			await self.registration.unregister();
			const pages = await self.clients.matchAll({ type: "window" });
			for (const client of pages) {
				client.navigate(client.url).catch(() => undefined);
			}
		})()
	);
});
