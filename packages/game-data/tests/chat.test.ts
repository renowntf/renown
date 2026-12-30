import { describe, expect, test } from "bun:test";

import {
	buildLiveCounts,
	CHAT_EMOTES,
	CHAT_TEXT_MAX,
	chatHandle,
	chatMentionHandles,
	chatName,
	chatQuote,
	chatSystemLink,
	chatSystemText,
	chatTextProblem,
	chatTokens,
	cleanChatText,
	eventTopicAccess,
	FREE_PASS_ITEMS,
	isChatEmote,
	ownedPassEmotes,
	parseChatAnswer,
	parseChatRefusal,
	parseEventTopics,
	parseLiveCounts,
	parseStreamEvent,
	playerNameText,
	sameLiveCounts,
} from "../src/index";

// Example data only: the names, servers and lines below are made up.

describe("Chat text", () => {
	test("strips TF2 colour bytes, colour tags, control and invisible characters", () => {
		const raw = "\u0007FF0000Hi {red}there\u0001 {#00ff00}merc​‮!";
		expect(cleanChatText(raw)).toBe("Hi there merc!");
	});

	test("keeps line breaks, at most one empty line in a row, and trims", () => {
		expect(cleanChatText("  one\r\n\n\n\ntwo   \n")).toBe("one\n\ntwo");
	});

	test("refuses empty and long lines, counting an emoji as one", () => {
		expect(chatTextProblem("")).toBe("Write something first");
		expect(chatTextProblem("x".repeat(CHAT_TEXT_MAX))).toBeNull();
		expect(chatTextProblem("x".repeat(CHAT_TEXT_MAX + 1))).toContain("300");
		expect(chatTextProblem("😀".repeat(CHAT_TEXT_MAX))).toBeNull();
	});
});

describe("Chat tokens", () => {
	test("cuts emotes, mentions and text, leaving unknown emotes and links as text", () => {
		const tokens = chatTokens(
			"gg :tank: @ExampleGray see https://x.test :nope:",
			isChatEmote
		);
		expect(tokens).toEqual([
			{ kind: "text", text: "gg " },
			{ kind: "emote", name: "tank" },
			{ kind: "text", text: " " },
			{ handle: "ExampleGray", kind: "mention" },
			{ kind: "text", text: " see https://x.test :nope:" },
		]);
	});

	test("an @ inside a word is not a mention", () => {
		expect(chatMentionHandles("mail me@example.test, @Ada and @ada")).toEqual([
			"ada",
		]);
	});

	test("handles drop spaces and marks", () => {
		expect(chatHandle("Example Gray")).toBe("ExampleGray");
		expect(chatHandle("Zoë [TF]")).toBe("ZoeTF");
	});

	test("a reply quotes the start of a long line", () => {
		const quote = chatQuote(`${"a".repeat(100)}`);
		expect(quote.endsWith("...")).toBe(true);
		expect(Array.from(quote).length).toBe(80);
	});

	test("every emote has a unique name and a site asset", () => {
		const names = CHAT_EMOTES.map((emote) => emote.name);
		expect(new Set(names).size).toBe(names.length);
		for (const emote of CHAT_EMOTES) {
			expect(emote.src.startsWith("/assets/")).toBe(true);
			// The name must read as an emote in a line.
			expect(chatTokens(`:${emote.name}:`, isChatEmote)).toEqual([
				{ kind: "emote", name: emote.name },
			]);
		}
	});

	test("every free pass emote is in the list, for the merc who claimed it", () => {
		const claimed = FREE_PASS_ITEMS.filter(
			({ reward }) => reward.kind === "emote"
		);
		expect(ownedPassEmotes([])).toEqual([]);
		for (const { passId, reward } of claimed) {
			const names = ownedPassEmotes([passId]);
			expect(names).toHaveLength(1);
			const emote = CHAT_EMOTES.find((entry) => entry.name === names[0]);
			expect(emote).toMatchObject({
				group: "season-pass",
				label: reward.label,
			});
		}
	});
});

describe("System lines", () => {
	test("say what happened and link where it can be seen", () => {
		const record = {
			event: "record",
			mission: "Doe's Drill",
			missionId: "mvm_decoy",
			ms: 754_321,
			names: ["Ada", "Ben", "Cal", "Dee", "Eve"],
		} as const;
		expect(chatSystemText(record)).toBe(
			"New record on Doe's Drill: 12:34.321 by Ada, Ben, Cal and 2 more!"
		);
		expect(chatSystemLink(record)).toBe("/records/mvm_decoy");
		expect(
			chatSystemText({
				event: "mission_cleared",
				mission: "Doe's Drill",
				seconds: 1501,
				server: "Example Missions",
				stars: 1,
			})
		).toBe(
			"A squad on Example Missions cleared Doe's Drill in 25:01 with 1 star."
		);
		expect(
			chatSystemText({ event: "party_queue", playlist: "Missions", size: 4 })
		).toBe("A party of 4 is queuing for Missions.");
	});
});

describe("Event topics", () => {
	test("know public, own and member topics, and refuse the rest", () => {
		expect(eventTopicAccess("chat")).toBe("public");
		expect(eventTopicAccess("live:teufort-01")).toBe("member");
		expect(eventTopicAccess("watch")).toBe("public");
		expect(eventTopicAccess("watch:teufort-01")).toBe("public");
		expect(eventTopicAccess("queue:me")).toBe("self");
		expect(eventTopicAccess("queue:76561198000000001")).toBeNull();
		expect(eventTopicAccess("party:abc")).toBe("member");
		expect(eventTopicAccess("party:a b")).toBeNull();
		expect(eventTopicAccess("nope")).toBeNull();
	});

	test("a topics query is known topics without repeats, at most 16", () => {
		expect(parseEventTopics("chat, live-counts,chat")).toEqual([
			"chat",
			"live-counts",
		]);
		expect(parseEventTopics("chat,nope")).toBeNull();
		expect(parseEventTopics("")).toBeNull();
		expect(
			parseEventTopics(
				Array.from({ length: 17 }, (_, i) => `live:s${i}`).join(",")
			)
		).toBeNull();
	});

	test("a stream message reads back", () => {
		expect(
			parseStreamEvent('{"id":"5","topic":"chat","type":"chat.line","data":1}')
		).toEqual({
			data: 1,
			id: "5",
			topic: "chat",
			type: "chat.line",
		});
		expect(parseStreamEvent("not json")).toBeNull();
	});
});

describe("Live counts", () => {
	test("add up the queue and the servers per playlist", () => {
		const counts = buildLiveCounts({
			at: new Date("2026-12-01T12:00:00Z"),
			inChat: 3,
			lobby: [
				{ openSlots: 2, playlistId: "missions", queued: 3, servers: 2 },
				{ openSlots: 0, playlistId: "expeditions", queued: 1, servers: 0 },
			],
			// One of the four waits on both playlists.
			queued: 3,
			servers: [
				{
					label: "Example A",
					map: "mvm_decoy",
					maxPlayers: 6,
					players: 4,
					playlistId: "missions",
					serverId: "a",
				},
				{
					label: "Example B",
					map: "mvm_coaltown",
					maxPlayers: 6,
					players: 6,
					playlistId: "missions",
					serverId: "b",
				},
			],
		});
		expect(counts.queued).toBe(3);
		expect(counts.playing).toBe(10);
		expect(counts.servers[0]?.serverId).toBe("b");
		expect(counts.playlists[0]).toEqual({
			openSlots: 2,
			playing: 10,
			playlistId: "missions",
			queued: 3,
			servers: 2,
		});
		expect(parseLiveCounts(JSON.parse(JSON.stringify(counts)))).toEqual(counts);
		expect(sameLiveCounts(counts, { ...counts, at: "later" })).toBe(true);
		expect(sameLiveCounts(counts, { ...counts, inChat: 4 })).toBe(false);
	});

	test("a server's last change reads back, and is missing from an older API", () => {
		const server = {
			label: "Example A",
			map: "mvm_decoy",
			maxPlayers: 6,
			players: 4,
			playlistId: "missions",
			serverId: "a",
		};
		const read = (servers: unknown[]) =>
			parseLiveCounts({ playlists: [], servers })?.servers;
		expect(read([{ ...server, changedAt: 1000 }])).toEqual([
			{ ...server, changedAt: 1000 },
		]);
		expect(read([server])?.[0]).not.toHaveProperty("changedAt");
		expect(read([{ ...server, changedAt: "now" }])?.[0]).not.toHaveProperty(
			"changedAt"
		);
	});
});

describe("Names with colour tags", () => {
	test("a name reads without the game's colour tags, the same everywhere", () => {
		expect(chatName("<#ef8141>Example Ben")).toBe("Example Ben");
		expect(chatName("<#ef8141></#>")).toBe("Mercenary");
		expect(playerNameText("<#EF8141>Poot {red}Man</#>")).toBe("Poot Man");
		expect(playerNameText("<#ef8141>")).toBeNull();
		expect(playerNameText(7)).toBeNull();
	});

	test("a chat line's author reads without the tag", () => {
		const answer = parseChatAnswer({
			hasOlder: false,
			lines: [
				{
					at: "2026-12-01T12:00:00Z",
					author: {
						avatar: null,
						name: "<#ef8141>Ada",
						steamId: "76561198000000001",
					},
					id: "1",
					kind: "player",
					source: { kind: "web" },
					text: "hi",
				},
			],
			me: null,
		});
		expect(answer).toMatchObject({ lines: [{ author: { name: "Ada" } }] });
	});
});

describe("Chat answers", () => {
	test("keep good lines and drop broken ones", () => {
		const answer = parseChatAnswer({
			hasOlder: true,
			lines: [
				{
					at: "2026-12-01T12:00:00Z",
					author: { avatar: null, name: "Ada", steamId: "76561198000000001" },
					badges: { classId: "medic", level: 12, role: "admin" },
					id: "1",
					kind: "player",
					source: { kind: "web" },
					text: "hi",
				},
				{
					at: "2026-12-01T12:00:01Z",
					id: "2",
					kind: "player",
					text: "no author",
				},
				{
					at: "2026-12-01T12:00:02Z",
					id: "3",
					kind: "system",
					source: {
						kind: "server",
						label: "Example A",
						map: "mvm_decoy",
						serverId: "a",
					},
					system: { event: "server_live", link: "/play" },
					text: "Example A is live on mvm_decoy.",
				},
			],
			me: null,
		});
		expect(answer?.lines.map((line) => line.id)).toEqual(["1", "3"]);
		expect(answer?.lines[0]?.badges?.role).toBe("admin");
		expect(answer?.lines[1]?.source.kind).toBe("server");
	});

	test("a refusal says why", () => {
		expect(
			parseChatRefusal({
				error: "Slow down",
				reason: "rate",
				retryAfterSeconds: 7,
			})
		).toEqual({
			error: "Slow down",
			reason: "rate",
			retryAfterSeconds: 7,
		});
		const muted = parseChatRefusal({
			error: "Muted",
			mute: { by: "Admin", reason: "spam", until: null },
			reason: "muted",
		});
		expect(muted.reason).toBe("muted");
	});
});
