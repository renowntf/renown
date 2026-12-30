// Draws the flat pictures of TF2's Casual badge with the site's own model and
// light (apps/web/src/components/badge-3d), so a picture and the live badge
// are the same badge. Run after export.py, with its output in place:
//
//   CHROMIUM=<playwright-core> bun tools/tf-badges/render.ts [out] [cell] [levels]
//
// It writes five strips per skin of the model, <out>/<skin>-<0 to 4>.webp: five
// cells each, the skin's 25 levels from the left, and <out>/level-<n>.webp for the
// season's four grades. With `levels` (such as 300,450) it writes those
// badges alone as PNG, to look at them.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "../..");
const ASSETS = join(ROOT, "apps/web/public/assets/tf2/badges");
const out = process.argv[2] ?? ASSETS;
const cell = Number(process.argv[3] ?? 160);
const only = process.argv[4]?.split(",").map(Number);
/** The season grades, by their top level (badge-picture.ts), and their size. */
const GRADES = [25, 50, 75, 100];
const GRADE_SIZE = 256;
mkdirSync(out, { recursive: true });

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
		if (pathname.startsWith("/assets/tf2/badges/")) {
			return new Response(Bun.file(join(ASSETS, pathname.slice(19))));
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
await page.waitForFunction("window.badge");

async function save(name: string, code: string) {
	const url = (await page.evaluate(code)) as string;
	const body = Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
	writeFileSync(join(out, name), body);
	console.log(name, body.length);
}

if (only) {
	for (const level of only) {
		await save(
			`${level}.png`,
			`window.badge.one(${level}, ${cell}, "image/png")`
		);
	}
} else {
	for (let skin = 0; skin < 48; skin++) {
		for (let strip = 0; strip < 5; strip++) {
			await save(
				`${skin}-${strip}.webp`,
				`window.badge.strip(${skin * 25 + strip * 5 + 1}, ${cell})`
			);
		}
	}
	for (const level of GRADES) {
		await save(
			`level-${level}.webp`,
			`window.badge.one(${level}, ${GRADE_SIZE}, "image/webp")`
		);
	}
}
await browser.close();
server.stop(true);
