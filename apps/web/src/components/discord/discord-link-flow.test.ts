import { describe, expect, test } from "bun:test";

import type {
	CurrentLink,
	LinkPreview,
	LinkRefusal,
	LinkResult,
} from "@/lib/discord-link";

import {
	askOffer,
	checkWaiting,
	DECLINED,
	type DiscordLinkCalls,
	declineOffer,
	keepsCode,
	linkedNote,
	NOT_FINISHED,
	NOTHING_TO_UNLINK,
	openLinkPage,
	type ReadyState,
	UNLINKED_NOTE,
	unlinkCurrent,
} from "./discord-link-flow";

// Every step of the Discord link page against every answer the API gives.
// Example data only: the names, times and codes are made up.

const CODE = `${"a".repeat(22)}.${"b".repeat(22)}`;
const ADA: CurrentLink = {
	discordHandle: null,
	discordName: "Ada on Discord",
	linkedAt: new Date("2026-12-10T09:00:00.000Z"),
};
const OFFER: LinkPreview = {
	askedByYou: false,
	discordHandle: "cid",
	discordName: "Cid on Discord",
	expiresAt: new Date("2026-12-10T09:10:00.000Z"),
	replaces: null,
};
const ASKED: LinkPreview = { ...OFFER, askedByYou: true };
const CID: CurrentLink = {
	discordHandle: "cid",
	discordName: "Cid on Discord",
	linkedAt: new Date("2026-12-10T09:03:00.000Z"),
};
const GONE_TEXT = "This link was already used or has ended.";

function ok<T>(data: T): Promise<LinkResult<T>> {
	return Promise.resolve({ data, ok: true });
}

function no(refusal: LinkRefusal): Promise<LinkResult<never>> {
	return Promise.resolve({ ok: false, refusal });
}

/** Calls that answer as given and keep the codes they were sent. */
function calls(answers: Partial<DiscordLinkCalls>) {
	const sent: string[] = [];
	const unused = () => Promise.reject(new Error("not called in this test"));
	const api: DiscordLinkCalls = {
		askLink: (code) => {
			sent.push(`ask:${code}`);
			return answers.askLink ? answers.askLink(code) : unused();
		},
		previewLink: (code) => {
			sent.push(`preview:${code}`);
			return answers.previewLink ? answers.previewLink(code) : unused();
		},
		readCurrentLink: () => {
			sent.push("read");
			return answers.readCurrentLink?.() ?? unused();
		},
		removeLink: () => {
			sent.push("remove");
			return answers.removeLink ? answers.removeLink() : unused();
		},
	};
	return { api, sent };
}

const READY: ReadyState = {
	busy: true,
	current: null,
	kind: "ready",
	note: null,
	offer: OFFER,
	waiting: null,
};
const WAITING: ReadyState = {
	...READY,
	busy: false,
	offer: null,
	waiting: ASKED,
};

describe("keepsCode", () => {
	test("while the code still has a use, and after a call that failed", () => {
		expect(keepsCode(READY)).toBe(true);
		expect(keepsCode(WAITING)).toBe(true);
		expect(keepsCode({ kind: "failed", text: "No answer" })).toBe(true);
		expect(keepsCode({ ...READY, offer: null })).toBe(false);
		expect(keepsCode({ hadCode: true, kind: "guest" })).toBe(false);
	});
});

describe("openLinkPage", () => {
	test("with no code: the current link only, and no preview", async () => {
		const { api, sent } = calls({ readCurrentLink: () => ok(ADA) });
		expect(await openLinkPage(api, null)).toEqual({
			busy: false,
			current: ADA,
			kind: "ready",
			note: null,
			offer: null,
			waiting: null,
		});
		expect(sent).toEqual(["read"]);
	});

	test("with a code: the preview's Discord user waits for Link; nothing is asked", async () => {
		const { api, sent } = calls({
			previewLink: () => ok(OFFER),
			readCurrentLink: () => ok(null),
		});
		const state = await openLinkPage(api, CODE);
		expect(state).toMatchObject({
			current: null,
			kind: "ready",
			offer: OFFER,
			waiting: null,
		});
		expect(sent).toEqual(["read", `preview:${CODE}`]);
	});

	test("opened again after Link was pressed: the page waits for Discord, with no second Link", async () => {
		const { api } = calls({
			previewLink: () => ok(ASKED),
			readCurrentLink: () => ok(null),
		});
		expect(await openLinkPage(api, CODE)).toMatchObject({
			offer: null,
			waiting: ASKED,
		});
	});

	test("a used or ended code: the page says so and offers nothing", async () => {
		const { api } = calls({
			previewLink: () => no({ kind: "gone", text: GONE_TEXT }),
			readCurrentLink: () => ok(ADA),
		});
		expect(await openLinkPage(api, CODE)).toMatchObject({
			current: ADA,
			note: { good: false, text: GONE_TEXT },
			offer: null,
		});
	});

	test("the API's refusals become the whole page", async () => {
		const page = (refusal: LinkRefusal, code: string | null = CODE) =>
			openLinkPage(calls({ readCurrentLink: () => no(refusal) }).api, code);
		expect(await page({ kind: "off" })).toEqual({ kind: "off" });
		expect(await page({ kind: "guest" })).toEqual({
			hadCode: true,
			kind: "guest",
		});
		expect(await page({ kind: "guest" }, null)).toEqual({
			hadCode: false,
			kind: "guest",
		});
		expect(await page({ kind: "no-steam" })).toEqual({ kind: "no-steam" });
		expect(await page({ kind: "failed", text: "Down." })).toEqual({
			kind: "failed",
			text: "Down.",
		});
	});

	test("a refusal of the preview other than gone becomes the whole page too", async () => {
		const { api } = calls({
			previewLink: () => no({ kind: "failed", text: "Not valid." }),
			readCurrentLink: () => ok(null),
		});
		expect(await openLinkPage(api, CODE)).toEqual({
			kind: "failed",
			text: "Not valid.",
		});
	});
});

describe("askOffer", () => {
	test("Link sends the code once; the page then waits for Discord and shows nothing as linked", async () => {
		const { api, sent } = calls({ askLink: () => ok(ASKED) });
		expect(await askOffer(api, CODE, READY)).toEqual({
			busy: false,
			current: null,
			kind: "ready",
			note: null,
			offer: null,
			waiting: ASKED,
		});
		expect(sent).toEqual([`ask:${CODE}`]);
	});

	test("a code used meanwhile, or pressed by another account: the offer goes and the page says why", async () => {
		const { api } = calls({
			askLink: () => no({ kind: "gone", text: GONE_TEXT }),
		});
		expect(await askOffer(api, CODE, READY)).toMatchObject({
			busy: false,
			current: null,
			note: { good: false, text: GONE_TEXT },
			offer: null,
			waiting: null,
		});
	});

	test("signed out meanwhile: the sign-in page", async () => {
		const { api } = calls({ askLink: () => no({ kind: "guest" }) });
		expect(await askOffer(api, CODE, READY)).toEqual({
			hadCode: true,
			kind: "guest",
		});
	});
});

describe("checkWaiting", () => {
	test("no answer from Discord yet: the very same state, and the link is not read", async () => {
		const { api, sent } = calls({ previewLink: () => ok(ASKED) });
		expect(await checkWaiting(api, CODE, WAITING)).toBe(WAITING);
		expect(sent).toEqual([`preview:${CODE}`]);
		// Not waiting: nothing is asked at all.
		const idle = calls({});
		expect(await checkWaiting(idle.api, CODE, READY)).toBe(READY);
		expect(idle.sent).toEqual([]);
	});

	test("the Discord user said yes: the new link, in full", async () => {
		const { api } = calls({
			previewLink: () => no({ kind: "gone", text: GONE_TEXT }),
			readCurrentLink: () => ok(CID),
		});
		expect(await checkWaiting(api, CODE, WAITING)).toEqual({
			...WAITING,
			current: CID,
			note: { good: true, text: linkedNote("Cid on Discord (@cid)") },
			waiting: null,
		});
	});

	test("a link that moved from another Discord user counts as new", async () => {
		const { api } = calls({
			previewLink: () => no({ kind: "gone", text: GONE_TEXT }),
			readCurrentLink: () => ok(CID),
		});
		expect(
			await checkWaiting(api, CODE, { ...WAITING, current: ADA })
		).toMatchObject({ current: CID, note: { good: true }, waiting: null });
	});

	test("the Discord user said no, or the page ended: nothing linked, and the old link stays as it was", async () => {
		const none = calls({
			previewLink: () => no({ kind: "gone", text: GONE_TEXT }),
			readCurrentLink: () => ok(null),
		});
		expect(await checkWaiting(none.api, CODE, WAITING)).toEqual({
			...WAITING,
			note: { good: false, text: NOT_FINISHED },
			waiting: null,
		});
		const kept = calls({
			previewLink: () => no({ kind: "gone", text: GONE_TEXT }),
			readCurrentLink: () => ok(ADA),
		});
		expect(
			await checkWaiting(kept.api, CODE, { ...WAITING, current: ADA })
		).toMatchObject({
			current: ADA,
			note: { good: false, text: NOT_FINISHED },
			waiting: null,
		});
	});

	test("a read that fails keeps the page waiting; signed out ends it", async () => {
		const down = calls({
			previewLink: () => no({ kind: "failed", text: "Down." }),
		});
		expect(await checkWaiting(down.api, CODE, WAITING)).toBe(WAITING);
		const half = calls({
			previewLink: () => no({ kind: "gone", text: GONE_TEXT }),
			readCurrentLink: () => no({ kind: "failed", text: "Down." }),
		});
		expect(await checkWaiting(half.api, CODE, WAITING)).toBe(WAITING);
		const out = calls({ previewLink: () => no({ kind: "guest" }) });
		expect(await checkWaiting(out.api, CODE, WAITING)).toEqual({
			hadCode: true,
			kind: "guest",
		});
	});
});

describe("declineOffer and unlinkCurrent", () => {
	test("This is not me: the offer goes and nothing is sent", () => {
		expect(declineOffer(READY)).toMatchObject({
			busy: false,
			note: { good: true, text: DECLINED },
			offer: null,
			waiting: null,
		});
	});

	test("Unlink removes the link, or says there was none", async () => {
		const linked: ReadyState = { ...READY, current: ADA, offer: null };
		const removed = calls({ removeLink: () => ok(true) });
		expect(await unlinkCurrent(removed.api, linked)).toMatchObject({
			busy: false,
			current: null,
			note: { good: true, text: UNLINKED_NOTE },
		});
		expect(removed.sent).toEqual(["remove"]);
		const none = calls({ removeLink: () => ok(false) });
		expect(await unlinkCurrent(none.api, linked)).toMatchObject({
			current: null,
			note: { text: NOTHING_TO_UNLINK },
		});
	});

	test("Unlink refused: the whole page says why", async () => {
		const { api } = calls({ removeLink: () => no({ kind: "off" }) });
		expect(await unlinkCurrent(api, READY)).toEqual({ kind: "off" });
	});
});
