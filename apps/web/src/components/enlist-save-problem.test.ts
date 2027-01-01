import { beforeAll, expect, test } from "bun:test";

import type { saveProblem as SaveProblem } from "./enlistment";

// What the enlistment page says when a save failed: the address is named only
// when there is one on the form and Renown was reached.

let saveProblem: typeof SaveProblem;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ saveProblem } = await import("./enlistment"));
}, 30_000);

test("a failed save blames the address only when there is one", () => {
	expect(saveProblem(true, "merc@example.com")).toContain("email address");
	expect(saveProblem(true, null)).not.toContain("email");
	expect(saveProblem(false, "merc@example.com")).not.toContain("email");
});
