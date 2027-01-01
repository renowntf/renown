import { beforeAll, describe, expect, test } from "bun:test";
import {
	DEFAULT_SEASON,
	getPortalSnapshot,
	type PortalSnapshot,
	type PremiumColumnMode,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { SeasonPassSheet as SeasonPassSheetType } from "./season-pass-sheet";
import {
	claimByLine,
	claimedWords,
	claimsClosedLine,
} from "./season-pass-words";
import type { passPerks as passPerksType } from "./store-view";

// The /pass sheet as a visitor sees it, rendered from the season config the
// API serves: the pass is as long as the season's `passLevels` (S-13), and
// Renown Plus shows nowhere until the season's premiumColumn switch turns
// it on (S-14, placeholder rule). There is no greyed "not on sale" column:
// the old preview setting shows nothing (CEO, 9 Dec 2026). With the switch
// on, the column is live.

let SeasonPassSheet: typeof SeasonPassSheetType;
let passPerks: typeof passPerksType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ SeasonPassSheet } = await import("./season-pass-sheet"));
	({ passPerks } = await import("./store-view"));
}, 30_000);

const DATE = new Date("2026-12-07T04:00:00Z");
const ANY_PLUS = /plus/i;
const NOT_ON_SALE = /not on sale|coming soon/i;
const PLUS_CELL_LABEL = /aria-label="Level 5, Renown Plus: /;
const CLAIM_BUTTON = />Claim( all|<| the)/;
const TRACK_LEVEL = /<li class="bp-lv"/g;

function sheetHtml(season: Partial<PortalSnapshot["season"]> = {}): string {
	const snapshot = getPortalSnapshot(DATE);
	// React marks where text parts meet; the words are what count here.
	return renderToStaticMarkup(
		<SeasonPassSheet
			authenticated={false}
			snapshot={{ ...snapshot, season: { ...DEFAULT_SEASON, ...season } }}
			steamId={null}
		/>
	).replaceAll("<!-- -->", "");
}

/** Every level node of the track. */
function trackLevels(html: string): number {
	return html.match(TRACK_LEVEL)?.length ?? 0;
}

describe("the pass length is the season config's", () => {
	test("a season of 60 levels: the head, the track and the headline say 60", () => {
		const html = sheetHtml({ passLevels: 60 });
		expect(html).toContain("<li>60 levels</li>");
		expect(html).toContain("<small> of 60</small>");
		expect(trackLevels(html)).toBe(60);
		expect(html).toContain('data-level="60"');
		expect(html).not.toContain('data-level="61"');
		expect(html).toContain("Level 60 · Headline reward");
		expect(html).toContain("Free for every merc who reaches level 60.");
	});

	test("the season in force: as many levels as its config", () => {
		const html = sheetHtml();
		expect(trackLevels(html)).toBe(DEFAULT_SEASON.passLevels);
		expect(html).toContain(`<li>${DEFAULT_SEASON.passLevels} levels</li>`);
	});
});

describe("rewards that wait to be claimed", () => {
	test("say the last day for it, until the season is over", () => {
		expect(claimByLine("2027-01-15", false)).toBe(
			"Claim by Jan 15. What you leave is lost when the season ends."
		);
		expect(claimByLine("2027-01-15", true)).toBeNull();
	});
});

describe("a pass that has not answered offers no claim", () => {
	test("signed in: reached rewards are not up for claiming yet", () => {
		const html = renderToStaticMarkup(
			<SeasonPassSheet
				authenticated
				snapshot={getPortalSnapshot(DATE)}
				steamId={null}
			/>
		);
		expect(html).toContain("Reached");
		expect(html).not.toMatch(CLAIM_BUTTON);
	});

	test("it says why, and claims are told as they went", () => {
		expect(claimsClosedLine("api")).toBeNull();
		expect(claimsClosedLine("signed-out")).toBeNull();
		expect(claimsClosedLine("loading")).toContain("Looking up");
		expect(claimsClosedLine("down")).toContain("did not load");
		expect(claimedWords(1, 1, "Test Hat")).toBe("Claimed: Test Hat");
		expect(claimedWords(3, 3, "Test Hat")).toBe("Claimed 3 rewards");
		expect(claimedWords(1, 3, "Test Hat")).toContain("Claimed 1 of 3");
		expect(claimedWords(0, 3, "Test Hat")).toContain("did not go through");
	});

	test("a refused reward is named, with the reason", () => {
		const reason = "Your pocket is full.";
		const kept = [{ name: "Contract Reroll (level 15)", reason }];
		expect(claimedWords(0, 1, "Contract Reroll", kept)).toBe(reason);
		expect(claimedWords(2, 3, "Test Hat", kept)).toBe(
			"Claimed 2 of 3 rewards. Still on the track: Contract Reroll (level 15). Your pocket is full."
		);
		expect(claimedWords(1, 4, "Test Hat", kept)).toContain("Try the rest");
	});
});

describe("Renown Plus follows the season's premiumColumn switch", () => {
	test("off (the season does not say): no column and no word of Plus", () => {
		const html = sheetHtml();
		expect(html).toContain('data-premium="hidden"');
		expect(html).not.toContain('data-track="premium"');
		expect(html).not.toContain("bp-plusnote");
		expect(html).not.toMatch(ANY_PLUS);
	});

	test("off when set to hidden", () => {
		const html = sheetHtml({ premiumColumn: "hidden" });
		expect(html).not.toContain('data-track="premium"');
		expect(html).not.toMatch(ANY_PLUS);
	});

	test("a saved preview (the old greyed column) shows no column and no note", () => {
		const html = sheetHtml({
			premiumColumn: "preview" as unknown as PremiumColumnMode,
		});
		expect(html).toContain('data-premium="hidden"');
		expect(html).not.toContain('data-track="premium"');
		expect(html).not.toContain("bp-plusnote");
		expect(html).not.toMatch(NOT_ON_SALE);
		expect(html).not.toMatch(ANY_PLUS);
	});

	const today: PremiumColumnMode = "on";
	test("on: the column and its row label, with no not on sale note", () => {
		const html = sheetHtml({ premiumColumn: today });
		expect(html).toContain(`data-premium="${today}"`);
		expect(html).toContain('data-track="premium"');
		expect(html).toContain("<span>Renown Plus</span>");
		expect(html).toMatch(PLUS_CELL_LABEL);
		expect(html).not.toContain("bp-plusnote");
		expect(html).not.toMatch(NOT_ON_SALE);
	});

	test("the Renown Pass offer lists the premium track only with it on", () => {
		const track = "Premium cosmetic track";
		expect(passPerks(DEFAULT_SEASON)).not.toContain(track);
		expect(passPerks({ ...DEFAULT_SEASON, premiumColumn: today })).toContain(
			track
		);
	});
});
