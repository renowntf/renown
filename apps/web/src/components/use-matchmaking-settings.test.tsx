import { afterAll, beforeAll, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { PingLimitLine as PingLimitLineType } from "./portal/ping-limit-line";
import type * as SettingsModule from "./use-matchmaking-settings";

const realFetch = globalThis.fetch;
const answers: Response[] = [];

let settings: typeof SettingsModule;
let PingLimitLine: typeof PingLimitLineType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	globalThis.fetch = Object.assign(
		() => Promise.resolve(answers.shift() ?? Response.json({})),
		{ preconnect: realFetch.preconnect }
	);
	settings = await import("./use-matchmaking-settings");
	({ PingLimitLine } = await import("./portal/ping-limit-line"));
});

afterAll(() => {
	globalThis.fetch = realFetch;
});

function Probe() {
	const { load, open } = settings.useMatchmakingSettings(true);
	return `${load} ${open ? "open" : "closed"}`;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

const line = () => renderToStaticMarkup(<PingLimitLine enabled />);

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

	// Settings that are in are not read again.
	settings.openMatchmakingSettings();
	expect(renderToStaticMarkup(<Probe />)).toBe("ready open");
	settings.closeMatchmakingSettings();
});
