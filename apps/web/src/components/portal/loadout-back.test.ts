import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Back opens the Loadout as it was left: the class on the class shelf, and
// the class picked over the hats. Both have to live on the history entry
// (useBackState), as a plain state starts over when the page mounts again.

const source = (file: string) =>
	readFileSync(join(import.meta.dir, file), "utf8");

test("the picked class of the Loadout comes back", () => {
	expect(source("loadout-view.tsx")).toMatch(
		/\[selectedClass, setSelectedClass\] = useBackState\b/
	);
});

test("the class filter over the hats comes back, apart for Store and Loadout", () => {
	expect(source("locker-view-state.ts")).toMatch(
		/\[hatFilter, setHatFilter\] = useBackState<HatFilter>\(\s*`\$\{mode\}:/
	);
});
