import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The API tells admins when a game server stops fetching the staff list. The
// press on that notification has to open the page with that server's row.
const ALERT = join(import.meta.dir, "../../../server/src/staff-alert.ts");
const LINK = /link: "(\/[a-z/]+)"/;

test("the staff sync notification opens the staff servers page", () => {
	const link = LINK.exec(readFileSync(ALERT, "utf8"))?.[1] ?? "";
	const page = readFileSync(join(import.meta.dir, link, "page.tsx"), "utf8");
	expect(page).toContain("module.AdminStaff");
});
