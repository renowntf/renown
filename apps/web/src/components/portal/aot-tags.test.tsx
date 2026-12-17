import { beforeAll, describe, expect, test } from "bun:test";
import type { LiveMatch, PlaylistEntry } from "@renown/game-data";
import { getPlaylistStates } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import { aotSideText } from "../aot-words";
import { type BoardRow, boardRows } from "../board-view";
import type * as ActionModule from "./live-match-action";
import type * as CardModule from "./mission-board-card";
import type * as TagsModule from "./aot-tags";

// Issue #177: an Attack on Teufort mission wears two tags, "AOT" and its
// side, wherever it shows; a Mann vs. Machine mission wears none. Example
// data only: a fixed day of the schedule and a made-up match.

let AotTags: typeof TagsModule.AotTags;
let Card: typeof CardModule.Card;
let LiveMatchAction: typeof ActionModule.LiveMatchAction;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ AotTags } = await import("./aot-tags"));
	({ Card } = await import("./mission-board-card"));
	({ LiveMatchAction } = await import("./live-match-action"));
}, 30_000);

const ROWS = boardRows(
	getPlaylistStates(new Date("2026-12-09T08:00:00.000Z")),
	[],
	new Set()
);
const MVM_ROW = ROWS.find((row) => row.entry.aotSide === null);
if (!MVM_ROW) {
	throw new Error("The example day has no Mann vs. Machine mission");
}

function withSide(row: BoardRow, aotSide: PlaylistEntry["aotSide"]): BoardRow {
	return { ...row, entry: { ...row.entry, aotSide } };
}

function cardHtml(row: BoardRow): string {
	return renderToStaticMarkup(
		<Card
			chosen={false}
			flat={false}
			now={0}
			onChoose={() => undefined}
			picks={null}
			row={row}
		/>
	);
}

const NOW = Date.parse("2026-12-12T13:00:10.000Z");

function match(fields: Partial<LiveMatch>): LiveMatch {
	return {
		mapId: "mvm_decoy",
		missionTitle: "Disintegration",
		phase: "wave",
		players: [{ displayName: "Ana" }],
		serverLabel: "Renown Missions",
		updatedAt: "2026-12-12T13:00:00.000Z",
		wave: 3,
		waves: 6,
		...fields,
	} as unknown as LiveMatch;
}

function slipHtml(live: LiveMatch): string {
	return renderToStaticMarkup(
		<LiveMatchAction match={live} now={NOW} onOpenLive={() => undefined} />
	);
}

describe("the AOT tags", () => {
	test("show AOT and the side, with the side in words for a screen reader", () => {
		const defend = renderToStaticMarkup(<AotTags side="defend" />);
		expect(defend).toContain('data-side="defend"');
		expect(defend).toContain(">AOT<");
		expect(defend).toContain(">Defend<");
		expect(defend).toContain("Attack on Teufort, Defend side");
		const attack = renderToStaticMarkup(<AotTags side="attack" size="sm" />);
		expect(attack).toContain('data-side="attack"');
		expect(attack).toContain("rn-aot--sm");
		expect(attack).toContain(">Attack<");
		expect(attack).toContain("Attack on Teufort, Attack side");
		expect(attack).not.toContain("Defend");
	});

	test("show nothing for a Mann vs. Machine mission", () => {
		expect(renderToStaticMarkup(<AotTags side={null} />)).toBe("");
		expect(renderToStaticMarkup(<AotTags side={undefined} />)).toBe("");
	});

	test("read as one short line in plain text", () => {
		expect(aotSideText("defend")).toBe("AOT Defend");
		expect(aotSideText("attack")).toBe("AOT Attack");
	});
});

describe("the mission picker's postcard", () => {
	test("carries the tags of an AOT mission", () => {
		const defend = cardHtml(withSide(MVM_ROW, "defend"));
		expect(defend).toContain('data-testid="aot-tags"');
		expect(defend).toContain(">Defend<");
		const attack = cardHtml(withSide(MVM_ROW, "attack"));
		expect(attack).toContain(">Attack<");
	});

	test("carries none for a Mann vs. Machine mission", () => {
		expect(cardHtml(MVM_ROW)).not.toContain("aot-tags");
	});
});

describe("your match on the order sheet", () => {
	test("an AOT map shows its side, Defend when the server named none", () => {
		const defend = slipHtml(
			match({ mapId: "ctf_2fort", missionTitle: "Overclock" })
		);
		expect(defend).toContain(">AOT<");
		expect(defend).toContain(">Defend<");
		const attack = slipHtml(
			match({
				aotSide: "attack",
				mapId: "ctf_2fort",
				missionTitle: "Overclock",
			})
		);
		expect(attack).toContain(">Attack<");
	});

	test("a Mann vs. Machine map shows no tags", () => {
		expect(slipHtml(match({}))).not.toContain("aot-tags");
		// A stray side from a server never tags an MvM map.
		expect(slipHtml(match({ aotSide: "attack" }))).not.toContain("aot-tags");
	});
});
