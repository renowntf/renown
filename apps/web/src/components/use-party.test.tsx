import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { toast } from "sonner";

import { askSiteTime } from "./site-clock";
import type * as UsePartyModule from "./use-party";

// What the page says after Join or Ask to join in the friends list. Example
// data only: the mercs and the party are made up.

const ME = "76561198000009001";
const FRIEND = "76561198000009002";

const realFetch = globalThis.fetch;
let hook: typeof UsePartyModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	hook = await import("./use-party");
});

afterAll(() => {
	globalThis.fetch = realFetch;
	// These answers are of a fixed day: back to the device's own time.
	askSiteTime()(new Date().toISOString());
});

/** The party hook of a signed-in merc, as a page has it. */
function partyHook(): UsePartyModule.PartyState {
	const seen: UsePartyModule.PartyState[] = [];
	function Probe() {
		seen.push(hook.useParty("example-user", true));
		return null;
	}
	renderToStaticMarkup(<Probe />);
	const [party] = seen;
	if (!party) {
		throw new Error("The hook did not run");
	}
	return party;
}

/** The API's answer: the reader's party with these mercs in it. */
function answerWith(...steamIds: string[]): void {
	const answer = () =>
		Promise.resolve(
			Response.json({
				generatedAt: "2026-12-08T08:00:00.000Z",
				invites: [],
				lobby: { generatedAt: "2026-12-08T08:00:00.000Z", playlists: [] },
				me: { cleared: [], displayName: "Example Merc 1", steamId: ME },
				open: true,
				party: {
					code: "ABCDEFGH",
					id: "example-party",
					members: steamIds.map((steamId) => ({
						displayName: `Example ${steamId}`,
						steamId,
					})),
					pending: [],
					selection: { entryIds: [], pick: "chosen" },
				},
				queue: null,
			})
		);
	globalThis.fetch = answer as unknown as typeof fetch;
}

function lastToast(): unknown {
	const last = toast.getHistory().at(-1);
	return last && "title" in last ? last.title : null;
}

describe("Joining a friend from the friends list", () => {
	test("says joined only when the friend is in the party that comes back", async () => {
		answerWith(FRIEND, ME);
		expect(await partyHook().joinFriend(FRIEND, "Example Gray")).toBe(true);
		expect(lastToast()).toBe("You joined Example Gray's party");
	});

	test("a press without an answer is given up on, and not sent again", async () => {
		const timeout = spyOn(AbortSignal, "timeout").mockImplementation(() =>
			AbortSignal.abort(new DOMException("Too long", "TimeoutError"))
		);
		const sent: string[] = [];
		globalThis.fetch = ((_url: URL, init: RequestInit) => {
			sent.push(init.method ?? "GET");
			return init.signal?.aborted
				? Promise.reject(init.signal.reason)
				: new Promise(() => undefined);
		}) as unknown as typeof fetch;
		try {
			expect(await partyHook().joinFriend(FRIEND, "Example Gray")).toBe(false);
			expect(await partyHook().joinByCode("ABCDEFGH")).toBe(
				"The party desk did not answer. Try again."
			);
		} finally {
			timeout.mockRestore();
		}
		expect(lastToast()).toBe("The party desk did not answer. Try again.");
		expect(sent).toEqual(["POST", "POST"]);
	});

	test("the party is asked for again only when a press may have worked", async () => {
		const { mayHaveWorked } = await import("./party-request");
		expect([0, 502, 503].map(mayHaveWorked)).toEqual([true, true, true]);
		expect([400, 403, 404, 409, 429].some(mayHaveWorked)).toBe(false);
	});

	test("says asked when the merc is still in their own party", async () => {
		answerWith(ME);
		expect(await partyHook().joinFriend(FRIEND, "Example Gray")).toBe(true);
		expect(lastToast()).toBe("Asked to join Example Gray's party");
	});
});
