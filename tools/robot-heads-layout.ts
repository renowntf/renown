// The robot heads where the site shows them, on a desktop (1440 x 900), an
// iPad (820 x 1180) and a phone (390 x 844) screen, light and dark (#271):
// - the Collector's Book's robots: every head, and every locked robot's
//   silhouette, has its drawn pixels in the middle of its plate both ways
//   and clear of the plate's edges;
// - the robot's file the book opens, and a mission's sheet in the contracts:
//   every head's still fills its own box, its drawn pixels in the box's middle.
// The stills themselves (every look framed the same, in the middle):
// apps/web/src/lib/tf-stage-renown/robot-head-view.test.ts.
//
//   bun tools/robot-heads-layout.ts [folder for pictures]
//
// It starts the site (next dev) and the stand-in API (dev-mock-api.ts) by
// itself. LAYOUT_URL=<address> checks a site that already runs instead.
// Needs Chrome (CHROME=<path> when it is not in the usual place).

import { type ChildProcess, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { sleep } from "bun";
import { type Phone, type Screen, startPhone } from "./phone-browser";

const ROOT = resolve(import.meta.dir, "..");
const pictures = process.argv[2] ? resolve(process.argv[2]) : null;
const site = process.env.LAYOUT_URL ?? "http://localhost:3001/";
/** The page holds still this long after it shows what was asked. */
const SETTLE_MS = 2500;
/** How far a head's drawn middle may sit from its frame's, as a share of the
 * frame's side. */
const CENTRE = 0.03;
/** A head on a book plate keeps this share of the plate clear on each side. */
const PLATE_EDGE = 0.03;
/** A head's still fills its box to this many CSS pixels on each side. */
const FILL_PX = 1;

const SCREENS: Record<string, Screen> = {
	desktop: { height: 900, mobile: false, width: 1440 },
	ipad: { height: 1180, mobile: true, width: 820 },
	phone: { height: 844, mobile: true, width: 390 },
};
const SCHEMES = ["light", "dark"] as const;

/** A head as measured in the page: its name, its still's box against the
 * head's own box (px), and its drawn pixels against its frame (shares of the
 * frame's side, the middle's offset and the room on each side). */
interface Measured {
	bottom: number;
	dx: number;
	dy: number;
	fill: number;
	left: number;
	name: string;
	right: number;
	top: number;
}

/** Measures every shown head `scope` finds, but those in `skip`, against
 * the frame `frame` it stands in (its own box when it stands in none). */
function measure(
	scope: string,
	frame: string | null,
	skip: string | null = null
): string {
	return `(async () => {
	const out = [];
	const N = 128;
	const canvas = document.createElement("canvas");
	canvas.width = N;
	canvas.height = N;
	const pen = canvas.getContext("2d", { willReadFrequently: true });
	for (const head of document.querySelectorAll(${JSON.stringify(scope)})) {
		const box = head.parentElement;
		if (box.getClientRects().length === 0) continue;
		if (${JSON.stringify(skip)} && head.closest(${JSON.stringify(skip)})) continue;
		head.loading = "eager";
		await head.decode().catch(() => null);
		const name = box.getAttribute("aria-label") ?? "";
		const at = head.getBoundingClientRect();
		const own = box.getBoundingClientRect();
		const around = (${frame ? `box.closest(${JSON.stringify(frame)})` : "null"} ?? box).getBoundingClientRect();
		pen.clearRect(0, 0, N, N);
		pen.drawImage(head, 0, 0, N, N);
		const alpha = pen.getImageData(0, 0, N, N).data;
		let x0 = N, y0 = N, x1 = -1, y1 = -1;
		for (let y = 0; y < N; y += 1) for (let x = 0; x < N; x += 1) {
			if (alpha[(y * N + x) * 4 + 3] > 24) {
				x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1);
				y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
			}
		}
		if (x1 < 0) { out.push({ name, fill: 0, dx: 1, dy: 1, top: 0, bottom: 0, left: 0, right: 0 }); continue; }
		const side = Math.min(at.width, at.height);
		const ox = at.left + (at.width - side) / 2;
		const oy = at.top + (at.height - side) / 2;
		const l = ox + (x0 / N) * side, r = ox + (x1 / N) * side;
		const t = oy + (y0 / N) * side, b = oy + (y1 / N) * side;
		out.push({
			name,
			fill: Math.max(Math.abs(at.left - own.left), Math.abs(at.top - own.top), Math.abs(at.right - own.right), Math.abs(at.bottom - own.bottom)),
			dx: ((l + r) / 2 - (around.left + around.width / 2)) / around.width,
			dy: ((t + b) / 2 - (around.top + around.height / 2)) / around.height,
			top: (t - around.top) / around.height,
			bottom: (around.bottom - b) / around.height,
			left: (l - around.left) / around.width,
			right: (around.right - r) / around.width,
		});
	}
	return out;
})()`;
}

/** What is wrong with the heads measured, one line each. */
function faults(heads: Measured[], edge: number): string[] {
	const out: string[] = [];
	for (const head of heads) {
		const off = Math.max(Math.abs(head.dx), Math.abs(head.dy));
		const room = Math.min(head.top, head.bottom, head.left, head.right);
		if (head.fill > FILL_PX) {
			out.push(
				`${head.name}: its still is ${head.fill.toFixed(1)}px off its box`
			);
		}
		if (off > CENTRE) {
			out.push(
				`${head.name}: ${(off * 100).toFixed(1)}% off the middle (across ${(head.dx * 100).toFixed(1)}%, down ${(head.dy * 100).toFixed(1)}%)`
			);
		}
		if (room < edge) {
			out.push(`${head.name}: ${(room * 100).toFixed(1)}% from the edge`);
		}
	}
	return out;
}

/** The tab or button whose words match `words`. */
function control(words: string): string {
	return `[...document.querySelectorAll('[role="tab"], button')].find((el) => ${words}.test(el.textContent ?? ""))`;
}

const BOOK_HEAD = ".cb-mount .cb-robot .rhd > img.rhd__head";
const HEAD = ".rhd > img.rhd__head";

/** One screen in one scheme: each place's faults, by name, and how many
 * heads it measured. */
async function check(
	phone: Phone,
	tag: string
): Promise<{ counts: string[]; failed: string[] }> {
	const counts: string[] = [];
	const failed: string[] = [];
	const shot = async (what: string) => {
		if (pictures) {
			await phone.shot(join(pictures, `${tag}-${what}.png`));
		}
	};
	const place = (name: string, heads: Measured[], edge: number) => {
		counts.push(`${name} ${heads.length}`);
		failed.push(...faults(heads, edge).map((line) => `${name}: ${line}`));
	};

	// The Collector's Book, on its robots.
	await phone.open(`${site}items`);
	await phone.until(control("/book/i"), "the Collector's Book's tab");
	await sleep(SETTLE_MS);
	await phone.read(`(${control("/book/i")}).click()`);
	await phone.until(control("/^\\s*enemies/i"), "the book's Enemies chapter");
	await phone.read(`(${control("/^\\s*enemies/i")}).click()`);
	await phone.until(`document.querySelector("${BOOK_HEAD}")`, "the robots");
	await sleep(SETTLE_MS);
	const book = await phone.read<Measured[]>(measure(BOOK_HEAD, ".cb-robot"));
	if (book.length === 0) {
		failed.push("book: no robots");
	}
	place("book", book, PLATE_EDGE);
	await phone.read(
		`document.querySelector(".cb-mount .cb-robot").closest(".cb-grid").scrollIntoView({ block: "start" })`
	);
	await sleep(SETTLE_MS);
	await shot("book");

	// The robot's file, from a robot the merc has met.
	const met = `document.querySelector("button.cb-mount.is-got .cb-robot")`;
	if (await phone.read<boolean>(`Boolean(${met})`)) {
		await phone.read(`${met}.closest("button").click()`);
		await sleep(SETTLE_MS);
		const file = await phone.read<Measured[]>(measure(HEAD, null, ".cb-mount"));
		place("robot file", file, 0);
		await shot("robot-file");
	}

	// A mission's sheet: its wave bar and its bounties, on the first mission
	// of the list whose robots are known.
	await phone.open(`${site}contracts#missions`);
	await phone.until(
		`document.querySelector(".ct-list__item button")`,
		"the missions"
	);
	await phone.read(`(async () => {
		for (const pick of document.querySelectorAll(".ct-list__item button")) {
			if (document.querySelector(".ct-robots ${HEAD}")) return true;
			pick.click();
			await new Promise((done) => setTimeout(done, 400));
		}
		return false;
	})()`);
	await phone.until(
		`document.querySelector(".ct-robots ${HEAD}")`,
		"a mission's robots"
	);
	await sleep(SETTLE_MS);
	const mission = await phone.read<Measured[]>(
		measure(`.ct-robots ${HEAD}`, null)
	);
	if (mission.length === 0) {
		failed.push("mission: no robots");
	}
	place("mission", mission, 0);
	await phone.read(
		`document.querySelector(".ct-robots").scrollIntoView({ block: "start" })`
	);
	await sleep(SETTLE_MS);
	await shot("mission");
	return { counts, failed };
}

function start(command: string[], folder: string, env: object): ChildProcess {
	return spawn(command[0] as string, command.slice(1), {
		cwd: join(ROOT, folder),
		detached: true,
		env: { ...process.env, ...env },
		stdio: ["ignore", "ignore", "inherit"],
	});
}

/** The stand-in API and the site, as a signed-in merc. */
function startSite(): ChildProcess[] {
	return [
		start([process.execPath, "tools/dev-mock-api.ts"], ".", {
			MOCK_SIGNED_IN: "1",
		}),
		start([process.execPath, "run", "dev"], "apps/web", {
			NEXT_PUBLIC_SERVER_URL: "http://localhost:8787",
			NEXT_TELEMETRY_DISABLED: "1",
		}),
	];
}

/** Every screen in every scheme, one browser at a time: how many faults. */
async function checkEvery(): Promise<number> {
	let failed = 0;
	for (const [screen, size] of Object.entries(SCREENS)) {
		for (const scheme of SCHEMES) {
			const tag = `${screen}-${scheme}`;
			// biome-ignore lint/performance/noAwaitInLoops: one browser at a time.
			const phone = await startPhone({ ...size, scheme, still: true });
			try {
				const result = await check(phone, tag);
				failed += result.failed.length;
				console.log(
					`${result.failed.length > 0 ? "FAIL" : "ok  "}  ${tag}: ${result.counts.join(", ")}`
				);
				for (const line of result.failed) {
					console.error(`      ${line}`);
				}
			} catch (error) {
				failed += 1;
				console.error(`FAIL  ${tag}\n      ${String(error)}`);
			} finally {
				phone.close();
			}
		}
	}
	return failed;
}

async function main() {
	const started = process.env.LAYOUT_URL ? [] : startSite();
	let failed = 0;
	try {
		for (let i = 0; i < 120; i += 1) {
			// biome-ignore lint/performance/noAwaitInLoops: polls until the site is up.
			const answer = await fetch(site).catch(() => null);
			if (answer?.ok) {
				break;
			}
			await sleep(1000);
		}
		if (pictures) {
			mkdirSync(pictures, { recursive: true });
		}
		failed = await checkEvery();
	} finally {
		for (const child of started) {
			if (child.pid) {
				// Its own group: next dev has children of its own.
				process.kill(-child.pid, "SIGTERM");
			}
		}
	}
	console.log(
		failed > 0 ? `${failed} faults` : "Every head sits in the middle"
	);
	process.exit(failed > 0 ? 1 : 0);
}

await main();
