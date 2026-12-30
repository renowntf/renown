import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import type { Surge } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { SurgeRemind } from "./surge-remind";

// The web env needs an API address to load.
process.env.NEXT_PUBLIC_SERVER_URL ??= "http://localhost:3000";

const { RemindSwitch } = await import("./surge-remind");
const { readRemind, saveRemind } = await import("./surge-remind-requests");
const { SurgeTicket } = await import("./surge-ticket");

function remind(
	state: SurgeRemind["state"],
	saving = false
): { remind: SurgeRemind } {
	return {
		remind: {
			onFlip: () => undefined,
			onRetry: () => undefined,
			saving,
			state,
		},
	};
}

const markup = (state: SurgeRemind["state"], saving = false) =>
	renderToStaticMarkup(<RemindSwitch {...remind(state, saving)} />);

describe("the Remind me switch", () => {
	test("shows the saved side, and says what it does", () => {
		expect(markup(false)).toContain('role="switch"');
		expect(markup(false)).toContain('aria-checked="false"');
		expect(markup(true)).toContain('aria-checked="true"');
		expect(markup(true)).toContain("Remind me");
		expect(markup(true)).toContain("10 minutes before each surge event");
	});

	test("takes no press until the saved side is known", () => {
		expect(markup("loading")).toContain('disabled=""');
		expect(markup("loading")).toContain('aria-busy="true"');
	});

	test("is marked while it saves and keeps the keyboard's focus", () => {
		expect(markup(true, true)).toContain('aria-disabled="true"');
		// A disabled switch would drop the focus.
		expect(markup(true, true)).not.toContain('disabled=""');
	});

	test("one that did not load says so and can be tried again", () => {
		const failed = markup("failed");
		expect(failed).not.toContain('role="switch"');
		expect(failed).toContain("Your reminder did not load.");
		expect(failed).toContain("Try again");
	});
});

describe("on the surge ticket", () => {
	const MINUTE = 60_000;

	/** The ticket of an example event that starts in so many minutes. */
	function ticket(startsIn: number, shown: SurgeRemind | null): string {
		const now = Date.now();
		const surge: Surge = {
			endsAt: new Date(now + (startsIn + 15) * MINUTE).toISOString(),
			flash: false,
			id: "ocs-20260101-1",
			kind: "overcharge",
			startsAt: new Date(now + startsIn * MINUTE).toISOString(),
		};
		const isOn = startsIn <= 0;
		return renderToStaticMarkup(
			<SurgeTicket
				remind={shown}
				surges={{
					answer: {
						active: isOn ? surge : null,
						now: new Date(now).toISOString(),
						upcoming: isOn ? [] : [surge],
					},
					skew: 0,
				}}
			/>
		);
	}

	test("stands by the next event, for a signed-in merc only", () => {
		expect(ticket(30, remind(false).remind)).toContain('role="switch"');
		expect(ticket(30, null)).not.toContain('role="switch"');
	});

	test("leaves the room to an event that is on", () => {
		expect(ticket(-1, remind(false).remind)).not.toContain('role="switch"');
	});
});

describe("asking and saving", () => {
	const realFetch = globalThis.fetch;
	const timer = { now: new AbortController() };
	let timeout: ReturnType<typeof spyOn>;

	beforeEach(() => {
		timer.now = new AbortController();
		timeout = spyOn(AbortSignal, "timeout").mockImplementation(
			() => timer.now.signal
		);
	});

	afterEach(() => {
		timeout.mockRestore();
		globalThis.fetch = realFetch;
	});

	function answer(status: number, body: unknown = {}): void {
		globalThis.fetch = (() =>
			Promise.resolve(
				new Response(JSON.stringify(body), { status })
			)) as unknown as typeof fetch;
	}

	test("reads the saved side", async () => {
		answer(200, { on: true });
		expect(await readRemind()).toBe(true);
		answer(200, { on: false });
		expect(await readRemind()).toBe(false);
	});

	test("no switch without a session or a Steam account", async () => {
		answer(401);
		expect(await readRemind()).toBe("none");
		answer(409, { code: "STEAM_REQUIRED" });
		expect(await readRemind()).toBe("none");
	});

	test("an answer that is no answer is a failed read", async () => {
		answer(503);
		expect(await readRemind()).toBeNull();
		answer(200, { on: "yes" });
		expect(await readRemind()).toBeNull();
	});

	test("a refused save is not saved", async () => {
		answer(200, { on: true });
		expect(await saveRemind(true)).toBe(true);
		answer(503);
		expect(await saveRemind(true)).toBe(false);
	});

	test("a request that hangs ends as a failed one", async () => {
		globalThis.fetch = ((_url: unknown, init: RequestInit) =>
			new Promise((_answer, fail) => {
				init.signal?.addEventListener("abort", () => fail(init.signal?.reason));
			})) as unknown as typeof fetch;
		const read = readRemind();
		const save = saveRemind(true);
		timer.now.abort(new DOMException("Example", "TimeoutError"));
		expect(await read).toBeNull();
		expect(await save).toBe(false);
	});
});
