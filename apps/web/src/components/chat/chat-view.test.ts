import { describe, expect, test } from "bun:test";
import {
	CHAT_REMOVED_QUOTE,
	type ChatLine,
	type ChatMe,
	type LiveCounts,
} from "@renown/game-data";

import {
	asksForChat,
	CHAT_LINES_KEPT,
	chatLineParts,
	composerState,
	continuesRun,
	leftAfterSend,
	liveCountChips,
	mergeChatLines,
	missedChatLines,
	nameInitial,
	namesMerc,
	newestChatLines,
	pickerGroups,
	safeAvatar,
	secondsLeft,
	siteLink,
	withoutChatAsk,
	withoutChatLine,
} from "./chat-view";

// Example data only: the mercs and lines below are made up.

const START = Date.parse("2026-12-01T12:00:00.000Z");

function line(index: number, overrides: Partial<ChatLine> = {}): ChatLine {
	return {
		at: new Date(START + index * 1000).toISOString(),
		author: {
			avatar: null,
			name: "Example Gray",
			steamId: "76561198000009002",
		},
		badges: null,
		id: `${String(START + index * 1000).padStart(13, "0")}0000`,
		kind: "player",
		mentions: [],
		replyTo: null,
		source: { kind: "web" },
		system: null,
		text: `line ${index}`,
		...overrides,
	};
}

const me: ChatMe = {
	canPost: true,
	handle: "ExampleSaxton",
	moderator: false,
	mute: null,
	passEmotes: [],
	steamId: "76561198000009001",
};

describe("The emote picker", () => {
	test("lists the season pass emotes the merc claimed, and no others", () => {
		const labels = pickerGroups([]).map((group) => group.label);
		expect(labels).toEqual(["Classes", "Robots", "Bosses", "Items"]);
		const pass = pickerGroups(["ho_ho_ho", "not_an_emote"]).at(-1);
		expect(pass?.label).toBe("Season pass");
		expect(pass?.emotes.map((emote) => emote.label)).toEqual(["Ho Ho Ho"]);
	});
});

describe("Lines missed while the stream was gone", () => {
	const own = {
		avatar: null,
		name: "Example Saxton",
		steamId: "76561198000009001",
	};

	test("counts what others wrote after the last line, each once", () => {
		const before = [line(1), line(2)];
		const missed = missedChatLines({
			before,
			// Line 3 came by the stream meanwhile, and was counted then.
			current: [...before, line(3)],
			lines: [
				line(0),
				...before,
				line(3),
				line(4),
				line(5, { author: own }),
				line(6),
			],
			steamId: me.steamId,
		});
		expect(missed).toBe(2);
	});

	test("a chat with no line yet counts all of them", () => {
		expect(
			missedChatLines({
				before: [],
				current: [],
				lines: [line(1), line(2)],
				steamId: null,
			})
		).toBe(2);
	});
});

describe("The newest page read again", () => {
	const words = (lines: readonly ChatLine[]) => lines.map((l) => l.text);

	test("a line removed while the reader was away goes, older lines stay", () => {
		const before = [line(1), line(2), line(5), line(6), line(7)];
		const read = newestChatLines({
			before,
			current: before,
			hadOlder: false,
			page: [line(5), line(7), line(8)],
			pageHasOlder: true,
		});
		expect(words(read.lines)).toEqual([
			"line 1",
			"line 2",
			"line 5",
			"line 7",
			"line 8",
		]);
		expect(read.hasOlder).toBe(false);
	});

	test("with a gap before the page the older lines go and can be loaded", () => {
		const before = [line(1), line(2)];
		const read = newestChatLines({
			before,
			current: before,
			hadOlder: false,
			page: [line(50), line(51)],
			pageHasOlder: true,
		});
		expect(words(read.lines)).toEqual(["line 50", "line 51"]);
		expect(read.hasOlder).toBe(true);
	});

	test("what changed while the read was on its way still counts", () => {
		const read = newestChatLines({
			before: [line(5), line(6)],
			// Line 6 was removed and line 8 was pushed.
			current: [line(5), line(8)],
			hadOlder: true,
			page: [line(5), line(6), line(7)],
			pageHasOlder: true,
		});
		expect(words(read.lines)).toEqual(["line 5", "line 7", "line 8"]);
	});

	test("the first read keeps a line pushed before it, and an empty page clears the rest", () => {
		const first = newestChatLines({
			before: [],
			current: [line(3)],
			hadOlder: false,
			page: [line(1), line(2)],
			pageHasOlder: true,
		});
		expect(words(first.lines)).toEqual(["line 1", "line 2", "line 3"]);
		expect(first.hasOlder).toBe(true);
		const emptied = newestChatLines({
			before: [line(1), line(2)],
			current: [line(1), line(2)],
			hadOlder: true,
			page: [],
			pageHasOlder: false,
		});
		expect(emptied).toEqual({ hasOlder: false, lines: [] });
	});
});

describe("The field after a line was sent", () => {
	test("is empty, or keeps the words typed while it was on its way", () => {
		expect(leftAfterSend("need a medic", "need a medic")).toBe("");
		expect(leftAfterSend("need a medic", "need a medic on Rottenburg")).toBe(
			"on Rottenburg"
		);
		expect(leftAfterSend("need a medic", "ready up")).toBe("ready up");
	});
});

describe("A link that asks for the chat", () => {
	test("is told from any other link, and leaves the rest of the address", () => {
		expect(asksForChat("?chat=open")).toBe(true);
		expect(asksForChat("?chat=closed")).toBe(false);
		expect(asksForChat("")).toBe(false);
		expect(
			withoutChatAsk({ hash: "", pathname: "/", search: "?chat=open" })
		).toBe("/");
		expect(
			withoutChatAsk({
				hash: "#top",
				pathname: "/records",
				search: "?view=achievements&chat=open",
			})
		).toBe("/records?view=achievements#top");
	});
});

describe("Chat lines on the page", () => {
	test("a pushed line is added once, in order, whatever order it came in", () => {
		const shown = mergeChatLines([line(1), line(3)], [line(2), line(3)]);
		expect(shown.map((entry) => entry.text)).toEqual([
			"line 1",
			"line 2",
			"line 3",
		]);
		// The newer copy of a line wins.
		const edited = mergeChatLines(shown, [line(2, { text: "line two" })]);
		expect(edited.map((entry) => entry.text)).toEqual([
			"line 1",
			"line two",
			"line 3",
		]);
		expect(mergeChatLines(shown, [])).toEqual(shown);
	});

	test("older lines go on top and the oldest are dropped past the cap", () => {
		const many = Array.from({ length: CHAT_LINES_KEPT }, (_, index) =>
			line(index + 10)
		);
		const withOlder = mergeChatLines(many, [line(1)]);
		expect(withOlder).toHaveLength(CHAT_LINES_KEPT);
		// Over the cap the oldest goes: the page keeps the newest lines.
		expect(withOlder[0]?.text).toBe("line 10");
		const withNewer = mergeChatLines(many, [line(5000)]);
		expect(withNewer.at(-1)?.text).toBe("line 5000");
		expect(withNewer[0]?.text).toBe("line 11");
	});

	test("a removed line is taken off, and a line that is not there changes nothing", () => {
		const shown = [line(1), line(2)];
		expect(withoutChatLine(shown, line(1).id).map((l) => l.text)).toEqual([
			"line 2",
		]);
		expect(withoutChatLine(shown, "17645904000009999")).toBe(shown);
	});

	test("a removed line's words go from the replies to it as well", () => {
		const removed = line(1, { text: "example rude words" });
		const replyTo = {
			id: removed.id,
			name: "Example Gray",
			quote: removed.text,
		};
		const reply = line(2, { replyTo });
		const quoted = {
			...reply,
			replyTo: { ...replyTo, quote: CHAT_REMOVED_QUOTE },
		};
		expect(withoutChatLine([removed, reply, line(3)], removed.id)).toEqual([
			quoted,
			line(3),
		]);
		// Also when the line itself is too old to be on the page.
		expect(withoutChatLine([reply], removed.id)).toEqual([quoted]);
	});

	test("lines of one merc close together share a name row", () => {
		expect(continuesRun(line(1), line(2))).toBe(true);
		expect(continuesRun(undefined, line(1))).toBe(false);
		expect(continuesRun(line(1), line(400))).toBe(false);
		expect(
			continuesRun(
				line(1),
				line(2, {
					author: { avatar: null, name: "Other", steamId: "76561198000009003" },
				})
			)
		).toBe(false);
		expect(
			continuesRun(
				line(1),
				line(2, {
					source: {
						classId: null,
						kind: "server",
						label: "Example Missions 01",
						map: "mvm_decoy",
						serverId: "teufort-01",
					},
				})
			)
		).toBe(false);
		expect(
			continuesRun(
				line(1),
				line(2, { replyTo: { id: "1", name: "A", quote: "q" } })
			)
		).toBe(false);
	});

	test("a line is cut into text, known emotes and mentions", () => {
		expect(chatLineParts("gg :tank: @ExampleGray :nope: <b>x</b>")).toEqual([
			{ kind: "text", text: "gg " },
			{ kind: "emote", name: "tank" },
			{ kind: "text", text: " " },
			{ handle: "ExampleGray", kind: "mention" },
			{ kind: "text", text: " :nope: <b>x</b>" },
		]);
	});

	test("a line that names the reader is marked", () => {
		expect(
			namesMerc(line(1, { mentions: [me.steamId ?? ""] }), me.steamId)
		).toBe(true);
		expect(namesMerc(line(1), me.steamId)).toBe(false);
		expect(namesMerc(line(1, { mentions: ["x"] }), null)).toBe(false);
	});
});

describe("Who may write", () => {
	test("the composer follows the reader's standing", () => {
		expect(composerState(me, false, START)).toEqual({ kind: "off" });
		expect(composerState(null, true, START)).toEqual({ kind: "guest" });
		expect(
			composerState({ ...me, canPost: false, steamId: null }, true, START)
		).toEqual({ kind: "no-steam" });
		expect(composerState(me, true, START)).toEqual({ kind: "ready" });
	});

	test("a mute holds until it ends, a ban always", () => {
		const mute = {
			by: "Admin",
			reason: "Spam",
			until: new Date(START + 60_000).toISOString(),
		};
		expect(composerState({ ...me, mute }, true, START)).toEqual({
			kind: "muted",
			mute,
		});
		expect(composerState({ ...me, mute }, true, START + 60_001)).toEqual({
			kind: "ready",
		});
		const ban = { ...mute, until: null };
		expect(composerState({ ...me, mute: ban }, true, START + 9e12).kind).toBe(
			"muted"
		);
	});

	test("the wait counts down in whole seconds and stops at 0", () => {
		expect(secondsLeft(START + 1500, START)).toBe(2);
		expect(secondsLeft(START + 1000, START)).toBe(1);
		expect(secondsLeft(START, START)).toBe(0);
		expect(secondsLeft(0, START)).toBe(0);
	});
});

describe("Live counts strip", () => {
	const counts: LiveCounts = {
		at: new Date(START).toISOString(),
		inChat: 1,
		playing: 12,
		playlists: [],
		queued: 0,
		servers: [
			{
				label: "Example Missions 01",
				map: "mvm_decoy",
				maxPlayers: 6,
				players: 6,
				playlistId: "missions",
				serverId: "a",
			},
			{
				label: "Example Missions 02",
				map: "mvm_decoy",
				maxPlayers: 6,
				players: 6,
				playlistId: "missions",
				serverId: "b",
			},
		],
	};

	test("queuing, playing and in chat, in that order, with their words", () => {
		expect(liveCountChips(counts)).toEqual([
			{
				id: "queued",
				label: "queuing",
				title: "0 mercs wait in the queue",
				value: 0,
			},
			{
				id: "playing",
				label: "playing",
				title: "12 mercs play on 2 live servers",
				value: 12,
			},
			{
				id: "inChat",
				label: "in chat",
				title: "1 merc has the chat open",
				value: 1,
			},
		]);
	});
});

describe("What the page may load or link", () => {
	test("a picture address must be https", () => {
		expect(safeAvatar("https://avatars.example/a.jpg")).toBe(
			"https://avatars.example/a.jpg"
		);
		for (const bad of [
			"http://avatars.example/a.jpg",
			"javascript:alert(1)",
			"data:image/svg+xml,<svg onload=alert(1)>",
			"//avatars.example/a.jpg",
			"",
			null,
			undefined,
		]) {
			expect(safeAvatar(bad)).toBeNull();
		}
	});

	test("a system line links only to a page of this site", () => {
		expect(siteLink("/records")).toBe("/records");
		expect(siteLink("/records/mvm-decoy-mission-1")).toBe(
			"/records/mvm-decoy-mission-1"
		);
		for (const bad of [
			"//evil.example",
			"/\\evil.example",
			"https://evil.example",
			"javascript:alert(1)",
			"records",
			"",
			null,
		]) {
			expect(siteLink(bad)).toBeNull();
		}
	});

	test("a merc with no picture shows their first letter", () => {
		expect(nameInitial(" example ")).toBe("E");
		expect(nameInitial("")).toBe("?");
	});
});
