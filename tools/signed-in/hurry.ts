// Is a choice kept when a merc leaves at once? On the live site this presses
// one choice, reloads the page in the same moment (or goes to another page),
// and reads the choice again. report.txt has one line for each try, with what
// the page did on its way out, in ms after the press: "hidden" (it was told
// that it goes away) and "sent" (the choice left for the API).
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
	"another page": (page) => page.goto(`${SITE}/support`, { timeout: PAGE_MS }),
};

const NOTES = "renown:hurry";

/** Runs in the page: notes what it does after a press, over a reload too. */
function takeNotes(key: string) {
	const note = (what: string) => {
		const at = Number(sessionStorage.getItem(`${key}:at`));
		if (at > 0) {
			const notes = sessionStorage.getItem(key) ?? "";
			sessionStorage.setItem(key, `${notes} ${what} ${Date.now() - at}`);
		}
	};
	const { fetch: ask } = window;
	window.fetch = (input, init) => {
		if (init?.keepalive) {
			note("sent");
		}
		return ask(input, init);
	};
	document.addEventListener("visibilitychange", () => {
		note(document.visibilityState);
	});
}

/** The notes since the last press. The next page's own are not in them. */
async function readNotes(page: Page): Promise<string> {
	return await page.evaluate((key) => {
		const notes = sessionStorage.getItem(key) ?? "";
		sessionStorage.removeItem(key);
		sessionStorage.removeItem(`${key}:at`);
		return notes.trim() || "nothing";
	}, NOTES);
}

/** The choice as the page shows it; a page that is open already is read. */
async function read(page: Page, choice: Choice): Promise<boolean> {
	if (new URL(page.url()).pathname !== choice.path) {
		await page.goto(`${SITE}${choice.path}`, { timeout: PAGE_MS });
	}
	await page.waitForTimeout(SETTLE_MS);
	const box = page.locator(choice.box).first();
	// The last try may have left it open.
	if ((await box.count()) === 0) {
		await choice.open?.(page);
	}
	await box.waitFor({ state: "attached", timeout: PAGE_MS });
	return await box.isChecked();
}

const stack = await startStack();
const browser = await openBrowser(stack);
const context = await openScreen(browser, DESKTOP, "dark", {
	leaving: true,
});
await context.addInitScript(takeNotes, NOTES);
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
			const pressed = await page
				.locator(choice.box)
				.first()
				.evaluate((node, key) => {
					sessionStorage.setItem(`${key}:at`, String(Date.now()));
					(node as HTMLInputElement).click();
					return (node as HTMLInputElement).checked;
				}, NOTES);
			await leave(page);
			const notes = await readNotes(page);
			const after = await read(page, choice);
			const kept = after !== before;
			lost += kept ? 0 : 1;
			say(
				`${kept ? "KEPT" : "LOST"} "${choice.name}" after ${way} (${before} to ${pressed}, then ${after}; ${notes})`
			);
			before = after;
		}
	}
}
await page.screenshot({ path: join(folder, "last.png") });
writeFileSync(join(folder, "report.txt"), `${lines.join("\n")}\n`);
await browser.close();
stack.close();
process.exit(lost > 0 ? 1 : 0);
