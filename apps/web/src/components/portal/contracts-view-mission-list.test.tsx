import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MVM_MISSIONS } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { MissionList as MissionListType } from "./contracts-view-mission-list";
import type { MissionRow } from "./contracts-view-model";

// The Contracts mission list names each mission's map and wave count under
// its name. On a 390 px phone "Coal Town · 6 waves" beside "Intermediate" was
// cut to "COAL TOWN · 6 WAV..." by the shared row's one-line, ellipsis small
// line. The list's own rules let that line wrap between whole words, keep the
// wave count together, and keep the name column as wide as its longest map
// word, so the difficulty drops below instead of a word being cut or broken.

let MissionList: typeof MissionListType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ MissionList } = await import("./contracts-view-mission-list"));
}, 30_000);

const CSS = readFileSync(
	join(import.meta.dir, "../../styles/contracts.css"),
	"utf8"
);

function rule(selector: string): string {
	const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	return CSS.match(new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`))?.[1] ?? "";
}

// The list only needs a pick handler; these tests never click a row.
const pickNothing = () => undefined;

function rowFor(id: string): MissionRow {
	const entry = MVM_MISSIONS.find((mission) => mission.id === id);
	if (!entry) {
		throw new Error(`no mission ${id}`);
	}
	return {
		done: false,
		entry,
		goal: 1,
		index: 0,
		level: 2,
		mapLabel: "Coal Town",
		progress: 0,
		rotation: false,
	};
}

describe("Contracts mission list, map and wave line", () => {
	test("the wave count is its own unbroken part of the line", () => {
		const html = renderToStaticMarkup(
			<MissionList
				grouped={false}
				onPick={pickNothing}
				rows={[rowFor("mvm_coaltown_intermediate")]}
				selectedId=""
			/>
		);
		expect(html).toContain(
			'<small class="ct-list__meta">Coal Town · <span class="ct-list__waves">6 waves</span></small>'
		);
		expect(rule(".ct-list__waves")).toContain("white-space: nowrap;");
	});

	test("the line wraps between whole words instead of ending in an ellipsis", () => {
		const meta = rule(".ct-list__rows .rn-row__name .ct-list__meta");
		expect(meta).toContain("white-space: normal;");
		expect(meta).toContain("text-overflow: clip;");
		expect(meta).toContain("overflow-wrap: normal;");
	});

	test("a map word too wide beside the difficulty moves the difficulty, not the word", () => {
		expect(rule(".ct-list__rows .rn-row__name")).toContain(
			"min-width: min-content;"
		);
		expect(rule(".ct-list__rows .rn-row")).toContain("flex-wrap: wrap;");
		expect(rule(".ct-list__rows .rn-row__value")).toContain(
			"margin-left: auto;"
		);
	});
});
