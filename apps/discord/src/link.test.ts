import { beforeEach, describe, expect, test } from "bun:test";

import {
	ComponentType,
	type Interaction,
	type InteractionResponse,
	LINK_BUTTON,
} from "./discord-api";
import {
	ADA_DISCORD,
	command,
	type FakeState,
	fakeState,
	isRefusal,
	messageOf,
	runOn,
	SITE,
	STRANGER_DISCORD,
	textOf,
} from "./fakes";
import {
	ALREADY_LINKED,
	NO_CALLER,
	NOT_LINKED,
	UNLINKED,
} from "./link-handlers";
import { NOT_LINKED_SELF } from "./player";
import { UNAVAILABLE } from "./reply";

// /link and /unlink on fake data. The code itself (signature, single use,
// expiry) and the confirm route are tested on the server side
// (apps/server/src/discord/*.test.ts).

let state: FakeState;

beforeEach(() => {
	state = fakeState();
});

function run(interaction: Interaction): Promise<InteractionResponse> {
	return runOn(state, interaction);
}

/** A command as Discord posts it in a DM: the caller is `user`, not `member`. */
function dm(name: string, userId: string): Interaction {
	const {
		member: _member,
		guild_id: _guild,
		...rest
	} = command(name, {}, userId);
	return { ...rest, user: { global_name: "Example Stranger", id: userId } };
}

describe("/link", () => {
	test("gives only the caller a one-time page on the site, never a SteamID to type", async () => {
		const response = await run(command("link", {}, STRANGER_DISCORD));
		const message = messageOf(response);
		expect(message.flags).toBe(64);
		expect(message.allowed_mentions).toEqual({ parse: [] });
		expect(state.linkStarts).toEqual([
			{ id: STRANGER_DISCORD, name: "example" },
		]);
		const button = message.components?.[0]?.components[0];
		expect(message.components?.[0]?.type).toBe(ComponentType.ActionRow);
		expect(button?.type).toBe(ComponentType.Button);
		expect(button?.style).toBe(LINK_BUTTON);
		expect(button?.url).toBe(`${SITE}/account/discord#example-code-1`);
		const text = textOf(response);
		expect(text).toContain("signed in to Renown with Steam");
		// The end time shows once, as Discord's own relative time.
		expect(text).toMatch(/ends <t:\d+:R>\./);
		expect(text).not.toContain(" min)");
		expect(text).toContain("Only you should open it");
		// No link is made by the command itself: only the site's page makes one.
		expect(state.links.has(STRANGER_DISCORD)).toBe(false);
	});

	test("in a DM the caller is the user, named by their display name", async () => {
		await run(dm("link", STRANGER_DISCORD));
		expect(state.linkStarts).toEqual([
			{ id: STRANGER_DISCORD, name: "Example Stranger" },
		]);
	});

	test("an option posted with the command cannot pick the Steam account", async () => {
		await run(
			command("link", { steamid: "76561198000007002" }, STRANGER_DISCORD)
		);
		expect(state.linkStarts).toEqual([
			{ id: STRANGER_DISCORD, name: "example" },
		]);
		expect(state.links.has(STRANGER_DISCORD)).toBe(false);
	});

	test("an already linked caller is told to unlink first, and nothing starts", async () => {
		expect(isRefusal(await run(command("link")), ALREADY_LINKED)).toBe(true);
		expect(state.linkStarts).toEqual([]);
	});

	test("no caller, no link", async () => {
		const { member: _member, ...anonymous } = command("link");
		expect(isRefusal(await run(anonymous), NO_CALLER)).toBe(true);
		expect(state.linkStarts).toEqual([]);
	});

	test("a failing start answers 'try again'", async () => {
		state.down = true;
		expect(
			isRefusal(await run(command("link", {}, STRANGER_DISCORD)), UNAVAILABLE)
		).toBe(true);
	});
});

describe("/unlink", () => {
	test("removes the caller's own link, then their merc is no longer theirs", async () => {
		const response = await run(command("unlink"));
		expect(isRefusal(response)).toBe(true);
		expect(messageOf(response).embeds?.[0]?.description).toBe(UNLINKED);
		expect(state.links.has(ADA_DISCORD)).toBe(false);
		expect(isRefusal(await run(command("rank")), NOT_LINKED_SELF)).toBe(true);
	});

	test("a caller with no link is told so", async () => {
		expect(
			isRefusal(await run(command("unlink", {}, STRANGER_DISCORD)), NOT_LINKED)
		).toBe(true);
	});

	test("only ever the caller's own link", async () => {
		await run(
			command("unlink", { player: `<@${ADA_DISCORD}>` }, STRANGER_DISCORD)
		);
		expect(state.links.has(ADA_DISCORD)).toBe(true);
	});
});
