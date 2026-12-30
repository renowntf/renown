import { beforeEach, describe, expect, test } from "bun:test";

import {
	EPHEMERAL,
	type Interaction,
	type InteractionResponse,
	ResponseType,
} from "./discord-api";
import {
	ada,
	autocomplete,
	command,
	embedsOf,
	type FakeState,
	fakeState,
	isRefusal,
	messageOf,
	runOn,
	SITE,
	STRANGER_DISCORD,
	textOf,
} from "./fakes";
import { NOT_FOUND } from "./player";
import { LINK_FIRST, UNAVAILABLE } from "./reply";

// /locker, /equip, /unequip and /equip's autocomplete against a fake linked
// account (Ada's Discord user is linked, the stranger's is not).

const SANTA = "smissmas-hat-santa-2026";
const UNREMARKABLE = "title-strange-unremarkable";
const SCARCELY = "title-strange-scarcely-lethal";
const MILDLY = "title-strange-mildly-menacing";

let state: FakeState;

beforeEach(() => {
	state = fakeState();
});

function run(interaction: Interaction): Promise<InteractionResponse> {
	return runOn(state, interaction);
}

function choicesOf(response: InteractionResponse) {
	if (response.type !== ResponseType.AutocompleteResult) {
		throw new Error(`Expected choices, got type ${response.type}`);
	}
	return response.data.choices;
}

describe("/locker", () => {
	test("what a merc wears, as a card with the worn hat's art, shown to the caller only", async () => {
		state.owned.set(ada.steamId, [SANTA, UNREMARKABLE]);
		state.equipped.set(ada.steamId, { hat: SANTA });
		const response = await run(command("locker", { player: ada.steamId }));
		const [embed] = embedsOf(response);
		expect(messageOf(response).flags).toBe(EPHEMERAL);
		expect(embed?.title).toBe("Example Ada: Locker");
		expect(embed?.url).toBe(`${SITE}/loadout`);
		expect(embed?.footer?.text).toBe("2 earned | Renown Locker");
		expect(embed?.thumbnail?.url).toStartWith(`${SITE}/`);
		expect(embed?.description).toBe("Wearing **Genuine Santa Hat 2026**");
		expect(embed?.image?.url).toStartWith(
			`${SITE}/discord/card?kind=locker&steam=${ada.steamId}&v=`
		);
		expect(embed?.fields).toBeUndefined();
	});

	test("the picture changes with /equip and /unequip, not five minutes later", async () => {
		state.owned.set(ada.steamId, [SANTA]);
		const picture = async () => {
			const [embed] = embedsOf(
				await run(command("locker", { player: ada.steamId }))
			);
			const v = new URL(embed?.image?.url ?? "").searchParams.get("v");
			return v?.split("-")[1];
		};
		const bare = await picture();
		await run(command("equip", { item: SANTA }));
		const dressed = await picture();
		await run(command("unequip", { slot: "hat" }));
		expect(bare).toBeString();
		expect(dressed).not.toBe(bare);
		expect(await picture()).toBe(bare);
	});

	test("a merc with nothing worn or earned", async () => {
		const text = textOf(await run(command("locker", { player: ada.steamId })));
		expect(text).toContain("Stock look: nothing equipped");
		expect(text).toContain("0 earned");
	});

	test("an unknown merc is not found", async () => {
		const response = await run(
			command("locker", { player: "76561198000009999" })
		);
		expect(isRefusal(response, NOT_FOUND)).toBe(true);
	});
});

describe("/equip and /unequip", () => {
	test("without a linked account both ask to link first and change nothing", async () => {
		const equip = await run(
			command("equip", { item: SANTA }, STRANGER_DISCORD)
		);
		const unequip = await run(
			command("unequip", { slot: "hat" }, STRANGER_DISCORD)
		);
		expect(isRefusal(equip, LINK_FIRST)).toBe(true);
		expect(isRefusal(unequip, LINK_FIRST)).toBe(true);
		expect(state.equipCalls).toEqual([]);
	});

	test("an owned item by id, by name or by part of its name, only to the caller", async () => {
		state.owned.set(ada.steamId, [SANTA]);
		for (const item of [SANTA, "Santa Hat 2026", "santa"]) {
			const response = await run(command("equip", { item }));
			expect(messageOf(response).flags).toBe(EPHEMERAL);
			expect(embedsOf(response)[0]?.description).toBe(
				"Now wearing **Genuine Santa Hat 2026** (Hat)."
			);
			// The Loadout's Hats shelf with the item picked (was /locker).
			expect(embedsOf(response)[0]?.url).toBe(
				`${SITE}/loadout?item=${encodeURIComponent(SANTA)}#hat`
			);
		}
		expect(state.equipped.get(ada.steamId)).toEqual({ hat: SANTA });
		expect(state.equipCalls).toHaveLength(3);
	});

	test("unknown, unwearable, not yet earned and unclear items are refused", async () => {
		state.owned.set(ada.steamId, [SCARCELY, MILDLY]);
		const cases: [string, string][] = [
			["nothing like this", "No item by that name in your Locker."],
			["model-mercenary", "Your Mercenary is not something you wear."],
			[SANTA, "Genuine Santa Hat 2026 is not in your Locker yet."],
			["ly", "Which one? Scarcely Lethal, Mildly Menacing"],
		];
		for (const [item, line] of cases) {
			expect(isRefusal(await run(command("equip", { item })), line)).toBe(true);
		}
		expect(state.equipCalls).toEqual([]);
	});

	test("the API's own refusal reaches the caller", async () => {
		// A free item is offered to the API, whose rules have the last word.
		const response = await run(
			command("equip", { item: "title-strange-strange" })
		);
		expect(isRefusal(response, "Not in your backpack")).toBe(true);
	});

	test("/unequip empties a slot; an unknown slot is refused", async () => {
		state.owned.set(ada.steamId, [SANTA]);
		state.equipped.set(ada.steamId, { hat: SANTA });
		const response = await run(command("unequip", { slot: "hat" }));
		expect(messageOf(response).flags).toBe(EPHEMERAL);
		expect(embedsOf(response)[0]?.description).toBe("Hat is empty now.");
		expect(embedsOf(response)[0]?.url).toBe(`${SITE}/loadout#hat`);
		expect(state.equipped.get(ada.steamId)).toEqual({});
		expect(
			isRefusal(
				await run(command("unequip", { slot: "shoes" })),
				"No such slot."
			)
		).toBe(true);
	});

	test("a failing read answers 'try again'", async () => {
		state.down = true;
		expect(
			isRefusal(await run(command("equip", { item: SANTA })), UNAVAILABLE)
		).toBe(true);
	});
});

describe("/bars", () => {
	test("the caller's own Australium bars, to them only, linked to the store", async () => {
		state.bars.set(ada.steamId, 12);
		const response = await run(command("bars"));
		const [embed] = embedsOf(response);
		expect(messageOf(response).flags).toBe(EPHEMERAL);
		expect(embed?.title).toBe("Your Australium bars");
		expect(embed?.description).toBe(
			"**12 Australium bars** to spend in the Mann Co. Store."
		);
		expect(embed?.url).toBe(`${SITE}/mann-co`);
		expect(textOf(response)).not.toMatch(/metal|refined|reclaimed|scrap/i);
	});

	test("one bar, and none yet", async () => {
		state.bars.set(ada.steamId, 1);
		expect(embedsOf(await run(command("bars")))[0]?.description).toBe(
			"**1 Australium bar** to spend in the Mann Co. Store."
		);
		state.bars.set(ada.steamId, 0);
		expect(embedsOf(await run(command("bars")))[0]?.description).toBe(
			"**0 Australium bars** yet. Waves, missions and contracts earn them."
		);
	});

	test("without a linked account it asks to link first", async () => {
		state.bars.set(ada.steamId, 12);
		const response = await run(command("bars", {}, STRANGER_DISCORD));
		expect(isRefusal(response, LINK_FIRST)).toBe(true);
		expect(textOf(response)).not.toContain("12");
	});

	test("a failing read answers 'try again'", async () => {
		state.down = true;
		expect(isRefusal(await run(command("bars")), UNAVAILABLE)).toBe(true);
	});
});

describe("/equip autocomplete", () => {
	test("the caller's own wearable items that hold the words typed", async () => {
		state.owned.set(ada.steamId, [SANTA, UNREMARKABLE, "model-mercenary"]);
		expect(choicesOf(await run(autocomplete("equip", "item", "")))).toEqual([
			{ name: "Genuine Santa Hat 2026", value: SANTA },
			{ name: "Unremarkable", value: UNREMARKABLE },
		]);
		expect(choicesOf(await run(autocomplete("equip", "item", "SAN")))).toEqual([
			{ name: "Genuine Santa Hat 2026", value: SANTA },
		]);
	});

	test("no choices without a link, for another option or another command", async () => {
		state.owned.set(ada.steamId, [SANTA]);
		for (const interaction of [
			autocomplete("equip", "item", "", STRANGER_DISCORD),
			autocomplete("equip", "slot", ""),
			autocomplete("locker", "item", ""),
		]) {
			expect(choicesOf(await run(interaction))).toEqual([]);
		}
	});
});
