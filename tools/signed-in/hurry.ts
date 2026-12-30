// Is a choice kept when a merc leaves at once? On the live site this presses
// one choice, reloads the page in the same moment (or goes to another page),
// and reads the choice again. report.txt has one line for each try.
//
//   gh workflow run signed-in.yml -f check=hurry

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";

import { ask, DESKTOP, openBrowser, openScreen, signIn } from "./browser";
import { SITE, startStack } from "./stack";

const folder = process.argv[2] ?? "signed-in";
const PAGE_MS = 45_000;
const SETTLE_MS = 4000;
const TRIES = 3;

interface Choice {
	/** Shows the box, when it is not on the page yet. */
	open?: (page: Page) => Promise<void>;
	box: string;
	name: string;
	path: string;
}

const CHOICES: Choice[] = [
	// This address opens with the mission picker.
	{
		box: ".bp .pt-switch input",
		name: "Only uncompleted",
		path: "/play/missions",
	},
	{
		box: ".mm-check:has-text('Auto-queue after a run') input",
		name: "Auto-queue after a run",
		open: async (page) => {
			await page.click('[data-testid="ping-limit-line"]', { timeout: PAGE_MS });
		},
		path: "/play",
	},
];

const LEAVES: Record<string, (page: Page) => Promise<unknown>> = {
	"a reload": (page) => page.reload({ timeout: PAGE_MS }),
	"another page": (page) => page.goto(`${SITE}/rules`, { timeout: PAGE_MS }),
};

/** The choice as the page shows it; a page that is open already is read. */
async function read(page: Page, choice: Choice): Promise<boolean> {
	if (new URL(page.url()).pathname !== choice.path) {
		await page.goto(`${SITE}${choice.path}`, { timeout: PAGE_MS });
	}
	await page.waitForTimeout(SETTLE_MS);
	await choice.open?.(page);
	const box = page.locator(choice.box).first();
	await box.waitFor({ state: "attached", timeout: PAGE_MS });
	return await box.isChecked();
}

const stack = await startStack();
const browser = await openBrowser(stack);
const context = await openScreen(browser, DESKTOP, "dark", {
	leaving: true,
});
const page = await signIn(context, stack.merc(1, "Test Merc One"));
await ask(page, "/api/renown/party/create", {});
const lines: string[] = [];
const say = (line: string) => {
	lines.push(line);
	console.log(line);
};
let lost = 0;
for (const choice of CHOICES) {
	for (const [way, leave] of Object.entries(LEAVES)) {
		// biome-ignore lint/performance/noAwaitInLoops: one try at a time.
		let before = await read(page, choice);
		for (let number = 1; number <= TRIES; number += 1) {
			// A press inside the page: no wait between it and the way out.
			await page
				.locator(choice.box)
				.first()
				.evaluate((node) => (node as HTMLInputElement).click());
			await leave(page);
			const after = await read(page, choice);
			const kept = after !== before;
			before = after;
			lost += kept ? 0 : 1;
			say(`${kept ? "KEPT" : "LOST"} "${choice.name}" after ${way}`);
		}
	}
}
await page.screenshot({ path: join(folder, "last.png") });
writeFileSync(join(folder, "report.txt"), `${lines.join("\n")}\n`);
await browser.close();
stack.close();
process.exit(lost > 0 ? 1 : 0);
