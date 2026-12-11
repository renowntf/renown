import { describe, expect, test } from "bun:test";

import {
	DIRECT_MESSAGES,
	DM_REPLY_GAP_MS,
	dmChannelToAnswer,
	dmReplier,
	type dmReplyBody,
} from "./dm-reply";

const TOKEN = "MTIzNDU2.fake-token.do-not-log";
const SITE = "https://renown.tf";

const dm = (extra: Record<string, unknown> = {}) => ({
	author: { id: "42", username: "ada" },
	channel_id: "900",
	content: "hi",
	id: "1001",
	...extra,
});

interface Sent {
	body: ReturnType<typeof dmReplyBody>;
	headers: Record<string, string>;
	url: string;
}

function harness(status = 200) {
	const sent: Sent[] = [];
	const logs: string[] = [];
	let now = 0;
	const reply = dmReplier({
		fetch: (url, init) => {
			sent.push({
				body: JSON.parse(String(init.body)),
				headers: init.headers as Record<string, string>,
				url,
			});
			return Promise.resolve(new Response("{}", { status }));
		},
		log: (line) => logs.push(line),
		now: () => now,
		siteUrl: `${SITE}/`,
		token: TOKEN,
	});
	return {
		advance: (ms: number) => {
			now += ms;
		},
		logs,
		reply,
		sent,
	};
}

describe("DM answers", () => {
	test("the intent is DIRECT_MESSAGES", () => {
		expect(DIRECT_MESSAGES).toBe(4096);
	});

	test("answers people in DMs only", () => {
		expect(dmChannelToAnswer(dm())).toBe("900");
		expect(dmChannelToAnswer(dm({ guild_id: "7" }))).toBeNull();
		expect(
			dmChannelToAnswer(dm({ author: { bot: true, id: "9" } }))
		).toBeNull();
		expect(
			dmChannelToAnswer(dm({ author: { id: "9", system: true } }))
		).toBeNull();
		expect(dmChannelToAnswer(dm({ author: undefined }))).toBeNull();
		expect(dmChannelToAnswer(null)).toBeNull();
	});

	test("posts a short gold card with a link button, mentioning no one", async () => {
		const h = harness();
		h.reply(dm());
		await Promise.resolve();
		expect(h.sent).toHaveLength(1);
		const [first] = h.sent;
		expect(first?.url).toBe(
			"https://discord.com/api/v10/channels/900/messages"
		);
		expect(first?.headers.Authorization).toBe(`Bot ${TOKEN}`);
		expect(first?.body.allowed_mentions).toEqual({ parse: [] });
		expect(first?.body.message_reference?.message_id).toBe("1001");
		const [card] = first?.body.embeds ?? [];
		expect(card?.title).toBe("Renown bot");
		expect(card?.url).toBe(SITE);
		expect(card?.description).toContain("**/rank**");
		expect(card?.description.split("\n").length).toBeLessThanOrEqual(8);
		expect(first?.body.components[0]?.components[0]?.url).toBe(SITE);
	});

	test("answers a channel at most once every 30 seconds", () => {
		const h = harness();
		h.reply(dm());
		h.reply(dm({ id: "1002" }));
		h.reply(dm({ channel_id: "901", id: "1003" }));
		expect(h.sent.map((s) => s.url.split("/")[6])).toEqual(["900", "901"]);
		h.advance(DM_REPLY_GAP_MS);
		h.reply(dm({ id: "1004" }));
		expect(h.sent).toHaveLength(3);
	});

	test("a failed post is logged without the token", async () => {
		const h = harness(403);
		h.reply(dm());
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(h.logs).toEqual(["presence: DM answer failed (403)"]);
		expect(h.logs.join(" ")).not.toContain(TOKEN);
	});
});
