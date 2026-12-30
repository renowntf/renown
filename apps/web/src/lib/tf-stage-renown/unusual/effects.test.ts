// The export tool (tools/tf-unusuals.py) writes only effects whose operators
// the player knows. Both keep a list of them: this holds the two together,
// so no effect is written that then does not play, and none is left out that
// could.

import { expect, test } from "bun:test";
import { join } from "node:path";

import { CONSTRAINTS, EMITTERS, FORCES } from "./forces";
import { INITIALIZERS } from "./initializers";
import { OPERATOR_NAMES } from "./operators";

const TOOL = join(import.meta.dir, "../../../../../../tools/tf-unusuals.py");

const PLAYER: Record<string, readonly string[]> = {
	constraints: Object.keys(CONSTRAINTS),
	emitters: Object.keys(EMITTERS),
	forces: Object.keys(FORCES),
	initializers: Object.keys(INITIALIZERS),
	operators: OPERATOR_NAMES,
};

const TABLE = /^SUPPORTED = \{\n([\s\S]*?)^\}/m;
const KIND = /"(\w+)": \{([^}]*)\}/g;
const COMMENT = /#.*$/gm;
const NAME = /"([^"]+)"/g;

test("the export tool and the player know the same operators", async () => {
	const table = TABLE.exec(await Bun.file(TOOL).text())?.[1] ?? "";
	const tool = Object.fromEntries(
		[...table.replace(COMMENT, "").matchAll(KIND)].map(
			([, kind = "", names = ""]) => [
				kind,
				[...names.matchAll(NAME)].map(([, name = ""]) => name).sort(),
			]
		)
	);
	expect(tool).toEqual(
		Object.fromEntries(
			Object.entries(PLAYER).map(([kind, names]) => [kind, [...names].sort()])
		)
	);
});
