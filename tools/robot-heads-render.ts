// Draws the stills of every robot's head (packages/game-data
// robot-head-stills.ts): the robot's own 3D head in BLU with the cosmetics
// its popfile template gives it, from the same models, light and stage the
// robot files use, framed like titan.tf's bounty heads. Our own renders of
// TF2's models.
//
//   CHROME=<chrome> bun tools/robot-heads-render.ts [<look> ...]
//
// Writes apps/web/public/assets/renown/robots/heads/<look>.webp and
// heads/large/<look>.webp. Needs TF2's files in place (tools/tf-assets
// fetch.sh). It fails when a model or a texture is missing, so a head is
// never drawn without something the robot wears. After it, record the stills
// with tools/tf-assets/pack.sh.

import { spawn } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

import {
	ROBOT_HEAD_STILL_PX,
	type RobotHeadStillSize,
	robotHeadLooks,
	robotHeadStillUrl,
	robotPreview,
} from "../packages/game-data/src/index";
import type { HeadJob } from "./robot-heads-page";

const root = resolve(import.meta.dir, "..");
const publicDir = join(root, "apps/web/public");
const QUALITY = 88;
/** All heads, on a machine that draws WebGL in software. */
const STOP_AFTER_MS = 30 * 60_000;

interface SharpPipeline {
	resize: (width: number, height: number) => SharpPipeline;
	toFile: (path: string) => Promise<{ size: number }>;
	webp: (options: { effort: number; quality: number }) => SharpPipeline;
}
const sharp = createRequire(
	join(realpathSync(join(root, "apps/web/node_modules/next")), "package.json")
)("sharp") as (input: Buffer) => SharpPipeline;

const only = new Set(process.argv.slice(2));
const jobs: HeadJob[] = [...robotHeadLooks()]
	.filter(([look]) => only.size === 0 || only.has(look))
	.map(([look, loadout]) => ({
		look,
		preview: loadout ? robotPreview(loadout) : null,
	}));
if (jobs.length === 0) {
	console.error(`No such head. Heads: ${[...robotHeadLooks().keys()].join(" ")}`);
	process.exit(1);
}

const bundle = await Bun.build({
	entrypoints: [join(import.meta.dir, "robot-heads-page.ts")],
	target: "browser",
	tsconfig: join(root, "apps/web/tsconfig.json"),
});
const [script] = bundle.outputs;
if (!(bundle.success && script)) {
	console.error(bundle.logs.join("\n"));
	process.exit(1);
}
const scriptText = await script.text();

const problems: string[] = [];
let drawn = 0;
let finish: () => void = () => undefined;
const finished = new Promise<void>((done) => {
	finish = done;
});

async function save(look: string, items: string, png: Buffer) {
	const sizes: string[] = [];
	for (const size of Object.keys(ROBOT_HEAD_STILL_PX) as RobotHeadStillSize[]) {
		const px = ROBOT_HEAD_STILL_PX[size];
		const file = join(publicDir, robotHeadStillUrl(look, size));
		mkdirSync(dirname(file), { recursive: true });
		// biome-ignore lint/performance/noAwaitInLoops: two small files.
		const written = await sharp(png)
			.resize(px, px)
			.webp({ effort: 6, quality: QUALITY })
			.toFile(file);
		sizes.push(`${px}px ${Math.round(written.size / 1024)} kB`);
	}
	drawn += 1;
	console.log(
		`${drawn}/${jobs.length} ${look} (${sizes.join(", ")}) wears: ${items || "nothing"}`
	);
}

const server = Bun.serve({
	async fetch(request) {
		const url = new URL(request.url);
		const look = url.searchParams.get("look") ?? "";
		switch (url.pathname) {
			case "/":
				return new Response(
					'<!doctype html><meta charset="utf-8"><script type="module" src="/page.js"></script>',
					{ headers: { "content-type": "text/html" } }
				);
			case "/page.js":
				return new Response(scriptText, {
					headers: { "content-type": "text/javascript" },
				});
			case "/jobs":
				return Response.json(jobs);
			case "/done":
				await save(
					look,
					url.searchParams.get("items") ?? "",
					Buffer.from(await request.arrayBuffer())
				);
				return new Response("ok");
			case "/failed":
				problems.push(`${look}: ${await request.text()}`);
				return new Response("ok");
			case "/broken":
				problems.push(await request.text());
				finish();
				return new Response("ok");
			case "/end":
				finish();
				return new Response("ok");
			default: {
				const file = join(publicDir, decodeURIComponent(url.pathname));
				if (url.pathname.startsWith("/assets/") && existsSync(file)) {
					return new Response(Bun.file(file));
				}
				if (url.pathname !== "/favicon.ico") {
					problems.push(`missing file ${url.pathname}`);
				}
				return new Response("not found", { status: 404 });
			}
		}
	},
	hostname: "127.0.0.1",
	idleTimeout: 0,
	port: 0,
});

const profile = mkdtempSync(join(tmpdir(), "renown-robot-heads-"));
const chrome = spawn(
	process.env.CHROME ?? "google-chrome",
	[
		"--headless=new",
		"--no-sandbox",
		`--user-data-dir=${profile}`,
		"--remote-debugging-port=0",
		"--no-first-run",
		"--no-default-browser-check",
		"--disable-dev-shm-usage",
		"--use-angle=swiftshader",
		"--enable-unsafe-swiftshader",
		`http://127.0.0.1:${server.port}/`,
	],
	{ stdio: "ignore" }
);
chrome.once("error", (error) => {
	problems.push(`Chrome did not start: ${error.message}`);
	finish();
});
chrome.once("exit", () => finish());
// However the tool ends, Chrome does not outlive it.
process.on("exit", () => chrome.kill());
const stopTimer = setTimeout(() => {
	problems.push("out of time");
	finish();
}, STOP_AFTER_MS);

await finished;
clearTimeout(stopTimer);
chrome.removeAllListeners("exit");
const closed = new Promise((done) => chrome.once("exit", done));
chrome.kill();
await Promise.race([closed, new Promise((done) => setTimeout(done, 10_000))]);
rmSync(profile, { force: true, maxRetries: 10, recursive: true });
server.stop(true);

for (const problem of problems) {
	console.error(`FAILED ${problem}`);
}
console.log(`${drawn} of ${jobs.length} heads drawn`);
process.exit(problems.length > 0 || drawn < jobs.length ? 1 : 0);
