import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";

import type * as Bar from "./use-taunt-bar";

// The taunt bar on its way to the API: a change that does not get there is
// sent again and never undone, and one merc's bar never becomes another's.
// Made-up mercs only.

const ONE = "merc-one";
const TWO = "merc-two";
const TAUNT = "conga";
const realFetch = globalThis.fetch;
let bar: typeof Bar;
let up = true;
let sent: unknown[] = [];

const slots = (...ids: (string | null)[]) => ({ off: [], slots: ids });

/** An answer of the API for this merc, asked just now. */
const answered = (mine: unknown, merc: string) =>
	bar.adoptTauntBar(mine, bar.tauntBarVersion(), merc);

function settle(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 5));
}

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	globalThis.fetch = ((_input: URL, init?: RequestInit) => {
		if (!up) {
			return Promise.reject(new TypeError("offline"));
		}
		sent.push(JSON.parse(String(init?.body)));
		return Promise.resolve(Response.json({}));
	}) as unknown as typeof fetch;
	bar = await import("./use-taunt-bar");
});

beforeEach(async () => {
	up = true;
	answered(slots(null, null), ONE);
	await settle();
	sent = [];
});

afterAll(() => {
	globalThis.fetch = realFetch;
});

describe("a change of the bar", () => {
	test("is sent, and says that it saved", async () => {
		expect(await bar.saveTauntBar(slots(TAUNT))).toBe(true);
		expect(sent).toEqual([slots(TAUNT)]);
	});

	test("that did not get there says so, and goes with the next answer", async () => {
		up = false;
		expect(await bar.saveTauntBar(slots(TAUNT))).toBe(false);
		up = true;
		// The API still has the old bar: the new one wins and is sent.
		answered(slots(null, "weapon"), ONE);
		await settle();
		expect(sent).toEqual([slots(TAUNT)]);
		answered(slots("weapon"), ONE);
		await settle();
		expect(sent).toHaveLength(1);
	});

	test("made while another is on its way goes too, the newest last", async () => {
		const first = bar.saveTauntBar(slots(TAUNT));
		const second = bar.saveTauntBar(slots(null, TAUNT));
		expect(await Promise.all([first, second])).toEqual([true, true]);
		expect(sent.at(-1)).toEqual(slots(null, TAUNT));
	});
});

describe("the next merc in the same browser", () => {
	test("does not get the bar of the one before", async () => {
		await bar.saveTauntBar(slots(TAUNT));
		sent = [];
		answered(null, TWO);
		await settle();
		expect(sent).toEqual([]);
	});

	test("nor a change that one never got to send", async () => {
		up = false;
		await bar.saveTauntBar(slots(TAUNT));
		up = true;
		answered(slots("weapon"), TWO);
		await settle();
		expect(sent).toEqual([]);
	});
});

describe("signing out", () => {
	test("takes the bar off the page, and sends nothing more", async () => {
		await bar.saveTauntBar(slots(TAUNT));
		expect(bar.tauntBarNow()).toEqual(slots(TAUNT));
		bar.forgetTauntBar();
		expect(bar.tauntBarNow()).toEqual(slots());
		sent = [];
		await bar.saveTauntBar(slots("weapon"));
		expect(bar.tauntBarNow()).toEqual(slots("weapon"));
		expect(sent).toEqual([]);
	});

	test("keeps a change that did not get there for the merc's return", async () => {
		up = false;
		await bar.saveTauntBar(slots(TAUNT));
		bar.forgetTauntBar();
		up = true;
		answered(slots("weapon"), ONE);
		await settle();
		expect(sent).toEqual([slots(TAUNT)]);
		expect(bar.tauntBarNow()).toEqual(slots(TAUNT));
	});
});

describe("what the device keeps", () => {
	test("a bar from before bars had an owner is nobody's", () => {
		expect(bar.parseKeptBar(JSON.stringify(slots(TAUNT)))).toEqual({
			bar: slots(TAUNT),
			owner: null,
			unsent: false,
		});
	});

	test("words that are no bar are an empty one", () => {
		for (const raw of [null, "", "{", "[]", "7"]) {
			expect(bar.parseKeptBar(raw).bar).toEqual(slots());
		}
	});
});
