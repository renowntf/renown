// Draws the still of every showcase model (#263) with the site's own stage
// (apps/web/src/components/badge-3d/badge-model-stage.ts), so a still is the
// first frame of its live model. Run with the models in place:
//
//   CHROMIUM=<playwright-core> bun tools/badge-models/render.ts [name...]
//
// It writes <model>.webp, 256 px square, next to each <model>.glb under
// apps/web/public/assets/renown/models/badges. Names (such as
// coins/coin-big-score-silver) draw those alone.

import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "../..");
const MODELS = join(ROOT, "apps/web/public/assets/renown/models/badges");
const SIZE = 256;

function allNames(): string[] {
	const names: string[] = [];
	for (const family of readdirSync(MODELS, { withFileTypes: true })) {
		if (!family.isDirectory()) {
			continue;
		}
		for (const file of readdirSync(join(MODELS, family.name))) {
			if (file.endsWith(".glb")) {
				names.push(`${family.name}/${file.slice(0, -4)}`);
			}
		}
	}
	return names.sort((a, b) => a.localeCompare(b));
}

const names = process.argv.length > 2 ? process.argv.slice(2) : allNames();

const built = await Bun.build({
	entrypoints: [join(import.meta.dir, "render-page.ts")],
	// three.js belongs to the web app, not to this folder.
	plugins: [
		{
			name: "three-of-the-web-app",
			setup(build) {
				build.onResolve({ filter: /^three(\/|$)/ }, ({ path }) => ({
					path: Bun.resolveSync(path, join(ROOT, "apps/web")),
				}));
			},
		},
	],
	target: "browser",
});
if (!built.success) {
	throw new Error(built.logs.join("\n"));
}
const script = await built.outputs[0]?.text();

const server = Bun.serve({
	fetch(request) {
		const { pathname } = new URL(request.url);
		if (pathname.startsWith("/models/") && !pathname.includes("..")) {
			return new Response(Bun.file(join(MODELS, pathname.slice(8))));
		}
		return pathname === "/page.js"
			? new Response(script, { headers: { "content-type": "text/javascript" } })
			: new Response('<script type="module" src="/page.js"></script>', {
					headers: { "content-type": "text/html" },
				});
	},
	port: 0,
});

const { chromium } = await import(process.env.CHROMIUM ?? "playwright-core");
const browser = await chromium.launch({
	args: [
		"--use-gl=angle",
		"--use-angle=swiftshader",
		"--enable-unsafe-swiftshader",
	],
});
const page = await browser.newPage();
page.on("pageerror", (error: Error) => console.error(error.message));
await page.goto(`http://localhost:${server.port}/`);
await page.waitForFunction("window.still");

let bytes = 0;
for (const name of names) {
	const url = (await page.evaluate(
		`window.still(${JSON.stringify(name)}, ${SIZE})`
	)) as string;
	const body = Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
	writeFileSync(join(MODELS, `${name}.webp`), body);
	bytes += body.length;
}
console.log(`${names.length} stills, ${Math.round(bytes / 1024)} KB`);
await browser.close();
server.stop(true);
