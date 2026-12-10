import { beforeAll, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { DiscordLinkState } from "./discord-link-flow";
import type * as ViewModule from "./discord-link-view";

// What the Discord link page draws for each state. Example data only: the
// Discord names and times are made up.

let DiscordLinkView: typeof ViewModule.DiscordLinkView;

beforeAll(async () => {
	// The Steam button reads the web env, which needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ DiscordLinkView } = await import("./discord-link-view"));
});

const NONE = () => undefined;
/** Words that promise later work: the page never shows them. */
const LATER_WORDS = /soon|coming|later|todo/i;

function draw(state: DiscordLinkState): string {
	return renderToStaticMarkup(
		<DiscordLinkView
			actions={{ onDecline: NONE, onLink: NONE, onUnlink: NONE }}
			state={state}
		/>
	);
}

const OFFER = {
	discordName: "Cid on Discord",
	expiresAt: new Date("2026-12-10T09:10:00.000Z"),
	replaces: null,
};

describe("DiscordLinkView", () => {
	test("loading draws the skeleton, never words", () => {
		const html = draw({ kind: "loading" });
		expect(html).toContain("rn-skel");
		expect(html).toContain('aria-busy="true"');
		expect(html).not.toContain("Loading");
	});

	test("a guest is asked to sign in with Steam, and told to reopen the link", () => {
		const html = draw({ hadCode: true, kind: "guest" });
		expect(html).toContain('data-testid="steam-sign-in"');
		expect(html).toContain("open the link from Discord again");
		expect(draw({ hadCode: false, kind: "guest" })).not.toContain(
			"open the link from Discord again"
		);
	});

	test("an account without Steam is offered Connect Steam", () => {
		expect(draw({ kind: "no-steam" })).toContain('data-testid="steam-connect"');
	});

	test("the offer names the Discord user, warns, and has Link and This is not me", () => {
		const html = draw({
			busy: false,
			current: null,
			kind: "ready",
			note: null,
			offer: OFFER,
		});
		expect(html).toContain('data-testid="discord-offer-name">Cid on Discord');
		expect(html).toContain("is your own Discord account");
		expect(html).toContain('data-testid="discord-link"');
		expect(html).toContain("This is not me");
		expect(html).not.toContain("discord-offer-replaces");
		expect(html).not.toContain("disabled");
	});

	test("an offer that moves the link says from whom, and busy buttons are off", () => {
		const html = draw({
			busy: true,
			current: {
				discordName: "Ada on Discord",
				linkedAt: new Date("2026-12-10T08:00:00.000Z"),
			},
			kind: "ready",
			note: null,
			offer: { ...OFFER, replaces: "Ada on Discord" },
		});
		expect(html).toContain('data-testid="discord-offer-replaces"');
		expect(html).toContain("Ada on Discord");
		expect(html).toContain("disabled");
	});

	test("the current link has Unlink; no link says how to start one", () => {
		const linked = draw({
			busy: false,
			current: {
				discordName: "Ada on Discord",
				linkedAt: new Date("2026-12-10T08:00:00.000Z"),
			},
			kind: "ready",
			note: { good: true, text: "Linked to Ada on Discord." },
			offer: null,
		});
		expect(linked).toContain('data-testid="discord-unlink"');
		expect(linked).toContain('data-testid="discord-note"');
		const none = draw({
			busy: false,
			current: null,
			kind: "ready",
			note: null,
			offer: null,
		});
		expect(none).toContain("Not linked");
		expect(none).toContain("Run /link");
		expect(none).not.toContain("discord-unlink");
	});

	test("a failed read shows why and nothing as linked or not", () => {
		const html = draw({ kind: "failed", text: "Could not reach Renown." });
		expect(html).toContain("Could not reach Renown.");
		expect(html).not.toContain("Not linked");
	});

	test("no state promises anything for later", () => {
		const states: DiscordLinkState[] = [
			{ kind: "loading" },
			{ hadCode: true, kind: "guest" },
			{ kind: "no-steam" },
			{ busy: false, current: null, kind: "ready", note: null, offer: OFFER },
		];
		for (const state of states) {
			expect(draw(state)).not.toMatch(LATER_WORDS);
		}
	});
});
