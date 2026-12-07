import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

import type { Enlistment, EnlistmentState } from "../enlistment";
import type { EnlistAction as EnlistActionType } from "./enlist-action";

// The lobby's mission card for an enlisted account (audit brief 2, decision
// 4). An account without Steam gets the shared link-Steam panel as its queue
// line, right under the recruit card, so on a 900 px window the panel and its
// button stand whole above the card's foot; the region and links come after.

let EnlistAction: typeof EnlistActionType;

const LINE_RULE = /\.rn-link-steam \.rn-link-steam__line \{[^}]*\}/;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ EnlistAction } = await import("./enlist-action"));
}, 30_000);

function gateFor(me: Enlistment): EnlistmentState {
	return {
		me,
		open: false,
		recruits: 2,
		save: async () => true,
		saving: false,
		status: "ready",
	};
}

const ME: Enlistment = {
	email: null,
	enlistedAt: "2026-12-07T04:00:00Z",
	number: 1,
	region: null,
	steam: false,
};

describe("lobby enlisted block", () => {
	test("an account without Steam sees the panel right under the recruit card", () => {
		const html = renderToStaticMarkup(
			<EnlistAction authenticated gate={gateFor(ME)} />
		);
		const card = html.indexOf("pl-enlist__card");
		const panel = html.indexOf("rn-link-steam");
		const field = html.indexOf("pl-enlist__field");
		const count = html.indexOf("2 mercs enlisted");
		expect(card).toBeGreaterThan(-1);
		expect(panel).toBeGreaterThan(card);
		expect(panel).toBeLessThan(count);
		expect(panel).toBeLessThan(field);
		expect(html).toContain("Link your Steam account to use the queue");
		expect(html).not.toContain("Needs a Steam sign-in");
	});

	test("the panel's line keeps the panel's ink inside a screen's own rules", () => {
		// The lobby card greys its own paragraphs (.pl-go p, one class and one
		// element); the panel's line rule has two classes, so it wins there.
		const html = renderToStaticMarkup(
			<EnlistAction authenticated gate={gateFor(ME)} />
		);
		expect(html).toContain('<p class="rn-link-steam__line">');
		const css = readFileSync(
			join(import.meta.dir, "../../styles/base/link-steam.css"),
			"utf8"
		);
		const rule = css.match(LINE_RULE);
		expect(rule?.[0]).toContain("color: var(--rn-link-steam-ink);");
	});

	test("a Steam account sees no panel", () => {
		const html = renderToStaticMarkup(
			<EnlistAction authenticated gate={gateFor({ ...ME, steam: true })} />
		);
		expect(html).not.toContain("rn-link-steam");
		expect(html).toContain("pl-enlist__field");
	});
});
