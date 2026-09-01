import { copyFile, mkdir, readdir, stat } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

type Options = {
	dryRun: boolean;
	limit: number | null;
	mapsDir: string;
	overwrite: boolean;
	outputDir: string;
	sourceDir: string;
};

function usage(): never {
	console.error(`Usage: bun tools/generate-aot-popfiles.ts --source <AOT repo> [options]

Copies every AOT population template to every BSP/NAV map in the target maps
directory using the same <map>_<template>.pop naming as the upstream generator.

Options:
  --source <dir>       AOT source checkout containing _popfiles/popfiles
  --maps-dir <dir>     TF2 maps directory (default: game/tf/maps)
  --output <dir>       Population output (default: game/tf/scripts/population)
  --limit <count>      Generate only the first N maps (useful for a smoke test)
  --overwrite          Replace existing generated files
  --dry-run            Report the expansion without copying files
`);
	process.exit(2);
}

function valueAfter(
	args: readonly string[],
	index: number,
	flag: string
): string {
	const value = args[index + 1];
	if (!value || value.startsWith("--")) {
		console.error(`Missing value for ${flag}`);
		usage();
	}
	return value;
}

function parseOptions(args: readonly string[]): Options {
	let sourceDir = "";
	let mapsDir = "game/tf/maps";
	let outputDir = "game/tf/scripts/population";
	let limit: number | null = null;
	let dryRun = false;
	let overwrite = false;
	for (let index = 0; index < args.length; index++) {
		const flag = args[index];
		switch (flag) {
			case "--source":
				sourceDir = valueAfter(args, index, flag);
				index++;
				break;
			case "--maps-dir":
				mapsDir = valueAfter(args, index, flag);
				index++;
				break;
			case "--output":
				outputDir = valueAfter(args, index, flag);
				index++;
				break;
			case "--limit": {
				const parsed = Number(valueAfter(args, index, flag));
				if (!Number.isInteger(parsed) || parsed < 1) {
					console.error("--limit must be a positive integer");
					usage();
				}
				limit = parsed;
				index++;
				break;
			}
			case "--dry-run":
				dryRun = true;
				break;
			case "--overwrite":
				overwrite = true;
				break;
			case "--help":
				usage();
			default:
				console.error(`Unknown option: ${flag}`);
				usage();
		}
	}
	if (!sourceDir) {
		console.error(
			"--source is required so the generator uses an explicit AOT checkout"
		);
		usage();
	}
	return {
		dryRun,
		limit,
		mapsDir: resolve(mapsDir),
		outputDir: resolve(outputDir),
		overwrite,
		sourceDir: resolve(sourceDir),
	};
}

async function firstExistingDirectory(
	candidates: readonly string[]
): Promise<string> {
	for (const candidate of candidates) {
		try {
			if ((await stat(candidate)).isDirectory()) {
				return candidate;
			}
		} catch {
			// Try the next known AOT checkout layout.
		}
	}
	throw new Error(
		`Could not find AOT templates. Expected _popfiles/popfiles below: ${candidates.join(", ")}`
	);
}

function safeMapKey(value: string): string | null {
	const relative = value.replaceAll("\\", "/").replace(/\.(?:bsp|nav)$/i, "");
	const parts = relative.split("/");
	if (parts.some((part) => !/^[a-z0-9][a-z0-9_-]*$/i.test(part))) {
		return null;
	}
	return parts.join("_");
}

async function mapStems(mapsDir: string, prefix = ""): Promise<string[]> {
	const entries = await readdir(mapsDir, { withFileTypes: true });
	const stems = new Set<string>();
	for (const entry of entries) {
		if (entry.isDirectory()) {
			const nestedPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
			for (const stem of await mapStems(
				join(mapsDir, entry.name),
				nestedPrefix
			)) {
				stems.add(stem);
			}
			continue;
		}
		if (!(entry.isFile() && /\.(?:bsp|nav)$/i.test(entry.name))) {
			continue;
		}
		const relativeName = prefix ? `${prefix}/${entry.name}` : entry.name;
		const stem = safeMapKey(relativeName);
		if (stem) {
			stems.add(stem);
		}
	}
	return [...stems].sort((left, right) => left.localeCompare(right));
}

async function templateFiles(templateDir: string): Promise<string[]> {
	const entries = await readdir(templateDir, { withFileTypes: true });
	return entries
		.filter(
			(entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".pop")
		)
		.map((entry) => entry.name)
		.sort((left, right) => left.localeCompare(right));
}

async function main(): Promise<void> {
	const options = parseOptions(process.argv.slice(2));
	const templateDir = await firstExistingDirectory([
		join(options.sourceDir, "aot/assets/_popfiles/popfiles"),
		join(options.sourceDir, "assets/_popfiles/popfiles"),
		join(options.sourceDir, "_popfiles/popfiles"),
	]);
	const maps = await mapStems(options.mapsDir);
	const selectedMaps = options.limit ? maps.slice(0, options.limit) : maps;
	const templates = await templateFiles(templateDir);
	if (selectedMaps.length === 0) {
		throw new Error(`No .bsp or .nav maps were found in ${options.mapsDir}`);
	}
	if (templates.length === 0) {
		throw new Error(`No .pop templates were found in ${templateDir}`);
	}

	const total = selectedMaps.length * templates.length;
	console.log(
		`AOT population expansion: ${selectedMaps.length} map(s) × ${templates.length} template(s) = ${total} file(s)`
	);
	console.log(`Maps: ${options.mapsDir}`);
	console.log(`Templates: ${templateDir}`);
	console.log(`Output: ${options.outputDir}`);
	if (options.dryRun) {
		return;
	}

	await mkdir(options.outputDir, { recursive: true });
	let copied = 0;
	let skipped = 0;
	for (const map of selectedMaps) {
		for (const template of templates) {
			const destination = join(
				options.outputDir,
				`${map}_${basename(template)}`
			);
			try {
				if (!options.overwrite && (await stat(destination)).isFile()) {
					skipped++;
					continue;
				}
			} catch {
				// The destination does not exist yet.
			}
			await copyFile(join(templateDir, template), destination);
			copied++;
		}
	}
	console.log(
		`AOT population files copied: ${copied}; existing files skipped: ${skipped}`
	);
}

await main();
