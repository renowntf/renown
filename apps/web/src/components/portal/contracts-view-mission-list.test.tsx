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
// line, and "Ctrl+Alt+Destruction" broke inside a word ("CTRL+ALT+DESTRUC" /
// "TION") because the name could break anywhere. The list's own rules let
// text wrap only between whole words or after a plus, keep the wave count
// together, and keep the name column as wide as its longest part, so the
// difficulty drops below instead of a word being cut or broken.

let MissionList: typeof MissionListType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ MissionList } = await import("./contracts-view-mission-list"));
}, 30_000);

const CSS = readFileSync(
	join(import.meta.dir, "../../styles/contracts.css"),
	"utf8"
).replace(/\/\*[\s\S]*?\*\//g, "");

/** Declarations of every rule whose selector list holds this selector. */
function rule(selector: string): string {
	return [...CSS.matchAll(/([^{}]+)\{([^}]*)\}/g)]
		.filter(([, selectors]) =>
			(selectors ?? "").split(",").some((one) => one.trim() === selector)
		)
		.map(([, , body]) => body)
		.join("\n");
}

// The list only needs a pick handler; these tests never click a row.
const pickNothing = () => undefined;

function rowFor(id: string, mapLabel: string): MissionRow {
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
		mapLabel,
		progress: 0,
		rotation: false,
	};
}

function listOf(row: MissionRow): string {
	return renderToStaticMarkup(
		<MissionList
			grouped={false}
			onPick={pickNothing}
			rows={[row]}
			selectedId=""
		/>
	);
}

describe("Contracts mission list, map and wave line", () => {
	test("the wave count is its own unbroken part of the line", () => {
		const html = listOf(rowFor("mvm_coaltown_intermediate", "Coal Town"));
		expect(html).toContain(
			'<small class="ct-list__meta">Coal Town · <span class="ct-list__waves">6 waves</span></small>'
		);
		expect(rule(".ct-list__waves")).toContain("white-space: nowrap;");
	});

	test("the line wraps between whole words instead of ending in an ellipsis", () => {
		const meta = rule(".ct-list__rows .rn-row__name .ct-list__meta");
		expect(meta).toContain("white-space: normal;");
		expect(meta).toContain("text-overflow: clip;");
		// It keeps the name's overflow-wrap (normal), so no map word breaks.
		expect(meta).not.toContain("anywhere");
		expect(meta).not.toContain("break-word");
		expect(meta).not.toContain("word-break");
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

describe("Contracts mission list, mission name", () => {
	test("a name with no spaces may break after each plus", () => {
		const html = listOf(rowFor("mvm_coaltown_advanced", "Coal Town"));
		expect(html).toContain(
			'<span class="rn-row__name"><span>Ctrl+</span><span><wbr/>Alt+</span><span><wbr/>Destruction</span><small'
		);
	});

	test("the name never breaks inside a word", () => {
		const name = rule(".ct-list__rows .rn-row__name");
		expect(name).toContain("overflow-wrap: normal;");
		expect(name).not.toContain("anywhere");
		expect(name).not.toContain("word-break");
	});
});
