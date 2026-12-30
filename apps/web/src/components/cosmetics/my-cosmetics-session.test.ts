import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";

import type * as Mine from "./my-cosmetics";

// The wallet on a page that stays open: read again when the merc comes back
// to the tab, and forgotten when they sign out. Made-up mercs only.

const ONE = "76561190000000001";
const TWO = "76561190000000002";
const GLOBALS = ["document", "fetch", "window"] as const;
const real = GLOBALS.map((name) => ({
	name,
	was: Object.getOwnPropertyDescriptor(globalThis, name),
}));

let mine: typeof Mine;
let page: EventTarget;
let tab: EventTarget & { visibilityState: string };
let signedIn: string | null = ONE;
let wallets: Record<string, { bars: number; owned: string[]; steamId: string }>;
/** How often the page asked for the wallet. */
let asks = 0;
let up = true;
/** While true, answers wait in `waiting` until the test lets them go. */
let slow = false;
let waiting: (() => void)[] = [];
let now = Date.UTC(2030, 0, 1);

async function answer(input: URL, init?: RequestInit): Promise<Response> {
	const merc = signedIn;
	const isWallet = input.pathname.endsWith("/cosmetics/me");
	const isBuy = input.pathname.endsWith("/cosmetics/buy");
	if (isWallet) {
		asks += 1;
	}
	if (slow && (isWallet || isBuy)) {
		await new Promise<void>((resolve) => {
			waiting.push(resolve);
		});
	}
	if (!(up && (isWallet || isBuy))) {
		return Response.json({}, { status: 503 });
	}
	if (!merc) {
		return Response.json({ error: "Sign in" }, { status: 401 });
	}
	const wallet = wallets[merc];
	if (isBuy) {
		const { itemId } = JSON.parse(String(init?.body)) as { itemId: string };
		wallet?.owned.push(itemId);
	}
	return Response.json(wallet);
}

function settle(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 5));
}

function later(ms: number): void {
	now += ms;
	setSystemTime(new Date(now));
}

async function comeBack(): Promise<void> {
	page.dispatchEvent(new Event("focus"));
	tab.dispatchEvent(new Event("visibilitychange"));
	await settle();
}

/** The wallet on show, or null while there is none. */
function shown() {
	const answered = mine.myCosmetics();
	return answered.status === "ready"
		? { bars: answered.data.bars, owned: answered.data.owned }
		: null;
}

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	mine = await import("./my-cosmetics");
	page = new EventTarget();
	tab = Object.assign(new EventTarget(), { visibilityState: "visible" });
	for (const [name, value] of [
		["document", tab],
		["fetch", answer],
		["window", page],
	] as const) {
		Object.defineProperty(globalThis, name, {
			configurable: true,
			value,
			writable: true,
		});
	}
});

beforeEach(() => {
	mine.forgetMyCosmetics();
	signedIn = ONE;
	wallets = {
		[ONE]: { bars: 10, owned: ["hat-one"], steamId: ONE },
		[TWO]: { bars: 3, owned: ["hat-two"], steamId: TWO },
	};
	asks = 0;
	up = true;
	slow = false;
	waiting = [];
	tab.visibilityState = "visible";
	later(60_000);
});

afterAll(() => {
	mine.forgetMyCosmetics();
	setSystemTime();
	for (const { name, was } of real) {
		if (was) {
			Object.defineProperty(globalThis, name, was);
		} else {
			Reflect.deleteProperty(globalThis, name);
		}
	}
});

describe("coming back to the tab", () => {
	test("shows the bars earned meanwhile", async () => {
		const stop = mine.watchMyCosmetics();
		await settle();
		expect(shown()?.bars).toBe(10);
		wallets[ONE] = { bars: 14, owned: ["hat-one"], steamId: ONE };
		later(31_000);
		await comeBack();
		stop();
		expect(shown()?.bars).toBe(14);
		// Focus and visibilitychange came both, and asked once.
		expect(asks).toBe(2);
	});

	test("asks nothing right after the last look, hidden, or once left", async () => {
		const stop = mine.watchMyCosmetics();
		await settle();
		await comeBack();
		expect(asks).toBe(1);
		later(31_000);
		tab.visibilityState = "hidden";
		await comeBack();
		expect(asks).toBe(1);
		tab.visibilityState = "visible";
		stop();
		await comeBack();
		expect(asks).toBe(1);
	});
});

describe("signing out", () => {
	test("leaves nothing of the merc, and asks for the next one at once", async () => {
		mine.watchMyCosmetics()();
		await settle();
		expect(shown()?.owned).toEqual(["hat-one"]);
		mine.forgetMyCosmetics();
		expect(shown()).toBeNull();
		signedIn = TWO;
		mine.watchMyCosmetics()();
		await settle();
		expect(shown()).toEqual({ bars: 3, owned: ["hat-two"] });
	});

	test("drops a wallet that answers late", async () => {
		slow = true;
		mine.watchMyCosmetics()();
		mine.forgetMyCosmetics();
		signedIn = TWO;
		mine.watchMyCosmetics()();
		await settle();
		expect(waiting).toHaveLength(2);
		const [first, second] = waiting;
		second?.();
		await settle();
		first?.();
		await settle();
		expect(shown()).toEqual({ bars: 3, owned: ["hat-two"] });
	});

	test("keeps a buy that answers late off the next merc's wallet", async () => {
		mine.watchMyCosmetics()();
		await settle();
		slow = true;
		const buy = mine.buyItem("hat-late");
		await settle();
		slow = false;
		mine.forgetMyCosmetics();
		signedIn = TWO;
		mine.watchMyCosmetics()();
		await settle();
		waiting[0]?.();
		expect(await buy).toBe("bought");
		await settle();
		expect(shown()).toEqual({ bars: 3, owned: ["hat-two"] });
	});
});

describe("a wallet that did not open", () => {
	test("says that it loads on a Try again, and opens", async () => {
		up = false;
		mine.watchMyCosmetics()();
		await settle();
		expect(mine.myCosmetics().status).toBe("error");
		up = true;
		mine.reloadMyCosmetics();
		expect(mine.myCosmetics().status).toBe("loading");
		await settle();
		expect(shown()?.bars).toBe(10);
	});
});
