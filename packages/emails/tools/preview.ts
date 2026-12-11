// Writes every example email to a folder as .html and .txt, then (unless
// --no-shots) screenshots each with headless Edge four ways: desktop and
// phone width, light and dark. Dark shots use a copy of the HTML whose
// prefers-color-scheme block always applies, which is what a mail app in
// dark mode does.
//
//   bun tools/preview.ts [outDir] [--no-shots] [--only=receipt,enlisted]
//
// Output per email: <name>.html, <name>.txt, <name>-{desktop,phone}-{light,dark}.png
//
// EXAMPLE DATA ONLY: see src/examples.ts.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "bun";
import {
	ACCOUNT_EMAIL_EXAMPLES,
	ACCOUNT_EMAIL_TEMPLATES,
	ACCOUNT_EXAMPLE_CONTEXT,
	EMAIL_EXAMPLE_VARIANTS,
	EMAIL_EXAMPLES,
	EMAIL_TEMPLATES,
	type EmailContext,
	EXAMPLE_CONTEXT,
	type RenderedEmail,
} from "../src/index";

const args = process.argv.slice(2);
const outDir = resolve(
	args.find((a) => !a.startsWith("--")) ??
		join(tmpdir(), "renown-email-previews")
);
const shots = !args.includes("--no-shots");
/** --only=<name>,<name>: render just these, for a quick look. */
const only = args
	.find((a) => a.startsWith("--only="))
	?.slice("--only=".length)
	.split(",");

const EDGE_PATHS = [
	"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
	"C:/Program Files/Microsoft/Edge/Application/msedge.exe",
];

type AnyRender = (data: unknown, ctx: EmailContext) => RenderedEmail;

interface Job {
	name: string;
	render: () => RenderedEmail;
}

function lifecycleJob(name: string, id: string, data: unknown): Job {
	const render = (EMAIL_TEMPLATES as Record<string, { render: AnyRender }>)[id]
		?.render;
	if (!render) {
		throw new Error(`No template ${id}`);
	}
	return { name, render: () => render(data, EXAMPLE_CONTEXT) };
}

const jobs: Job[] = [
	...Object.entries(EMAIL_EXAMPLES).map(([id, data]) =>
		lifecycleJob(id, id, data)
	),
	...Object.entries(EMAIL_EXAMPLE_VARIANTS).map(([name, v]) =>
		lifecycleJob(name, v.id, v.data)
	),
	...Object.entries(ACCOUNT_EMAIL_TEMPLATES).map(([id, template]) => ({
		name: `account-${id}`,
		render: () =>
			(
				template.render as (
					d: unknown,
					c: typeof ACCOUNT_EXAMPLE_CONTEXT
				) => RenderedEmail
			)(
				ACCOUNT_EMAIL_EXAMPLES[id as keyof typeof ACCOUNT_EMAIL_EXAMPLES],
				ACCOUNT_EXAMPLE_CONTEXT
			),
	})),
];

const DARK_QUERY = "@media (prefers-color-scheme:dark){";

/** One headless Edge screenshot. Edge now and then hangs: one retry. */
function shoot(
	browser: string,
	url: string,
	png: string,
	width: number,
	height: number
): boolean {
	const run = () =>
		spawnSync(
			[
				browser,
				"--headless=new",
				"--disable-gpu",
				"--hide-scrollbars",
				"--no-first-run",
				`--user-data-dir=${join(outDir, ".edge-profile")}`,
				`--window-size=${width},${height}`,
				`--screenshot=${png}`,
				url,
			],
			{ timeout: 30_000 }
		).exitCode === 0;
	return run() || run();
}

mkdirSync(outDir, { recursive: true });
const desktopPngs: string[] = [];
const phonePngs: string[] = [];
const PHONE_WIDTH = 390;

function fileUrl(path: string): string {
	return `file:///${path.replace(/\\/g, "/")}`;
}
const edge = EDGE_PATHS.find((p) => existsSync(p));
if (shots && !edge) {
	console.warn("Edge not found: writing HTML only.");
}

for (const job of jobs.filter((j) => !only || only.includes(j.name))) {
	const mail = job.render();
	const htmlPath = join(outDir, `${job.name}.html`);
	writeFileSync(htmlPath, mail.html);
	writeFileSync(
		join(outDir, `${job.name}.txt`),
		`Subject: ${mail.subject}\nPreheader: ${mail.preheader}\n\n${mail.text}\n`
	);
	console.log(
		`${job.name}: ${mail.subject} (${Math.round(mail.html.length / 1024)} KB)`
	);

	if (shots && edge) {
		if (!mail.html.includes(DARK_QUERY)) {
			throw new Error(`${job.name} has no dark-mode block`);
		}
		for (const scheme of ["light", "dark"] as const) {
			// Pin the scheme, whatever the machine's own theme is.
			const page = join(outDir, `${job.name}.${scheme}.html`);
			writeFileSync(
				page,
				mail.html.replace(
					DARK_QUERY,
					scheme === "dark" ? "@media all{" : "@media not all{"
				)
			);
			// Headless Edge will not make a window narrower than about 500px,
			// so the phone shot frames the email in a 390px iframe.
			const phone = join(outDir, `${job.name}.${scheme}.phone.html`);
			writeFileSync(
				phone,
				`<!DOCTYPE html><html><body style="margin:0"><iframe src="${fileUrl(page)}" width="${PHONE_WIDTH}" height="6000" style="display:block;border:0"></iframe></body></html>`
			);
			for (const [kind, url, width, height, list] of [
				["desktop", fileUrl(page), 680, 4000, desktopPngs],
				["phone", fileUrl(phone), 600, 6000, phonePngs],
			] as const) {
				const png = join(outDir, `${job.name}-${kind}-${scheme}.png`);
				if (shoot(edge, url, png, width, height)) {
					list.push(png);
				} else {
					console.warn(`  screenshot failed: ${png}`);
				}
			}
		}
	}
}
// Crop each shot: phone shots to the iframe's width, then the empty page
// under every email (Windows, PowerShell 7).
const trim = join(dirname(import.meta.path), "trim-png.ps1");
for (const [list, width] of [
	[desktopPngs, 0],
	[phonePngs, PHONE_WIDTH],
] as const) {
	if (list.length === 0) {
		continue;
	}
	const res = spawnSync(
		["pwsh", "-NoProfile", "-File", trim, "-Width", String(width), ...list],
		{ stdout: "ignore" }
	);
	if (res.exitCode !== 0) {
		console.warn("Could not trim screenshots (pwsh missing?).");
	}
}
console.log(
	`Wrote ${jobs.length} previews (${desktopPngs.length + phonePngs.length} screenshots) to ${outDir}`
);
