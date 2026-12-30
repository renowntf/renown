import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";
import { CUSTOM_TITLE_ID } from "@renown/game-data";

import type * as MyCosmetics from "./my-cosmetics";

// Several picks on their way at once. The screen must end with what the API
// keeps, in whatever order it answers. A made-up wallet and item ids only.

let mine: typeof MyCosmetics;
const realFetch = globalThis.fetch;

/** What the API keeps: each pick is taken the moment it arrives. */
let kept: Record<string, string> = {};
const owned = [
	"hat-a",
	"hat-b",
	"hat-c",
	"lobby-b",
	"loading-b",
	"title-b",
	"gun",
];
let weaponsOff: string[] = [];
let bars = 0;
/** While true, the wallet's own answers wait as "me". */
let slowWallet = false;
/** Ids whose answer gets lost on the way back. */
let loses: string[] = [];
/** Ids the API refuses. */
let refuses: string[] = [];
/** The answers that wait, by item. */
const waiting = new Map<string, () => void>();

function api(input: URL, init?: RequestInit): Promise<Response> {
	const wallet = () => ({ bars, equipped: kept, owned, weaponsOff });
	const wait = (name: string, said: Response) =>
		new Promise<Response>((resolve, reject) => {
			waiting.set(name, () =>
				loses.includes(name) ? reject(new TypeError("offline")) : resolve(said)
			);
		});
	if (input.pathname.endsWith("/cosmetics/weapon")) {
		const { itemId, worn: on } = JSON.parse(String(init?.body)) as {
			itemId: string;
			worn: boolean;
		};
		const nth = `${itemId} ${on ? "on" : "off"}`;
		if (!refuses.includes(nth)) {
			weaponsOff = on ? [] : [itemId];
		}
		const said = refuses.includes(nth)
			? Response.json({ error: "Example" }, { status: 503 })
			: Response.json(wallet());
		return wait(nth, said);
	}
	if (input.pathname.endsWith("/cosmetics/buy")) {
		return wait("buy", Response.json(wallet()));
	}
	if (input.pathname.endsWith("/cosmetics/title-text")) {
		kept = { ...kept, title: CUSTOM_TITLE_ID, titleText: "Example" };
		return wait("words", Response.json(wallet()));
	}
	if (!input.pathname.endsWith("/cosmetics/equip")) {
		const said = Response.json(wallet());
		return slowWallet ? wait("me", said) : Promise.resolve(said);
	}
	const { itemId, kind } = JSON.parse(String(init?.body)) as {
		itemId: string;
		kind: string;
	};
	const refused = refuses.includes(itemId);
	if (!refused) {
		kept = { ...kept, [kind]: itemId };
	}
	const answer = refused
		? Response.json({ error: "Example" }, { status: 503 })
		: Response.json(wallet());
	return wait(itemId, answer);
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

async function answerInOrder(...ids: string[]): Promise<void> {
	for (const id of ids) {
		waiting.get(id)?.();
		await settle();
	}
}

function worn() {
	const me = mine.myCosmetics();
	return me.status === "ready" ? me.data.equipped : null;
}

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	globalThis.fetch = api as unknown as typeof fetch;
	mine = await import("./my-cosmetics");
});

beforeEach(async () => {
	kept = { hat: "hat-a" };
	weaponsOff = [];
	bars = 0;
	slowWallet = false;
	loses = [];
	mine.forgetMyCosmetics();
	refuses = [];
	waiting.clear();
	mine.reloadMyCosmetics();
	await settle();
	expect(worn()).toEqual({ hat: "hat-a" });
});

afterAll(() => {
	globalThis.fetch = realFetch;
});

describe("two picks for one slot", () => {
	for (const order of [
		["hat-b", "hat-c"],
		["hat-c", "hat-b"],
	]) {
		const first = `the answer for ${order[0]} first`;

		test(`both refused, ${first}: the hat from before both`, async () => {
			refuses = ["hat-b", "hat-c"];
			const picks = [
				mine.equipItem("hat", "hat-b"),
				mine.equipItem("hat", "hat-c"),
			];
			expect(worn()?.hat).toBe("hat-c");
			await answerInOrder(...order);
			expect(await Promise.all(picks)).toEqual([false, false]);
			expect(worn()?.hat).toBe("hat-a");
		});

		test(`only the second refused, ${first}: the hat the API kept`, async () => {
			refuses = ["hat-c"];
			const picks = [
				mine.equipItem("hat", "hat-b"),
				mine.equipItem("hat", "hat-c"),
			];
			await answerInOrder(...order);
			expect(await Promise.all(picks)).toEqual([true, false]);
			expect(worn()?.hat).toBe("hat-b");
		});

		test(`both taken, ${first}: the last one picked`, async () => {
			const picks = [
				mine.equipItem("hat", "hat-b"),
				mine.equipItem("hat", "hat-c"),
			];
			await answerInOrder(...order);
			expect(await Promise.all(picks)).toEqual([true, true]);
			expect(worn()?.hat).toBe("hat-c");
		});
	}
});

test("an answer for one slot leaves a newer pick in another slot alone", async () => {
	const lobby = mine.equipItem("lobby", "lobby-b");
	const loading = mine.equipItem("loading", "loading-b");
	await answerInOrder("lobby-b");
	expect(await lobby).toBe(true);
	expect(worn()).toEqual({
		hat: "hat-a",
		loading: "loading-b",
		lobby: "lobby-b",
	});
	await answerInOrder("loading-b");
	expect(await loading).toBe(true);
	expect(worn()?.loading).toBe("loading-b");
});

function weaponIsOn() {
	const me = mine.myCosmetics();
	return me.status === "ready" && !me.data.weaponsOff.includes("gun");
}

test("a gold weapon taken off and put on again, both refused: as the API has it", async () => {
	refuses = ["gun off", "gun on"];
	const presses = [mine.wearWeapon("gun", false), mine.wearWeapon("gun", true)];
	await answerInOrder("gun off", "gun on");
	expect(await Promise.all(presses)).toEqual([false, false]);
	expect(weaponIsOn()).toBe(true);
});

test("the answer for a weapon leaves a newer pick in a slot alone", async () => {
	const press = mine.wearWeapon("gun", false);
	const hat = mine.equipItem("hat", "hat-b");
	await answerInOrder("gun off");
	expect(await press).toBe(true);
	expect(weaponIsOn()).toBe(false);
	expect(worn()?.hat).toBe("hat-b");
	await answerInOrder("hat-b");
	expect(await hat).toBe(true);
});

test("a pick answered after a sign-out is not worn by the next merc", async () => {
	refuses = ["hat-c"];
	const picks = [
		mine.equipItem("hat", "hat-b"),
		mine.equipItem("hat", "hat-c"),
	];
	mine.forgetMyCosmetics();
	kept = { hat: "hat-next" };
	mine.reloadMyCosmetics();
	await settle();
	await answerInOrder("hat-b", "hat-c");
	expect(await Promise.all(picks)).toEqual([true, false]);
	expect(worn()).toEqual({ hat: "hat-next" });
});

describe("the screen ends with what the API keeps", () => {
	test("bars paid out while a hat was picked still show", async () => {
		bars = 5;
		slowWallet = true;
		mine.reloadMyCosmetics();
		const pick = mine.equipItem("hat", "hat-b");
		slowWallet = false;
		await answerInOrder("me", "hat-b");
		expect(await pick).toBe(true);
		await settle();
		const me = mine.myCosmetics();
		expect(me.status === "ready" && me.data.bars).toBe(5);
		expect(worn()?.hat).toBe("hat-b");
	});

	test("a buy that answers late leaves a newer hat on", async () => {
		slowWallet = true;
		const buy = mine.buyItem("crate-a");
		const pick = mine.equipItem("hat", "hat-b");
		await answerInOrder("hat-b", "buy");
		expect(await pick).toBe(true);
		expect(await buy).toBe("bought");
		expect(worn()?.hat).toBe("hat-b");
		slowWallet = false;
		await answerInOrder("me");
	});

	test("a hat it took with the answer lost shows", async () => {
		loses = ["hat-b"];
		const pick = mine.equipItem("hat", "hat-b");
		await answerInOrder("hat-b");
		expect(await pick).toBe(false);
		await settle();
		expect(worn()?.hat).toBe("hat-b");
	});

	test("two picks it took the other way round: the one it kept", async () => {
		const picks = [
			mine.equipItem("hat", "hat-b"),
			mine.equipItem("hat", "hat-c"),
		];
		kept = { hat: "hat-b" };
		await answerInOrder("hat-b", "hat-c");
		await Promise.all(picks);
		await settle();
		expect(worn()?.hat).toBe("hat-b");
	});

	test("own words saved while another title is refused: the words", async () => {
		refuses = ["title-b"];
		const pick = mine.equipItem("title", "title-b");
		const words = mine.setTitleText("Example");
		await answerInOrder("words", "title-b");
		expect(await pick).toBe(false);
		expect(await words).toBeNull();
		await settle();
		expect(worn()?.title).toBe(CUSTOM_TITLE_ID);
	});
});
