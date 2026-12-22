import { beforeEach, describe, expect, test } from "bun:test";

import { loadWorker } from "./sw-load";

// The worker's notifications (public/sw/push.js), with the browser's
// windows, notifications and network stood in for.

const ORIGIN = "https://renown.example";
const API = "https://api.renown.example";

type Listener = (event: unknown) => void;

interface Shown {
	options: { body: string; data: Record<string, string>; tag?: string };
	title: string;
}

interface Page {
	focus: () => Promise<void>;
	focused: boolean;
	postMessage: (message: unknown, ports: readonly MessagePort[]) => void;
	url: string;
}

let listeners: Map<string, Listener>;
let shown: Shown[];
let opened: string[];
let sent: { body: unknown; url: string }[];
let pages: Page[];
let endpoint: string;

function page(fields: Partial<Page>): Page {
	return {
		focus: () => {
			opened.push("focused");
			return Promise.resolve();
		},
		focused: false,
		postMessage: () => undefined,
		url: `${ORIGIN}/`,
		...fields,
	};
}

function subscription(address: string) {
	return { endpoint: address, toJSON: () => ({ endpoint: address }) };
}

beforeEach(() => {
	listeners = new Map();
	shown = [];
	opened = [];
	sent = [];
	pages = [];
	endpoint = "https://fcm.googleapis.com/fcm/send/example";
	const self = {
		addEventListener: (type: string, listener: Listener) => {
			listeners.set(type, listener);
		},
		clients: {
			matchAll: () => Promise.resolve(pages),
			openWindow: (url: string) => {
				opened.push(url);
				return Promise.resolve(null);
			},
		},
		location: { origin: ORIGIN },
		registration: {
			pushManager: {
				getSubscription: () => Promise.resolve(subscription(endpoint)),
				subscribe: () => Promise.resolve(subscription("renewed")),
			},
			showNotification: (title: string, options: Shown["options"]) => {
				shown.push({ options, title });
				return Promise.resolve();
			},
		},
		RENOWN_API: API,
	};
	const fetch = (url: string, init: { body: string }) => {
		sent.push({ body: JSON.parse(init.body), url });
		return Promise.resolve(new Response("{}"));
	};
	loadWorker(["push.js"], { fetch, self }, []);
});

async function fire(type: string, fields: Record<string, unknown>) {
	const pending: Promise<unknown>[] = [];
	listeners.get(type)?.({
		...fields,
		waitUntil: (work: Promise<unknown>) => {
			pending.push(work);
		},
	});
	await Promise.all(pending);
}

const READY = {
	at: "2026-11-20T12:00:00.000Z",
	body: "Press Ready to keep your place.",
	tag: "notice-1",
	title: "Your match is ready!",
	url: "/play",
};

function push(value: unknown) {
	return fire("push", {
		data: {
			text: () => (typeof value === "string" ? value : JSON.stringify(value)),
		},
	});
}

describe("a push message", () => {
	test("shows under its id, so one event shows once", async () => {
		await push(READY);
		expect(shown).toHaveLength(1);
		expect(shown[0]?.title).toBe(READY.title);
		expect(shown[0]?.options).toMatchObject({
			body: READY.body,
			data: { at: READY.at, id: "notice-1", url: "/play" },
			tag: "notice-1",
		});
	});

	test("that cannot be read still shows something", async () => {
		await push("not json");
		expect(shown[0]?.title).toBe("Renown");
		expect(shown[0]?.options.data.url).toBe("/");
	});

	test("stays quiet when the page in front shows it", async () => {
		pages = [
			page({
				focused: true,
				postMessage: (_message, ports) => ports[0]?.postMessage(true),
			}),
		];
		await push(READY);
		expect(shown).toEqual([]);
	});

	test("shows when the page is behind or does not answer", async () => {
		pages = [page({ focused: false })];
		await push(READY);
		pages = [page({ focused: true })];
		await push(READY);
		expect(shown).toHaveLength(2);
	});

	test("always shows in Safari", async () => {
		endpoint = "https://web.push.apple.com/example";
		pages = [
			page({
				focused: true,
				postMessage: (_message, ports) => ports[0]?.postMessage(true),
			}),
		];
		await push(READY);
		expect(shown).toHaveLength(1);
	});
});

describe("a click", () => {
	function click(data: Record<string, string>) {
		return fire("notificationclick", {
			notification: { close: () => undefined, data },
		});
	}

	test("opens the page and marks the notification read", async () => {
		await click({ id: "notice-1", url: "/play" });
		expect(opened).toEqual([`${ORIGIN}/play`]);
		expect(sent).toEqual([
			{
				body: { ids: ["notice-1"] },
				url: `${API}/api/renown/notifications/read`,
			},
		]);
	});

	test("goes to a window already there", async () => {
		pages = [page({ url: `${ORIGIN}/play` })];
		await click({ id: "notice-1", url: "/play" });
		expect(opened).toEqual(["focused"]);
	});

	test("never opens another site", async () => {
		for (const url of ["https://example.com/", "//example.com", "http://["]) {
			await click({ id: "", url });
		}
		expect(opened).toEqual([`${ORIGIN}/`, `${ORIGIN}/`, `${ORIGIN}/`]);
	});
});

test("a new address of the browser goes to the API", async () => {
	await fire("pushsubscriptionchange", {
		oldSubscription: { options: { applicationServerKey: new ArrayBuffer(2) } },
	});
	expect(sent).toEqual([
		{
			body: { endpoint: "renewed" },
			url: `${API}/api/renown/notifications/push/subscribe`,
		},
	]);
});
