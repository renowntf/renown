// What the mission editor shows and what the .pop file has: an emptied number
// box, more than one Tank at once, a name with accents, a second window on the
// same mission, sizes for a thumb, and a new mission that never got to the
// API. On a desktop, a tablet and a phone, on the live site; report.txt has a
// line for each.
//
//   gh workflow run signed-in.yml -f check=workshop-file

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";

import {
	ask,
	DESKTOP,
	openBrowser,
	openScreen,
	PHONE,
	type Screen,
	signIn,
	TABLET,
} from "./browser";
import { spoil, spoiler } from "./spoil";
import { type Merc, SITE, startStack } from "./stack";

const folder = process.argv[2] ?? "signed-in";
const PAGE_MS = 30_000;
const SETTLE_MS = 3000;
const MAKER = "/api/renown/mission-maker";
const MAX_ACTIVE = /MaxActive\s+"?(\d+)/;

const lines: string[] = [];
let failed = 0;
function check(ok: boolean, line: string) {
	const text = `${ok ? "ok" : "FAILED"}: ${line}`;
	lines.push(text);
	console.log(text);
	failed += ok ? 0 : 1;
}

const stack = await startStack();
const browser = await openBrowser(stack);

const nameBox = (page: Page) => page.getByPlaceholder("Such as Decoy Disaster");
const numberBox = (page: Page, name: string) =>
	page.getByRole("spinbutton", { exact: true, name });

/** Presses Download .pop; the file, or null when the page gives none. */
async function downloaded(page: Page) {
	const [file] = await Promise.all([
		page.waitForEvent("download", { timeout: 8000 }).catch(() => null),
		page.getByRole("button", { name: "Download .pop" }).click(),
	]);
	return file
		? {
				name: file.suggestedFilename(),
				text: readFileSync(await file.path(), "utf8"),
			}
		: null;
}

async function making(where: string, size: Screen, merc: Merc) {
	const context = await openScreen(browser, size);
	context.setDefaultTimeout(PAGE_MS);
	await context.addInitScript(spoiler, 0);
	const page = await signIn(context, merc);
	const picture = (label: string) =>
		page.screenshot({ path: join(folder, `${where}-${label}.png`) });
	const open = async () => {
		await page.goto(`${SITE}/workshop`, { timeout: PAGE_MS });
		await page.getByRole("button", { name: "Make a mission" }).click();
		await nameBox(page).waitFor();
		return page.url().split("/").at(-1) ?? "";
	};

	// A number box emptied key by key, and left.
	const id = await open();
	await nameBox(page).fill("Décoy Größe");
	const credits = numberBox(page, "Credits to start with");
	const had = await credits.inputValue();
	await credits.click();
	await page.keyboard.press("End");
	for (const _ of had) {
		await page.keyboard.press("Backspace");
	}
	await nameBox(page).click();
	const left = await credits.inputValue();
	await picture("1-emptied");
	check(left === had, `${where}: ${had} credits emptied and left says ${left}`);

	// Fields a phone does not zoom in on, and links a thumb can hit.
	if (size.width < 1000) {
		const letters = await nameBox(page).evaluate(
			(box) => Number.parseFloat(getComputedStyle(box).fontSize)
		);
		const link = page.getByRole("button", { exact: true, name: "Copy" });
		const tall = (await link.first().boundingBox())?.height ?? 0;
		check(
			letters >= 16 && tall >= 40,
			`${where}: the name's letters are ${letters}px, and Copy is ${tall}px tall`
		);
	}

	// Two Tanks at once, in the editor and in the file.
	await page.getByRole("button", { name: "Change robot" }).first().click();
	const sheet = page.locator(".ws-pick");
	await sheet.getByRole("button", { exact: true, name: "Tank" }).click();
	await sheet.locator(".ws-pick__robot").first().click();
	await numberBox(page, "Tanks").fill("2");
	const together = numberBox(page, "On the map at once");
	const offered = (await together.count()) > 0;
	if (offered) {
		await together.fill("2");
	}
	await together
		.or(numberBox(page, "Tanks"))
		.first()
		.scrollIntoViewIfNeeded();
	await picture("2-tanks");
	const file = await downloaded(page);
	const active = file?.text.match(MAX_ACTIVE)?.[1];
	check(
		offered && active === "2",
		`${where}: a squad of 2 Tanks ${offered ? "has" : "has no"} "On the map at once", and the file has MaxActive ${active}`
	);
	check(
		file?.name === "mvm_decoy_decoy_grosse.pop",
		`${where}: "Décoy Größe" is saved as ${file?.name}`
	);

	// A second window beside this one changes the mission.
	await page.waitForTimeout(SETTLE_MS);
	const saved = await ask<{ mission: object; revision: number }>(
		page,
		`${MAKER}/${id}`
	);
	await page.evaluate(
		async ({ body, url }) => {
			await fetch(url, {
				body,
				credentials: "include",
				headers: { "content-type": "application/json" },
				method: "PUT",
			});
		},
		{
			body: JSON.stringify({
				mission: { ...saved.mission, title: "From the other window" },
				revision: saved.revision,
			}),
			url: new URL(`${MAKER}/${id}`, "https://api.renown.tf").href,
		}
	);
	const shown = await nameBox(page).inputValue();
	const other = await downloaded(page);
	await picture("3-two-windows");
	const inFile = other?.text.split("\n")[0] ?? "no file";
	check(
		other === null || inFile.includes(shown),
		`${where}: the editor showed "${shown}" and the file begins with "${inFile}"; the editor shows "${await nameBox(page).inputValue()}" after it`
	);

	// A new mission that never gets to the API, and then the list.
	const lost = await open();
	await spoil(page, `${MAKER}/${lost}`, "fail");
	await nameBox(page).fill("Made offline");
	await page.waitForTimeout(SETTLE_MS);
	await page.getByRole("link", { name: "All your missions" }).click();
	await page.getByRole("button", { name: "Make a mission" }).waitFor();
	await spoil(page, "", null);
	const row = page.locator(".ws-row").filter({ hasText: "Made offline" });
	const listed = (await row.count()) > 0;
	await picture("4-list");
	if (listed) {
		await row.click();
		await nameBox(page).waitFor();
		await page.waitForTimeout(SETTLE_MS);
	}
	const kept = await ask<{ mission: { title: string } }>(
		page,
		`${MAKER}/${lost}`
	).catch(() => null);
	check(
		listed && kept?.mission.title === "Made offline",
		`${where}: a new mission left unsaved is ${listed ? "" : "not "}in the list, and the API has ${kept ? `"${kept.mission.title}"` : "nothing"} after opening it`
	);
	await context.close();
}

const visits = await Promise.allSettled([
	making("desktop", DESKTOP, stack.merc(1, "Test Merc 1")),
	making("tablet", TABLET, stack.merc(2, "Test Merc 2")),
	making("phone", PHONE, stack.merc(3, "Test Merc 3")),
]);
for (const { reason, status } of visits as PromiseRejectedResult[]) {
	if (status === "rejected") {
		check(false, `the check broke off: ${reason}`);
	}
}
writeFileSync(join(folder, "report.txt"), `${lines.join("\n")}\n`);
await browser.close();
stack.close();
process.exit(failed === 0 ? 0 : 1);
