import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { toast } from "sonner";

import type { PingLimitLine as PingLimitLineType } from "./portal/ping-limit-line";
import type * as SettingsModule from "./use-matchmaking-settings";

const page = globalThis as unknown as Record<string, unknown>;
const real = ["document", "fetch"].map(
	(name) => [name, Object.getOwnPropertyDescriptor(page, name)] as const
);
const put = (name: string, value: unknown) =>
	Object.defineProperty(page, name, {
		configurable: true,
		value,
		writable: true,
	});

/** The API's next answers to a read and to a save; what the page asked it. */
const answers: (Promise<Response> | Response)[] = [];
const saveAnswers: Response[] = [];
let asked: { body: unknown; method: string }[] = [];

let settings: typeof SettingsModule;
let PingLimitLine: typeof PingLimitLineType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	settings = await import("./use-matchmaking-settings");
	({ PingLimitLine } = await import("./portal/ping-limit-line"));
	put("document", { addEventListener() {}, visibilityState: "visible" });
	put("fetch", async (_url: URL, init: RequestInit = {}) => {
		const method = init.method ?? "GET";
		asked.push({
			body: typeof init.body === "string" ? JSON.parse(init.body) : null,
			method,
		});
		const next = (method === "PUT" ? saveAnswers : answers).shift();
		return (await next) ?? Response.json({});
	});
});

beforeEach(() => {
	answers.length = 0;
	saveAnswers.length = 0;
	asked = [];
});

afterAll(() => {
	for (const [name, descriptor] of real) {
		if (descriptor) {
			Object.defineProperty(page, name, descriptor);
		} else {
			delete page[name];
		}
	}
});

function Probe() {
	const { load, open } = settings.useMatchmakingSettings(true);
	return `${load} ${open ? "open" : "closed"}`;
}

function Stored() {
	return JSON.stringify(settings.useMatchmakingSettings(true).settings);
}

/** The settings on screen. */
const shown = () =>
	JSON.parse(renderToStaticMarkup(<Stored />).replaceAll("&quot;", '"'));

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

const line = () => renderToStaticMarkup(<PingLimitLine enabled />);

/** Closes the dialog and opens it again: the API has these settings. */
async function reopen(stored: object) {
	answers.push(Response.json(stored));
	settings.closeMatchmakingSettings();
	settings.openMatchmakingSettings();
	await settle();
	asked = [];
}

test("opening the dialog again reads settings that did not load", async () => {
	answers.push(
		new Response(null, { status: 503 }),
		Response.json({ pingLimit: 150 })
	);

	settings.openMatchmakingSettings();
	await settle();
	expect(renderToStaticMarkup(<Probe />)).toBe("error open");
	// Not known is not the same as off.
	expect(line()).toContain("Ping limit");
	expect(line()).not.toContain("Ping limit off");

	settings.closeMatchmakingSettings();
	settings.openMatchmakingSettings();
	await settle();
	expect(renderToStaticMarkup(<Probe />)).toBe("ready open");
	expect(line()).toContain("Ping limit 150");
});

test("the dialog reads what another device changed each time it opens", async () => {
	await reopen({ pingLimit: 150 });
	answers.push(Response.json({ pingLimit: 90 }));
	settings.closeMatchmakingSettings();
	settings.openMatchmakingSettings();
	// The settings it had stay on screen until the new ones are in.
	expect(line()).toContain("Ping limit 150");
	await settle();
	expect(line()).toContain("Ping limit 90");

	// A read that fails keeps them, and says so.
	answers.push(new Response(null, { status: 503 }));
	settings.openMatchmakingSettings();
	await settle();
	expect(renderToStaticMarkup(<Probe />)).toBe("error open");
	expect(line()).toContain("Ping limit 90");
});

test("a save sends only what changed, before the next read", async () => {
	await reopen({ inviteMode: "request", pingLimit: 150 });
	settings.updateSettings({ inviteMode: "freely" });
	settings.updateSettings({ autoQueue: true });
	settings.updateSettings({ ignoreInvites: true });
	await settle();
	settings.openMatchmakingSettings();
	await settle();
	const saves = asked.filter(({ method }) => method === "PUT");
	expect(Object.assign({}, ...saves.map(({ body }) => body))).toEqual({
		autoQueue: true,
		ignoreInvites: true,
		inviteMode: "freely",
	});
	expect(asked.at(-1)?.method).toBe("GET");
});

test("an older answer does not undo a change made while it was on its way", async () => {
	await reopen({ ignoreInvites: false, pingLimit: 150 });
	let answer: (response: Response) => void = () => undefined;
	answers.push(
		new Promise<Response>((resolve) => {
			answer = resolve;
		})
	);
	settings.openMatchmakingSettings();
	await settle();
	settings.updateSettings({ ignoreInvites: true });
	answer(Response.json({ ignoreInvites: false, pingLimit: 90 }));
	await settle();
	expect(shown()).toMatchObject({ ignoreInvites: true, pingLimit: 90 });
});

test("a change that was not saved does not stay on screen", async () => {
	const error = spyOn(toast, "error");
	await reopen({ pingLimit: 150 });
	saveAnswers.push(new Response(null, { status: 503 }));
	answers.push(Response.json({ pingLimit: 150 }));
	settings.updateSettings({ pingLimit: 60 });
	expect(line()).toContain("Ping limit 60");
	// Opening the dialog sends a change that still waits.
	settings.openMatchmakingSettings();
	await settle();
	expect(error).toHaveBeenCalledWith(
		"Your matchmaking settings were not saved. Try again."
	);
	expect(line()).toContain("Ping limit 150");
	error.mockRestore();
});
