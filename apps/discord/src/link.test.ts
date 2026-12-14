import { beforeEach, describe, expect, test } from "bun:test";

import {
	ComponentType,
	type Interaction,
	type InteractionResponse,
	LINK_BUTTON,
	ResponseType,
} from "./discord-api";
import {
	ADA_DISCORD,
	command,
	type FakeState,
	fakeState,
	isRefusal,
	messageOf,
	press,
	runOn,
	SITE,
	STRANGER_DISCORD,
	textOf,
} from "./fakes";
import {
	ALREADY_LINKED,
	DECLINED,
	LINK_CHECK,
	LINK_NO,
	LINK_YES,
	NO_CALLER,
	NO_PAGE,
	NOT_ASKED,
	NOT_LINKED,
	NOT_YOURS,
	UNKNOWN_BUTTON,
	UNLINKED,
} from "./link-handlers";
import { NOT_LINKED_SELF } from "./player";
import { UNAVAILABLE } from "./reply";

// /link, its buttons and /unlink on fake data. The code itself (signature,
// single use, expiry) and the site's route are tested on the server side
// (apps/server/src/discord-link-routes.test.ts).
// Example data only: the Discord users, Steam accounts and names are made up.

/** A Steam account that pressed Link on the stranger's page: theirs, or not. */
const OWN = { name: "Example *Own* <@1>", steamId: "76561198000007003" };
const OTHER = { name: "Example Other", steamId: "76561198000007004" };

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
			{ handle: "example", id: STRANGER_DISCORD, name: "example" },
		]);
		expect(message.components).toHaveLength(1);
		expect(message.components?.[0]?.type).toBe(ComponentType.ActionRow);
		expect(message.components?.[0]?.components).toEqual([
			{
				label: "Open the link page",
				style: LINK_BUTTON,
				type: ComponentType.Button,
				url: `${SITE}/account/discord#example-code-1`,
			},
			{
				custom_id: LINK_CHECK,
				label: "Finish linking",
				style: 1,
				type: ComponentType.Button,
			},
		]);
		const text = textOf(response);
		expect(text).toContain("signed in to Renown with Steam");
		// The end time shows once, as Discord's own relative time.
		expect(text).toMatch(/ends <t:\d+:R>\./);
		expect(text).not.toContain(" min)");
		expect(text).toContain("The page alone links nothing");
		// No link is made by the command itself.
		expect(state.links.has(STRANGER_DISCORD)).toBe(false);
	});

	test("in a DM the caller is the user, named by their display name", async () => {
		await run(dm("link", STRANGER_DISCORD));
		expect(state.linkStarts).toEqual([
			{ handle: null, id: STRANGER_DISCORD, name: "Example Stranger" },
		]);
	});

	test("an option posted with the command cannot pick the Steam account", async () => {
		await run(
			command("link", { steamid: "76561198000007002" }, STRANGER_DISCORD)
		);
		expect(state.linkStarts).toEqual([
			{ handle: "example", id: STRANGER_DISCORD, name: "example" },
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

describe("the buttons under /link", () => {
	/** The stranger runs /link, then `asked` presses Link on the page. */
	async function pageAskedBy(asked: typeof OWN | null): Promise<void> {
		await run(command("link", {}, STRANGER_DISCORD));
		const pending = state.pending.get(STRANGER_DISCORD);
		if (pending && asked) {
			pending.asked = asked;
		}
	}

	test("Finish linking before anyone pressed Link on the page: told so, nothing changes", async () => {
		await pageAskedBy(null);
		const response = await run(press(LINK_CHECK, STRANGER_DISCORD));
		expect(isRefusal(response, NOT_ASKED)).toBe(true);
		expect(state.pending.has(STRANGER_DISCORD)).toBe(true);
		expect(state.links.has(STRANGER_DISCORD)).toBe(false);
	});

	test("Finish linking shows the Steam account that asked, and links nothing yet", async () => {
		await pageAskedBy(OWN);
		const response = await run(press(LINK_CHECK, STRANGER_DISCORD));
		// The /link message itself changes: no new message, so it stays private.
		expect(response.type).toBe(ResponseType.UpdateMessage);
		const message = messageOf(response);
		expect(message.allowed_mentions).toEqual({ parse: [] });
		const text = textOf(response);
		expect(text).toContain(OWN.steamId);
		expect(text).toContain(
			`https://steamcommunity.com/profiles/${OWN.steamId}`
		);
		// The Steam name can neither format the answer nor mention anyone.
		expect(text).toContain("Example \\\\*Own\\\\* \\\\<\\\\@1\\\\>");
		expect(message.components?.[0]?.components).toEqual([
			{
				custom_id: `${LINK_YES}${OWN.steamId}`,
				label: "Yes, link it",
				style: 3,
				type: ComponentType.Button,
			},
			{
				custom_id: LINK_NO,
				label: "No, not mine",
				style: 4,
				type: ComponentType.Button,
			},
		]);
		expect(state.links.has(STRANGER_DISCORD)).toBe(false);
	});

	test("Yes links the caller to the account they were shown, once", async () => {
		await pageAskedBy(OWN);
		const yes = press(`${LINK_YES}${OWN.steamId}`, STRANGER_DISCORD);
		const response = await run(yes);
		expect(response.type).toBe(ResponseType.UpdateMessage);
		expect(messageOf(response).components).toEqual([]);
		expect(textOf(response)).toContain("Steam account linked");
		expect(state.links.get(STRANGER_DISCORD)).toBe(OWN.steamId);
		expect(state.pending.has(STRANGER_DISCORD)).toBe(false);
		// The page is used up: a second press links nothing more.
		state.links.delete(STRANGER_DISCORD);
		expect(isRefusal(await run(yes), NO_PAGE)).toBe(true);
		expect(state.links.has(STRANGER_DISCORD)).toBe(false);
	});

	test("Yes for an account other than the one that asked links nothing", async () => {
		await pageAskedBy(OTHER);
		const response = await run(
			press(`${LINK_YES}${OWN.steamId}`, STRANGER_DISCORD)
		);
		expect(isRefusal(response, NO_PAGE)).toBe(true);
		expect(state.links.has(STRANGER_DISCORD)).toBe(false);
		// Nor does a yes with no page at all, or one that names no Steam account.
		state.pending.clear();
		for (const id of [
			`${LINK_YES}${OWN.steamId}`,
			`${LINK_YES}`,
			`${LINK_YES}${OWN.steamId}0`,
			"link:other",
			"",
		]) {
			expect(isRefusal(await run(press(id, STRANGER_DISCORD)))).toBe(true);
		}
		expect(
			isRefusal(
				await run(press("link:other", STRANGER_DISCORD)),
				UNKNOWN_BUTTON
			)
		).toBe(true);
		expect(state.links.has(STRANGER_DISCORD)).toBe(false);
	});

	test("No ends the page: the account that asked can no longer be linked", async () => {
		await pageAskedBy(OTHER);
		const response = await run(press(LINK_NO, STRANGER_DISCORD));
		expect(response.type).toBe(ResponseType.UpdateMessage);
		expect(messageOf(response).components).toEqual([]);
		expect(messageOf(response).embeds?.[0]?.description).toBe(DECLINED);
		expect(state.pending.has(STRANGER_DISCORD)).toBe(false);
		expect(
			isRefusal(
				await run(press(`${LINK_YES}${OTHER.steamId}`, STRANGER_DISCORD)),
				NO_PAGE
			)
		).toBe(true);
		expect(state.links.has(STRANGER_DISCORD)).toBe(false);
	});

	test("someone else pressing the caller's buttons is refused and changes nothing", async () => {
		await pageAskedBy(OTHER);
		for (const id of [LINK_CHECK, `${LINK_YES}${OTHER.steamId}`, LINK_NO]) {
			const response = await run(press(id, ADA_DISCORD, STRANGER_DISCORD));
			expect(isRefusal(response, NOT_YOURS)).toBe(true);
		}
		expect(state.pending.get(STRANGER_DISCORD)?.asked).toEqual(OTHER);
		expect(state.links.has(STRANGER_DISCORD)).toBe(false);
		expect(state.links.get(ADA_DISCORD)).not.toBe(OTHER.steamId);
	});

	test("a press Discord did not tie to a message still acts only for the presser", async () => {
		await pageAskedBy(OTHER);
		const { message: _message, ...bare } = press(
			`${LINK_YES}${OTHER.steamId}`,
			ADA_DISCORD
		);
		// Ada has no open page of her own: the stranger's page is not hers to use.
		expect(isRefusal(await run(bare), NO_PAGE)).toBe(true);
		expect(state.links.has(STRANGER_DISCORD)).toBe(false);
		expect(state.links.get(ADA_DISCORD)).not.toBe(OTHER.steamId);
	});

	test("a button with no caller, or while Renown cannot answer, changes nothing", async () => {
		await pageAskedBy(OWN);
		const { member: _member, ...anonymous } = press(
			`${LINK_YES}${OWN.steamId}`,
			STRANGER_DISCORD
		);
		expect(isRefusal(await run(anonymous), NO_CALLER)).toBe(true);
		state.down = true;
		expect(
			isRefusal(
				await run(press(`${LINK_YES}${OWN.steamId}`, STRANGER_DISCORD)),
				UNAVAILABLE
			)
		).toBe(true);
		expect(state.links.has(STRANGER_DISCORD)).toBe(false);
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
