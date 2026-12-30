// Pictures of live renown.tf pages for a design review (the Site shots
// workflow, .github/workflows/site-shots.yml): each page at each size, the
// whole page after a scroll through it, so lazy parts are in. Signed out,
// public pages only. Writes JPEGs and report.json to SHOT_OUT.
//
// With SHOT_MOCK the signed-in screens: every call to the API goes to the mock
// API of this checkout (tools/dev-mock-api.ts, example mercs only) in place of
// the live one, any other write is dropped, and each picture says TEST DATA.
//
// SHOT_PAGES: paths split by spaces; "+name" at the end of one names its file.
// SHOT_SIZES: "1440x900,820x1180,390x844"; under 1000 wide is a touch screen.
// SHOT_THEMES: "dark" or "light dark".
// SHOT_CLICK: selectors to click after the load, split by ";;"; "hover:" in
// front of one only points at it, "freeze:150:" clicks it and stops the page's
// clock 150 ms later, for a state that is over too soon for a picture. A
// selector that is not on the screen is passed over; "wait:" in front of one
// waits for it (without a click) and fails the picture when it never comes.
// A step waits 8 seconds for its node, then is passed over ("notThere" in the
// report). All sizes share one mock API: a click that saves needs one size.
// SHOT_OPTIONS: no-full (the first screen only), reduced-motion, low-perf,
// returning (a merc was signed in here last: apps/web/src/lib/merc-mark.ts),
// lose-3d (two more pictures: "-lost" after the graphics card took every 3D
// canvas back, "-back" after it gave them back: site-shots-3d.mjs).
// SHOT_MOCK: switches of the mock API, such as "MOCK_PARTY=big"; "on" for none.
// SHOT_ZONE: the time zone of the browser, "UTC" when empty.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { chromium } from "playwright-core";

import { giveBack3d, lose3d, note3d } from "./site-shots-3d.mjs";

const words = (text) => (text ?? "").split(/[\s,]+/).filter(Boolean);
const out = process.env.SHOT_OUT || "shots";
const options = new Set(words(process.env.SHOT_OPTIONS));
const themes = words(process.env.SHOT_THEMES || "dark");
const clicks = (process.env.SHOT_CLICK ?? "")
	.split(";;")
	.map((part) => part.trim())
	.filter(Boolean);
const sizes = words(process.env.SHOT_SIZES || "1440x900,820x1180,390x844").map(
	(part) => {
		const [width, height] = part.split("x").map(Number);
		return { height, width };
	}
);
const pages = words(process.env.SHOT_PAGES || "/").map((part) => {
	const [path, name] = part.split("+");
	const url = new URL(path, "https://renown.tf");
	if (!/^(docs\.)?renown\.tf$/.test(url.hostname) || url.protocol !== "https:") {
		console.error(`"${part}" is not a page on renown.tf`);
		process.exit(64);
	}
	const plain = `${url.hostname === "docs.renown.tf" ? "docs" : ""}${url.pathname}`;
	return {
		name: name || plain.replace(/^\/|\/$/g, "").replace(/[^\w-]+/g, "-") || "home",
		url: url.href,
	};
});
const mocks = words(process.env.SHOT_MOCK);
const FREEZE = /^freeze:(\d+):/;
const MOCK_API = "http://localhost:8787";
/** A page taller than this is cut, so one endless list cannot fill the disk. */
const MAX_HEIGHT = 9000;

mkdirSync(out, { recursive: true });

/** The mock API, signed in as the example merc, until the pictures are done. */
async function startMock() {
	const switches = mocks.filter((part) => /^MOCK_[A-Z_]+=[\w.-]+$/.test(part));
	const mock = spawn(
		"node_modules/.bin/bun",
		[join(process.env.GITHUB_WORKSPACE, "tools/dev-mock-api.ts")],
		{
			env: {
				HOME: process.env.HOME,
				PATH: process.env.PATH,
				...Object.fromEntries(switches.map((part) => part.split("="))),
				MOCK_SIGNED_IN: "1",
			},
			stdio: "inherit",
		}
	);
	for (let tries = 0; tries < 40; tries += 1) {
		try {
			await fetch(MOCK_API);
			return mock;
		} catch {
			await new Promise((resolve) => setTimeout(resolve, 500));
		}
	}
	mock.kill();
	console.error("The mock API did not start");
	process.exit(1);
}

/** Nothing of a mock visit reaches the live API or writes to the live site. */
async function useMock(context) {
	await context.route("**/*", async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		if (url.hostname === "api.renown.tf") {
			const answer = await route
				.fetch({ url: `${MOCK_API}${url.pathname}${url.search}` })
				.catch(() => null);
			// A late answer for a page that is already closed is not an error.
			await (answer ? route.fulfill({ response: answer }) : route.abort()).catch(() => null);
			return;
		}
		await (["GET", "HEAD"].includes(request.method()) ? route.continue() : route.abort());
	});
	await context.routeWebSocket(/.*/, (socket) => socket.close());
}

/** In the page: says that the merc and the numbers are made up. */
function stamp() {
	const node = document.createElement("div");
	node.textContent = "TEST DATA";
	node.style.cssText =
		"position:fixed;left:8px;bottom:72px;z-index:2147483647;padding:4px 10px;background:#ffe600;color:#000;font:700 14px/1.2 sans-serif;pointer-events:none";
	document.documentElement.append(node);
}

/** Before the page's own code: the theme, full 3D, and what moves by itself. */
function setUp({ lowPerf, returning, theme }) {
	try {
		localStorage.setItem("theme", theme);
		localStorage.setItem("renown:low-perf", lowPerf ? "on" : "off");
		if (returning) {
			localStorage.setItem("renown:offline:v2:last-player", "1");
		}
	} catch {
		// A frame without storage.
	}
	window.__shift = [];
	try {
		new PerformanceObserver((list) => {
			for (const entry of list.getEntries()) {
				if (!entry.hadRecentInput) {
					const node = entry.sources?.[0]?.node;
					const named = (at) =>
						(at?.className?.toString?.() || at?.nodeName || "gone").slice(0, 60);
					const box = (rect) =>
						[rect.x, rect.y, rect.width, rect.height].map(Math.round).join(" ");
					window.__shift.push({
						at: Math.round(entry.startTime),
						by: Math.round(entry.value * 1000) / 1000,
						// Each block that moved: x, y, width and height, before > after.
						moved: (entry.sources ?? []).map(
							(from) =>
								`${named(from.node)}: ${box(from.previousRect)} > ${box(from.currentRect)}`
						),
						what: (node?.className?.toString?.() ?? node?.nodeName ?? "").slice(0, 90),
					});
				}
			}
		}).observe({ buffered: true, type: "layout-shift" });
	} catch {
		// Not a browser that measures it.
	}
}

/** In the page: what a reviewer would miss in a picture. */
function look() {
	const wide = document.documentElement.clientWidth;
	const label = (node) =>
		`${node.tagName.toLowerCase()} "${(node.getAttribute("aria-label") || node.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40)}"`;
	const shown = (node) => {
		const box = node.getBoundingClientRect();
		return box.width > 1 && box.height > 1 && node.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false;
	};
	const small = [];
	const unnamed = [];
	for (const node of document.querySelectorAll("a[href],button,input,select,[role=button],[role=tab]")) {
		if (!shown(node)) {
			continue;
		}
		const box = node.getBoundingClientRect();
		const inText = getComputedStyle(node).display === "inline";
		if (!inText && (box.height < 32 || box.width < 32)) {
			small.push(`${label(node)} ${Math.round(box.width)}x${Math.round(box.height)}`);
		}
		if (node.matches("a,button") && !(node.textContent || "").trim() && !node.getAttribute("aria-label") && !node.querySelector("img[alt]:not([alt='']),svg title,[aria-label]")) {
			unnamed.push(node.outerHTML.slice(0, 120));
		}
	}
	const tiny = new Map();
	const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
	while (walk.nextNode()) {
		const text = walk.currentNode.textContent.trim();
		const parent = walk.currentNode.parentElement;
		if (text.length > 1 && parent && shown(parent)) {
			const px = Number.parseFloat(getComputedStyle(parent).fontSize);
			if (px < 12) {
				tiny.set(`${px}px "${text.slice(0, 40)}"`, true);
			}
		}
	}
	return {
		brokenImages: [...document.images].filter((image) => image.complete && image.naturalWidth === 0 && image.src).map((image) => image.src.slice(0, 160)),
		canvases: [...document.querySelectorAll("canvas")].map((node) => `${node.clientWidth}x${node.clientHeight}`),
		headings: [...document.querySelectorAll("h1,h2")].filter(shown).map((node) => `${node.tagName} ${node.textContent.trim().slice(0, 60)}`),
		height: document.documentElement.scrollHeight,
		shift: window.__shift ?? [],
		sideways: document.documentElement.scrollWidth - wide,
		small: small.slice(0, 25),
		tiny: [...tiny.keys()].slice(0, 25),
		title: document.title,
		unnamed: unnamed.slice(0, 10),
	};
}

/** In the page: clicks a node that a merc could click too, and says so with
 * "". A node that is switched off, off the screen or under something else is
 * not clicked: the answer is why. */
function clickInPage(node) {
	const target = node.closest("a, button, [role=button], [role=tab]") ?? node;
	if (target.matches(":disabled, [aria-disabled=true]") || target.closest("[inert]")) {
		return "it is switched off";
	}
	target.scrollIntoView({ behavior: "instant", block: "center", inline: "center" });
	const box = target.getBoundingClientRect();
	const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
	if (!top) {
		return "it is off the screen";
	}
	if (!target.contains(top)) {
		return `<${top.nodeName.toLowerCase()} class="${top.getAttribute("class") ?? ""}"> lies over it`;
	}
	target.click();
	return "";
}

/** A real click. A runner draws the 3D scenes in software, so a busy page may
 * never sit still long enough for one: then the page clicks the node itself,
 * but only where a merc's own click would reach it, and the report says so. */
async function click(node, step, name, row) {
	try {
		await node.click({ timeout: 8000 });
	} catch (error) {
		// "click action done": it was clicked, and only what came after was slow.
		if (error.name !== "TimeoutError" || error.message.includes("click action done")) {
			throw error;
		}
		const blocked = await node.evaluate(clickInPage, undefined, { timeout: 8000 });
		if (blocked) {
			throw new Error(`Nobody can click "${step}": ${blocked}`, { cause: error });
		}
		row.clickedInPage = [...(row.clickedInPage ?? []), step];
		console.warn(`${name}: a real click on "${step}" timed out, so the page clicked it itself`);
	}
}

/** In the page: whether a picture on the screen is still on its way, or a
 * merc's stage still shows the outline that stands in for the model. A squad
 * (squad-lineup.tsx) draws all its mercs on one canvas and marks each; before
 * that it says that it waits, with outlines only. */
function stillLoading() {
	const onScreen = (node) => {
		const box = node.getBoundingClientRect();
		return (
			box.width > 1 &&
			box.height > 1 &&
			box.bottom > 0 &&
			box.top < window.innerHeight &&
			box.right > 0 &&
			box.left < window.innerWidth
		);
	};
	const late = [...document.images].filter((image) => !image.complete && onScreen(image));
	const stages = [...document.querySelectorAll(".is-loading > canvas")].filter(onScreen);
	const squad = [...document.querySelectorAll(".sq-fig[data-drawn=false]")].filter(
		(merc) => merc.closest(".sq")?.querySelector(".sq__canvas") && onScreen(merc)
	);
	const waiting = [...document.querySelectorAll(".sq[data-mode=wait]")].filter(onScreen);
	return late.length + stages.length + squad.length + waiting.length;
}

/** Waits until the screen has its pictures and its mercs, 75 seconds at most
 * (a full squad is drawn by the processor here);
 * the report says how many were still missing then. */
async function settle(page, row) {
	const until = Date.now() + 75_000;
	let left = await page.evaluate(stillLoading);
	while (left > 0 && Date.now() < until) {
		await page.waitForTimeout(500);
		left = await page.evaluate(stillLoading);
	}
	if (left > 0) {
		row.stillLoading = left;
	}
	// One more beat for what fades in once it is loaded.
	await page.waitForTimeout(800);
}

async function scrollThrough(page) {
	const height = await page.evaluate(() => document.documentElement.scrollHeight);
	const step = page.viewportSize().height * 0.8;
	for (let top = 0; top < Math.min(height, MAX_HEIGHT); top += step) {
		await page.evaluate((y) => window.scrollTo({ behavior: "instant", top: y }), top);
		await page.waitForTimeout(350);
	}
	await page.evaluate(() => window.scrollTo({ behavior: "instant", top: 0 }));
	await page.waitForTimeout(1200);
}

const report = [];

async function shoot(browser, target, size, theme) {
	const name = `${target.name}-${size.width}-${theme}`;
	const touch = size.width < 1000;
	const context = await browser.newContext({
		colorScheme: theme,
		deviceScaleFactor: size.width < 600 ? 2 : 1,
		hasTouch: touch,
		isMobile: touch,
		reducedMotion: options.has("reduced-motion") ? "reduce" : "no-preference",
		timezoneId: process.env.SHOT_ZONE || "UTC",
		viewport: size,
	});
	await context.addInitScript(setUp, {
		lowPerf: options.has("low-perf"),
		returning: options.has("returning"),
		theme,
	});
	if (options.has("lose-3d")) {
		await context.addInitScript(note3d);
	}
	if (mocks.length > 0) {
		await useMock(context);
	}
	const page = await context.newPage();
	if (clicks.some((step) => FREEZE.test(step))) {
		await page.clock.install();
	}
	const errors = [];
	const failed = [];
	let bytes = 0;
	page.on("pageerror", (error) => errors.push(String(error).slice(0, 240)));
	page.on("console", (message) => {
		if (message.type() === "error") {
			errors.push(message.text().slice(0, 240));
		}
	});
	page.on("response", (response) => {
		bytes += Number(response.headers()["content-length"] ?? 0);
		if (response.status() >= 400) {
			failed.push(`${response.status()} ${response.url().slice(0, 160)}`);
		}
	});
	const row = { name, url: target.url };
	try {
		const answer = await page.goto(target.url, { timeout: 45_000, waitUntil: "load" });
		row.status = answer?.status();
		await page.waitForTimeout(6000);
		for (const step of clicks) {
			if (step.startsWith("wait:")) {
				await page.locator(step.slice(5)).first().waitFor({ state: "visible", timeout: 45_000 });
				continue;
			}
			const hover = step.startsWith("hover:");
			const [freeze, after] = FREEZE.exec(step) ?? [];
			const node = page.locator(step.slice(hover ? 6 : (freeze?.length ?? 0))).first();
			// A slow page draws a button late. One that never comes (a phone's button
			// on a wide screen) is passed over, and the report names it.
			const there = await node.waitFor({ state: "visible", timeout: 8000 }).then(
				() => true,
				() => false
			);
			if (!there) {
				row.notThere = [...(row.notThere ?? []), step];
			}
			if (freeze && there) {
				await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
				const blocked = await node.evaluate(clickInPage);
				if (blocked) {
					throw new Error(`Nobody can click "${step}": ${blocked}`);
				}
				await page.clock.runFor(Number(after));
				// The styles still move in real time.
				await page.waitForTimeout(1200);
				// What the picture should show, for a state that did not come.
				row.frozen = await node.evaluate((found) => {
					const { ariaBusy, className, dataset } = found.closest("a, button") ?? found;
					return { ariaBusy, className, data: { ...dataset }, now: Date.now() };
				});
			} else if (there) {
				await (hover ? node.hover({ timeout: 8000 }) : click(node, step, name, row));
				await page.waitForTimeout(2500);
			}
		}
		row.landed = page.url();
		// A stopped clock is stopped for a state that must not go on.
		if (!row.frozen) {
			await settle(page, row);
		}
		if (mocks.length > 0) {
			await page.evaluate(stamp);
		}
		await page.screenshot({ path: join(out, `${name}.jpg`), quality: 82, timeout: 60_000, type: "jpeg" });
		if (options.has("lose-3d")) {
			row.lost3d = await page.evaluate(lose3d);
			await page.waitForTimeout(3000);
			await page.screenshot({ path: join(out, `${name}-lost.jpg`), quality: 82, timeout: 60_000, type: "jpeg" });
			row.back3d = await page.evaluate(giveBack3d);
			await page.waitForTimeout(9000);
			await settle(page, row);
			await page.screenshot({ path: join(out, `${name}-back.jpg`), quality: 82, timeout: 60_000, type: "jpeg" });
		}
		if (!options.has("no-full")) {
			await scrollThrough(page);
			const height = await page.evaluate(() => document.documentElement.scrollHeight);
			if (height > size.height + 40) {
				await page.screenshot({
					clip: { height: Math.min(height, MAX_HEIGHT), width: size.width, x: 0, y: 0 },
					fullPage: true,
					path: join(out, `${name}-full.jpg`),
					quality: 78,
					timeout: 90_000,
					type: "jpeg",
				});
			}
		}
		Object.assign(row, await page.evaluate(look));
	} catch (error) {
		row.failure = String(error).slice(0, 300);
	}
	row.kilobytes = Math.round(bytes / 1024);
	row.errors = [...new Set(errors)].slice(0, 12);
	row.failed = [...new Set(failed)].slice(0, 12);
	report.push(row);
	console.log(`${name}: ${row.failure ?? `${row.status}, ${row.height}px tall, ${row.sideways}px sideways, ${row.errors.length} errors`}`);
	await context.close();
}

const mock = mocks.length > 0 ? await startMock() : null;
const browser = await chromium.launch({
	args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
const jobs = pages.flatMap((target) =>
	sizes.flatMap((size) => themes.map((theme) => [target, size, theme]))
);
// Two at a time: 3D is drawn by the processor here.
const worker = async () => {
	for (let job = jobs.shift(); job; job = jobs.shift()) {
		await shoot(browser, ...job);
	}
};
await Promise.all([worker(), worker()]);
await browser.close();
mock?.kill();
writeFileSync(join(out, "report.json"), `${JSON.stringify(report, null, 1)}\n`);
