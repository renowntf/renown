import { beforeEach, describe, expect, test } from "bun:test";

import { COMMAND_VISIBILITY, COMMANDS, isPublicCommand } from "./commands";
import {
	EPHEMERAL,
	type InteractionResponse,
	ResponseType,
} from "./discord-api";
import {
	ADA_DISCORD,
	ada,
	command,
	type FakeState,
	fakeState,
	messageOf,
	press,
	runOn,
	STRANGER_DISCORD,
} from "./fakes";
import { HANDLERS } from "./handlers";
import { LINK_CHECK, LINK_NO, LINK_YES } from "./link-handlers";
import { privately, reply } from "./reply";

// Who sees each answer. Anything about the caller's own account goes to the
// caller only (Discord's ephemeral flag, 64); only the commands listed as
// public may post in a channel. Example data only.

const SANTA = "smissmas-hat-santa-2026";
const PRIVATE = [
	"bars",
	"equip",
	"link",
	"locker",
	"report",
	"unequip",
	"unlink",
] as const;
const PUBLIC = [
	"leaderboard",
	"live",
	"playlist",
	"profile",
	"rank",
	"stats",
] as const;

/** Options that make each private command answer with its real card. */
const OPTIONS: Record<string, Record<string, string>> = {
	equip: { item: "Santa Hat 2026" },
	locker: { player: ada.steamId },
	unequip: { slot: "hat" },
};

let state: FakeState;

beforeEach(() => {
	state = fakeState();
	state.owned.set(ada.steamId, [SANTA]);
	state.equipped.set(ada.steamId, { hat: SANTA });
	state.bars.set(ada.steamId, 12);
});

/** True when Discord shows the answer to the caller only. */
function isPrivate(response: InteractionResponse): boolean {
	if (
		response.type === ResponseType.UpdateMessage ||
		response.type === ResponseType.Modal
	) {
		// A change to the /link message, which was sent to the caller only,
		// or /report's form, which only the caller ever sees.
		return true;
	}
	return messageOf(response).flags === EPHEMERAL;
}

describe("the visibility table", () => {
	test("every command is listed once as private or public, and has a handler", () => {
		const names: string[] = COMMANDS.map((entry) => entry.name).sort();
		expect(Object.keys(COMMAND_VISIBILITY).sort()).toEqual(names);
		expect(Object.keys(HANDLERS).sort()).toEqual(names);
		const listed: string[] = [...PRIVATE, ...PUBLIC].sort();
		expect(listed).toEqual(names);
		for (const name of PRIVATE) {
			expect(COMMAND_VISIBILITY[name]).toBe("private");
		}
		for (const name of PUBLIC) {
			expect(COMMAND_VISIBILITY[name]).toBe("public");
		}
	});

	test("a name that is not in the table is never public", () => {
		for (const name of ["", "nope", "constructor", "__proto__", "toString"]) {
			expect(isPublicCommand(name)).toBe(false);
		}
	});
});

describe("private commands", () => {
	test("every answer goes to the caller only: linked, not linked, and during an outage", async () => {
		for (const name of PRIVATE) {
			const options = OPTIONS[name] ?? {};
			const linked = await runOn(state, command(name, options, ADA_DISCORD));
			expect(`${name}: ${isPrivate(linked)}`).toBe(`${name}: true`);
			const stranger = await runOn(
				state,
				command(name, options, STRANGER_DISCORD)
			);
			expect(`${name}: ${isPrivate(stranger)}`).toBe(`${name}: true`);
			state.down = true;
			const down = await runOn(state, command(name, options, ADA_DISCORD));
			expect(`${name}: ${isPrivate(down)}`).toBe(`${name}: true`);
			state = fakeState();
		}
	});

	test("the dispatcher makes a private command's answer private even when its handler forgets", () => {
		const forgot = reply([{ description: "Example balance" }]);
		expect(messageOf(forgot).flags).toBeUndefined();
		expect(messageOf(privately(forgot)).flags).toBe(EPHEMERAL);
		// Nothing else about the answer changes.
		expect(messageOf(privately(forgot)).embeds).toEqual(
			messageOf(forgot).embeds
		);
	});

	test("every button answer goes to the presser only", async () => {
		await runOn(state, command("link", {}, STRANGER_DISCORD));
		const asked = { name: "Example Own", steamId: "76561198000007003" };
		for (const id of [
			LINK_CHECK,
			`${LINK_YES}${asked.steamId}`,
			LINK_NO,
			"link:other",
		]) {
			// Before the page was used, after someone asked, and by someone else.
			expect(isPrivate(await runOn(state, press(id, STRANGER_DISCORD)))).toBe(
				true
			);
			await runOn(state, command("link", {}, STRANGER_DISCORD));
			const pending = state.pending.get(STRANGER_DISCORD);
			if (pending) {
				pending.asked = asked;
			}
			expect(
				isPrivate(await runOn(state, press(id, ADA_DISCORD, STRANGER_DISCORD)))
			).toBe(true);
			expect(isPrivate(await runOn(state, press(id, STRANGER_DISCORD)))).toBe(
				true
			);
			state.links.delete(STRANGER_DISCORD);
			await runOn(state, command("link", {}, STRANGER_DISCORD));
		}
	});
});

describe("public commands", () => {
	test("a card posts in the channel; a refusal or an outage goes to the caller only", async () => {
		state.boards.set("season", [
			{ displayName: "Example 1", place: 1, unit: "level", value: 9 },
		]);
		state.live = [];
		state.playlists = [];
		for (const name of PUBLIC) {
			const options: Record<string, string> =
				name === "profile" || name === "rank" || name === "stats"
					? { player: ada.steamId }
					: {};
			const shown = await runOn(state, command(name, options));
			expect(`${name}: ${messageOf(shown).flags}`).toBe(`${name}: undefined`);
		}
		state.down = true;
		for (const name of PUBLIC) {
			const refused = await runOn(
				state,
				command(name, { player: ada.steamId })
			);
			expect(`${name}: ${isPrivate(refused)}`).toBe(`${name}: true`);
		}
	});

	test("an unknown command answers the caller only", async () => {
		expect(isPrivate(await runOn(state, command("nope")))).toBe(true);
	});
});
