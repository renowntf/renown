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
			actions={{
				onDecline: NONE,
				onLink: NONE,
				onRetry: NONE,
				onUnlink: NONE,
			}}
			state={state}
		/>
	);
}

const OFFER = {
	askedByYou: false,
	discordHandle: "cid",
	discordName: "Cid on Discord",
	expiresAt: new Date("2026-12-10T09:10:00.000Z"),
	replaces: null,
};
const READY = {
	busy: false,
	current: null,
	kind: "ready",
	note: null,
	offer: null,
	waiting: null,
} as const;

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

	test("the offer names the Discord account in full, warns, and has Link and This is not me", () => {
		const html = draw({ ...READY, offer: OFFER });
		expect(html).toContain(
			'data-testid="discord-offer-name">Cid on Discord (@cid)'
		);
		expect(html).toContain("is your own Discord account");
		expect(html).toContain("Link does not finish it");
		expect(html).not.toContain("discord-waiting");
		expect(html).toContain('data-testid="discord-link"');
		expect(html).toContain("This is not me");
		expect(html).not.toContain("discord-offer-replaces");
		expect(html).not.toContain("disabled");
	});

	test("an offer that moves the link says from whom, and busy buttons are off", () => {
		const html = draw({
			...READY,
			busy: true,
			current: {
				discordHandle: null,
				discordName: "Ada on Discord",
				linkedAt: new Date("2026-12-10T08:00:00.000Z"),
			},
			offer: { ...OFFER, replaces: "Ada on Discord" },
		});
		expect(html).toContain('data-testid="discord-offer-replaces"');
		expect(html).toContain("Ada on Discord");
		expect(html).toContain("disabled");
	});

	test("after Link the page sends its merc to Discord and says nothing is linked yet", () => {
		const html = draw({ ...READY, waiting: { ...OFFER, askedByYou: true } });
		expect(html).toContain(
			'data-testid="discord-waiting-name">Cid on Discord (@cid)'
		);
		expect(html).toContain("Finish linking");
		expect(html).toContain("Yes, link it");
		expect(html).toContain("Nothing is linked yet");
		// No Link button any more, and the current link still reads as none.
		expect(html).not.toContain('data-testid="discord-link"');
		expect(html).toContain("Not linked");
		expect(html).not.toContain("Run /link");
	});

	test("the current link has Unlink; no link says how to start one", () => {
		const linked = draw({
			...READY,
			current: {
				discordHandle: "ada",
				discordName: "Ada on Discord",
				linkedAt: new Date("2026-12-10T08:00:00.000Z"),
			},
			note: { good: true, text: "Linked to Ada on Discord." },
		});
		expect(linked).toContain("Ada on Discord (@ada)");
		expect(linked).toContain('data-testid="discord-unlink"');
		expect(linked).toContain('data-testid="discord-note"');
		const none = draw(READY);
		expect(none).toContain("Not linked");
		expect(none).toContain("Run /link");
		expect(none).not.toContain("discord-unlink");
	});

	test("a failed read shows why and nothing as linked or not", () => {
		const html = draw({ kind: "failed", text: "Could not reach Renown." });
		expect(html).toContain("Could not reach Renown.");
		expect(html).toContain("Try again</button>");
		expect(html).not.toContain("Not linked");
	});

	test("no state promises anything for later", () => {
		const states: DiscordLinkState[] = [
			{ kind: "loading" },
			{ hadCode: true, kind: "guest" },
			{ kind: "no-steam" },
			{ ...READY, offer: OFFER },
			{ ...READY, waiting: { ...OFFER, askedByYou: true } },
		];
		for (const state of states) {
			expect(draw(state)).not.toMatch(LATER_WORDS);
		}
	});
});
