// Draws a map's still from its own 3D scene, for a map whose Workshop page
// and TF2 Wiki page have no clean screenshot (tools/map-stills.json says
// "render"). The still is then the very view the lobby's live map opens on,
// so the crossfade from still to scene is seamless.
//
// It opens the lobby of a running development site with ?lobbyMap=<map>
// (map-backdrop.tsx, development only) in headless Chrome at 2560x1440,
// hides everything but the map's canvas, waits for the first frame and
// writes the frame to apps/web/public/assets/maps/stills/<map>.webp.
// With --phone it draws the map's phone still instead: 1290x2796 from the
// spot in PHONE_STILL_SPOTS, to stills/phone/<map>.webp (phone-stills.ts).
//
//   bun run dev:web                      (or next dev on another port)
//   bun tools/map-stills-render.ts [--phone] <map> [...]
//   bun tools/map-stills.ts <map> [...]  (writes the list of stills)
//
// STILLS_WEB sets the site (default http://localhost:3001), CHROME the
// browser. The site needs its API (or tools/dev-mock-api.ts) for the lobby
// to draw. Chrome is closed on exit and after STOP_AFTER_MS at most.

import { spawn } from "node:child_process";
import { mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
	PHONE_STILL_HEIGHT,
	PHONE_STILL_SPOTS,
	PHONE_STILL_WIDTH,
} from "../apps/web/src/components/lobby/phone-stills";

const phone = process.argv.includes("--phone");
const WIDTH = phone ? PHONE_STILL_WIDTH : 2560;
const HEIGHT = phone ? PHONE_STILL_HEIGHT : 1440;
const QUALITY = 86;
/** How long one map may take to load and draw in a software renderer. */
const MAP_WAIT_MS = 240_000;
const STOP_AFTER_MS = 20 * 60_000;

const root = resolve(import.meta.dir, "..");
const outDir = join(
	root,
	"apps/web/public/assets/maps/stills",
	phone ? "phone" : ""
);
const TRAILING_SLASH = /\/$/;
const site = (process.env.STILLS_WEB ?? "http://localhost:3001").replace(
	TRAILING_SLASH,
	""
);
const chromePath =
	process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";

/** Everything but the live map is hidden, and the map fills the window. */
const ONLY_THE_MAP = `
body * { visibility: hidden !important; }
.lb__backdrop, .lb__backdrop .lb__map { visibility: visible !important; }
.lb__backdrop { position: fixed !important; inset: 0 !important; z-index: 2147483647 !important; animation: none !important; }
.lb__backdrop::after, .lb__backdrop img { display: none !important; }
.lb__map { transition: none !important; }
`;

interface SharpPipeline {
	resize: (options: {
		width: number;
		withoutEnlargement: boolean;
	}) => SharpPipeline;
	toBuffer: () => Promise<Buffer>;
	webp: (options: { effort: number; quality: number }) => SharpPipeline;
}
const sharp = createRequire(
	join(realpathSync(join(root, "apps/web/node_modules/next")), "package.json")
)("sharp") as (input: Buffer) => SharpPipeline;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

const maps = process.argv.slice(2).filter((arg) => arg !== "--phone");
if (maps.length === 0) {
	console.error(
		"Name the maps: bun tools/map-stills-render.ts [--phone] <map> [...]"
	);
	process.exit(1);
}

const port = 9200 + Math.floor(Math.random() * 500);
const profile = join(tmpdir(), `renown-map-stills-${port}`);
const chrome = spawn(
	chromePath,
	[
		"--headless=new",
		`--remote-debugging-port=${port}`,
		`--user-data-dir=${profile}`,
		"--no-first-run",
		"--no-default-browser-check",
		"--use-angle=swiftshader",
		"--enable-unsafe-swiftshader",
		"--hide-scrollbars",
		"--mute-audio",
		"about:blank",
	],
	{ stdio: "ignore" }
);
/** Closes Chrome, waits for it to let go of its profile and removes it. */
async function closeChrome(): Promise<void> {
	const exited = new Promise((done) => chrome.once("exit", done));
	chrome.kill();
	await Promise.race([exited, sleep(10_000)]);
	rmSync(profile, {
		force: true,
		maxRetries: 10,
		recursive: true,
		retryDelay: 300,
	});
}
// However the tool ends, Chrome does not outlive it.
process.on("exit", () => chrome.kill());
const stopTimer = setTimeout(async () => {
	console.error("map-stills-render: out of time, Chrome closed");
	await closeChrome();
	process.exit(2);
}, STOP_AFTER_MS);

/** How long Chrome may take to open its first page on a busy machine. */
const CHROME_START_MS = 40_000;

async function pageSocket(): Promise<string> {
	for (let attempt = 0; attempt < CHROME_START_MS / 200; attempt += 1) {
		try {
			// biome-ignore lint/performance/noAwaitInLoops: polls until Chrome is up.
			const targets = (await (
				await fetch(`http://127.0.0.1:${port}/json/list`)
			).json()) as { type: string; webSocketDebuggerUrl: string }[];
			const page = targets.find((target) => target.type === "page");
			if (page) {
				return page.webSocketDebuggerUrl;
			}
		} catch {
			// Chrome is still starting.
		}
		await sleep(200);
	}
	throw new Error("Chrome opened no page");
}

const socket = new WebSocket(await pageSocket());
await new Promise((done) =>
	socket.addEventListener("open", done, { once: true })
);
let lastId = 0;
const answers = new Map<
	number,
	(message: { error?: unknown; result?: Record<string, unknown> }) => void
>();
socket.addEventListener("message", (event) => {
	const message = JSON.parse(String(event.data));
	const answer = answers.get(message.id);
	if (typeof answer === "function") {
		answers.delete(message.id);
		answer(message);
	}
});
async function send(
	method: string,
	params: object = {}
): Promise<Record<string, unknown>> {
	lastId += 1;
	const id = lastId;
	socket.send(JSON.stringify({ id, method, params }));
	const message = await new Promise<{
		error?: unknown;
		result?: Record<string, unknown>;
	}>((done) => answers.set(id, done));
	if (message.error) {
		throw new Error(`${method}: ${JSON.stringify(message.error)}`);
	}
	return message.result ?? {};
}
async function evaluate(expression: string): Promise<unknown> {
	const { result } = (await send("Runtime.evaluate", {
		awaitPromise: true,
		expression,
		returnByValue: true,
	})) as { result?: { value?: unknown } };
	return result?.value;
}

/** The map's canvas state: "on" once drawn, "failed", or still loading. */
const STATE = `(() => {
	if (!document.getElementById("map-stills-only")) {
		const style = document.createElement("style");
		style.id = "map-stills-only";
		style.textContent = ${JSON.stringify(ONLY_THE_MAP)};
		document.head.append(style);
	}
	const map = document.querySelector(".lb__map");
	return map ? map.dataset.state + ":" + (map.dataset.visible ?? "") : "none";
})()`;

async function render(mapId: string): Promise<void> {
	const spot = phone ? PHONE_STILL_SPOTS[mapId] : undefined;
	if (phone && spot === undefined) {
		throw new Error(`${mapId}: no spot in PHONE_STILL_SPOTS`);
	}
	const shot = spot === undefined ? "" : `&lobbyShot=${spot}`;
	await send("Page.navigate", {
		url: `${site}/?lobbyMap=${encodeURIComponent(mapId)}${shot}`,
	});
	const until = Date.now() + MAP_WAIT_MS;
	let state = "none";
	while (Date.now() < until) {
		// biome-ignore lint/performance/noAwaitInLoops: polls until the map draws.
		await sleep(1000);
		state = String(await evaluate(STATE));
		if (state === "on:true" || state.startsWith("failed")) {
			break;
		}
	}
	if (state !== "on:true") {
		throw new Error(`${mapId}: the live map did not draw (${state})`);
	}
	// The scene redraws on resize every half second; let it settle.
	await sleep(3000);
	const { data } = (await send("Page.captureScreenshot", {
		format: "png",
	})) as { data: string };
	const still = await sharp(Buffer.from(data, "base64"))
		.resize({ width: WIDTH, withoutEnlargement: true })
		.webp({ effort: 6, quality: QUALITY })
		.toBuffer();
	writeFileSync(join(outDir, `${mapId}.webp`), still);
	console.log(`${mapId}: rendered, ${still.length} bytes`);
}

await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", {
	deviceScaleFactor: 1,
	height: HEIGHT,
	mobile: false,
	width: WIDTH,
});
mkdirSync(outDir, { recursive: true });
let failed = false;
for (const mapId of maps) {
	try {
		// biome-ignore lint/performance/noAwaitInLoops: one map at a time in one tab.
		await render(mapId);
	} catch (error) {
		failed = true;
		console.error(String(error));
	}
}
clearTimeout(stopTimer);
socket.close();
await closeChrome();
process.exit(failed ? 1 : 0);
