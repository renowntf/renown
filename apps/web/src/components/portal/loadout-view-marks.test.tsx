import { expect, test } from "bun:test";
import type { TfClassId } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import { agoText } from "./loadout-parts";
import { TfLoadoutNote } from "./loadout-view-marks";
import type { TfLoadoutCheck, TfLoadoutState } from "./use-tf-loadout";

// The line under the merc: whose loadout it wears, and the way to read it
// again, also when a read went wrong.

const READY: TfLoadoutState = {
	kind: "ready",
	lastRun: null,
	loadout: {
		classes: {},
		fetchedAt: new Date().toISOString(),
		private: false,
	},
	source: "steam",
};

const line = (
	state: TfLoadoutState,
	check: TfLoadoutCheck = "idle",
	classId: TfClassId = "soldier"
) =>
	renderToStaticMarkup(
		<TfLoadoutNote
			check={check}
			classId={classId}
			onRefresh={() => undefined}
			state={state}
		/>
	);

test("a loadout that did not load can be read again", () => {
	const missing = line({ kind: "missing" });
	expect(missing).toContain("wears stock");
	expect(missing).toContain("Try again");
});

test("a failed refresh says that the loadout is the one from before", () => {
	expect(line(READY)).toContain("From Steam");
	expect(line(READY, "reading")).toContain("Reading your TF2 loadout");
	const failed = line(READY, "failed");
	expect(failed).toContain("the one from before");
	expect(failed).toContain("Try again");
});

test("a class seen in game after the Steam read says so, with its own age", () => {
	const ago = (hours: number) =>
		new Date(Date.now() - hours * 3_600_000).toISOString();
	const state: TfLoadoutState = {
		...READY,
		loadout: { classes: {}, fetchedAt: ago(6), private: false },
		seenInGame: { soldier: ago(1) },
	};
	const soldier = line(state);
	expect(soldier).toContain("Seen in game");
	expect(soldier).toContain(agoText(ago(1)));
	const heavy = line(state, "idle", "heavy");
	expect(heavy).toContain("From Steam");
	expect(heavy).toContain(agoText(ago(6)));
});
