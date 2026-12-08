// Shared helpers of the *-plugin.test.ts files: they read the SourcePawn
// source of the Renown plugin, which keeps its own copies of tables this
// package owns, and fail when a copy drifts.

import { readFileSync } from "node:fs";
import { join } from "node:path";

const SCRIPTING = join(
	import.meta.dir,
	"../../../game/tf/addons/sourcemod/scripting/renown"
);

/** One file of the plugin, for example "bosses.inc". */
export function pluginSource(file: string): string {
	return readFileSync(join(SCRIPTING, file), "utf8");
}

/** The strings of `char name[...][] = { ... };`. */
export function texts(source: string, name: string): string[] {
	const match = source.match(
		new RegExp(`char ${name}\\[[^\\]]*\\]\\[\\]\\s*=\\s*\\{([^}]*)\\};`)
	);
	if (!match?.[1]) {
		throw new Error(`${name} not found in the plugin`);
	}
	return [...match[1].matchAll(/"([^"]*)"/g)].map((part) => part[1] ?? "");
}

/** The numbers of `int name[...] = { ... };`. */
export function numbers(source: string, name: string): number[] {
	const match = source.match(
		new RegExp(`int ${name}\\[[^\\]]*\\]\\s*=\\s*\\{([^}]*)\\};`)
	);
	if (!match?.[1]) {
		throw new Error(`${name} not found in the plugin`);
	}
	return match[1].split(",").map((part) => Number(part.trim()));
}

/** The value of `#define name value`, without quotes. */
export function defined(source: string, name: string): string {
	const match = source.match(new RegExp(`#define ${name} (.+)`));
	if (!match?.[1]) {
		throw new Error(`${name} not defined in the plugin`);
	}
	return match[1].trim().replaceAll('"', "");
}
