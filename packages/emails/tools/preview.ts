// Writes every example email to a folder as .html and .txt, then (unless
// --no-shots) screenshots each at desktop and phone width with headless Edge.
//
//   bun tools/preview.ts [outDir] [--no-shots]
//
// EXAMPLE DATA ONLY: see src/examples.ts.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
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
		"D:/wt/renown-effect-scratch/email-previews"
);
const shots = !args.includes("--no-shots");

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

mkdirSync(outDir, { recursive: true });
const pngs: string[] = [];
const edge = EDGE_PATHS.find((p) => existsSync(p));
if (shots && !edge) {
	console.warn("Edge not found: writing HTML only.");
}

for (const job of jobs) {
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
		const fileUrl = `file:///${htmlPath.replace(/\\/g, "/")}`;
		for (const [suffix, width, height] of [
			["desktop", 600, 4000],
			["phone", 390, 6000],
		] as const) {
			const png = join(outDir, `${job.name}-${suffix}.png`);
			const shoot = () =>
				spawnSync(
					[
						edge,
						"--headless=new",
						"--disable-gpu",
						"--hide-scrollbars",
						"--no-first-run",
						`--user-data-dir=${join(outDir, ".edge-profile")}`,
						`--window-size=${width},${height}`,
						`--screenshot=${png}`,
						fileUrl,
					],
					{ timeout: 30_000 }
				);
			// Headless Edge now and then hangs; one retry is enough.
			const ok = shoot().exitCode === 0 || shoot().exitCode === 0;
			if (ok) {
				pngs.push(png);
			} else {
				console.warn(`  screenshot failed: ${png}`);
			}
		}
	}
}
// Crop the empty background under each email (Windows, PowerShell 7).
if (pngs.length > 0) {
	const trim = join(dirname(import.meta.path), "trim-png.ps1");
	const res = spawnSync(["pwsh", "-NoProfile", "-File", trim, ...pngs], {
		stdout: "inherit",
	});
	if (res.exitCode !== 0) {
		console.warn("Could not trim screenshots (pwsh missing?).");
	}
}
console.log(`Wrote ${jobs.length} previews to ${outDir}`);
