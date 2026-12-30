import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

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

const line = (state: TfLoadoutState, check: TfLoadoutCheck = "idle") =>
	renderToStaticMarkup(
		<TfLoadoutNote check={check} onRefresh={() => undefined} state={state} />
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
