// Browser notifications in the renown.tf service worker (/sw.js loads this
// file before worker.js). The API sends what the bell gets
// (apps/server/src/push) and this shows it while the site is closed. All of
// it sits in one function, so nothing leaks into the worker's shared scope.
//
// push                    shows the notification, unless the merc is looking
//                         at the site: then the page shows its own card
// notificationclick       marks it read and opens its page, on this site only
// pushsubscriptionchange  hands the browser's new address to the API
//
// The tag is the notification's id in the bell, so one event shows once and
// the page can clear what was read there (src/lib/push/push-shown.ts).

(() => {
	const ICON = "/icons/manifest-icon-192.png";
	const TITLE_MAX = 120;
	const BODY_MAX = 300;
	const TAG_MAX = 200;
	/** How long an open page has to say it shows the notification itself. */
	const PAGE_ANSWER_MS = 1000;
	/** Safari counts a message without a notification against the site. */
	const APPLE = "push.apple.com";

	function text(value, max) {
		return typeof value === "string" ? value.trim().slice(0, max) : "";
	}

	/** The notification in a push message, with a fallback for each part. */
	function readPayload(raw) {
		let value = null;
		try {
			value = JSON.parse(raw);
		} catch {
			// Not JSON: the fallbacks below.
		}
		return {
			at: text(value?.at, TAG_MAX),
			body: text(value?.body, BODY_MAX),
			tag: text(value?.tag, TAG_MAX),
			title: text(value?.title, TITLE_MAX) || "Renown",
			url: text(value?.url, 2000) || "/",
		};
	}

	/** An address on this site; anything else is its front page. */
	function ownUrl(value) {
		const { origin } = self.location;
		try {
			const url = new URL(value, origin);
			if (url.origin === origin) {
				return url.href;
			}
		} catch {
			// Not an address.
		}
		return new URL("/", origin).href;
	}

	function siteWindows() {
		return self.clients.matchAll({
			includeUncontrolled: true,
			type: "window",
		});
	}

	/** Asks the page in front of the merc to show it; false without an answer. */
	async function pageShowsIt() {
		const focused = (await siteWindows()).find((page) => page.focused);
		if (!focused) {
			return false;
		}
		return await new Promise((resolve) => {
			const { port1, port2 } = new MessageChannel();
			const done = (shown) => {
				clearTimeout(timer);
				port1.close();
				resolve(shown);
			};
			const timer = setTimeout(() => done(false), PAGE_ANSWER_MS);
			port1.onmessage = () => done(true);
			focused.postMessage({ type: "renown:notification" }, [port2]);
		});
	}

	async function mustShow() {
		const held = await self.registration.pushManager.getSubscription();
		return Boolean(held && new URL(held.endpoint).hostname.endsWith(APPLE));
	}

	async function show(raw) {
		const [seen, must] = await Promise.all([
			pageShowsIt().catch(() => false),
			mustShow().catch(() => false),
		]);
		if (seen && !must) {
			return;
		}
		const { at, body, tag, title, url } = readPayload(raw);
		await self.registration.showNotification(title, {
			body,
			data: { at, id: tag, url },
			icon: ICON,
			...(tag ? { tag } : {}),
		});
	}

	async function tellApi(path, body) {
		if (!self.RENOWN_API) {
			return;
		}
		await fetch(
			new URL(`/api/renown/notifications${path}`, self.RENOWN_API).href,
			{
				body: JSON.stringify(body),
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				method: "POST",
			}
		).catch(() => undefined);
	}

	async function open(url) {
		const there = (await siteWindows()).find((page) => page.url === url);
		return there ? there.focus() : self.clients.openWindow(url);
	}

	async function renew(event) {
		const key = event.oldSubscription?.options?.applicationServerKey;
		const next =
			event.newSubscription ??
			(key
				? await self.registration.pushManager.subscribe({
						applicationServerKey: key,
						userVisibleOnly: true,
					})
				: null);
		if (next) {
			await tellApi("/push/subscribe", next.toJSON());
		}
	}

	self.addEventListener("push", (event) => {
		event.waitUntil(show(event.data ? event.data.text() : ""));
	});

	self.addEventListener("notificationclick", (event) => {
		const { notification } = event;
		notification.close();
		const { id, url } = notification.data ?? {};
		event.waitUntil(
			Promise.all([
				open(ownUrl(url)),
				id ? tellApi("/read", { ids: [id] }) : undefined,
			])
		);
	});

	self.addEventListener("pushsubscriptionchange", (event) => {
		event.waitUntil(renew(event).catch(() => undefined));
	});
})();
