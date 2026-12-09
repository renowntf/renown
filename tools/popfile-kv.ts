// Reading TF2 population files (Valve KeyValues) for the build tools:
// robot-roster.ts and mission-waves.ts. Keys keep their case; look them up
// with get/getAll, which ignore it, as TF2 does.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type Kv = [string, KvValue][];
export type KvValue = string | Kv;

function tokenize(text: string): string[] {
	const tokens: string[] = [];
	let i = 0;
	while (i < text.length) {
		const c = text[i] as string;
		if (/\s/.test(c)) {
			i += 1;
		} else if (c === "/" && text[i + 1] === "/") {
			while (i < text.length && text[i] !== "\n") {
				i += 1;
			}
		} else if (c === "{" || c === "}") {
			tokens.push(c);
			i += 1;
		} else if (c === '"') {
			let j = i + 1;
			while (j < text.length && text[j] !== '"') {
				j += 1;
			}
			tokens.push(text.slice(i + 1, j));
			i = j + 1;
		} else if (c === "[") {
			// A platform condition such as [$X360]: ignored.
			while (i < text.length && text[i] !== "]") {
				i += 1;
			}
			i += 1;
		} else {
			let j = i;
			while (j < text.length && !/[\s{}"]/.test(text[j] as string)) {
				j += 1;
			}
			tokens.push(text.slice(i, j));
			i = j;
		}
	}
	return tokens;
}

function parseBlock(tokens: string[], start: number): [Kv, number] {
	const out: Kv = [];
	let i = start;
	while (i < tokens.length) {
		const key = tokens[i] as string;
		if (key === "}") {
			return [out, i + 1];
		}
		const next = tokens[i + 1];
		if (next === "{") {
			const [child, end] = parseBlock(tokens, i + 2);
			out.push([key, child]);
			i = end;
		} else {
			out.push([key, next ?? ""]);
			i += 2;
		}
	}
	return [out, i];
}

export function parseKv(text: string): { bases: string[]; root: Kv } {
	const bases = [...text.matchAll(/^\s*#base\s+"?([^"\s]+)"?/gim)].map((m) =>
		(m[1] as string).toLowerCase()
	);
	const body = text.replaceAll(/^\s*#base.*$/gim, "");
	return { bases, root: parseBlock(tokenize(body), 0)[0] };
}

export const lower = (s: string) => s.toLowerCase();
export const get = (kv: Kv, key: string) =>
	kv.find(([k]) => lower(k) === lower(key))?.[1];
export const getAll = (kv: Kv, key: string) =>
	kv.filter(([k]) => lower(k) === lower(key)).map(([, v]) => v);
export const str = (v: KvValue | undefined) =>
	typeof v === "string" ? v : undefined;
export const block = (v: KvValue | undefined) =>
	Array.isArray(v) ? v : undefined;

/** A popfile's text by its file name, from wherever the files are (a pack). */
export type PopReader = (file: string) => string;

/** Reads popfiles from the first of the folders that has each one. */
export function folderReader(dirs: string | readonly string[]): PopReader {
	const folders = typeof dirs === "string" ? [dirs] : dirs;
	return (file) => {
		const folder =
			folders.find((dir) => existsSync(join(dir, file))) ?? folders[0] ?? ".";
		return readFileSync(join(folder, file), "utf8");
	};
}

/**
 * Reads a popfile from the first folder that has it (or through a reader),
 * its #base files first, and adds every template it names to `into` (by
 * lower-case name). Returns the file's root and its WaveSchedule.
 */
export function loadTemplates(
	dirs: string | readonly string[] | PopReader,
	file: string,
	into: Map<string, Kv>
): { root: Kv; schedule: Kv } {
	const read = typeof dirs === "function" ? dirs : folderReader(dirs);
	const { bases, root } = parseKv(read(file));
	for (const base of bases) {
		loadTemplates(read, base, into);
	}
	// TF2 reads the file's first block whatever its name ("WaveSchedule",
	// "population"...).
	const schedule =
		block(get(root, "WaveSchedule")) ??
		root.map(([, value]) => block(value)).find(Boolean) ??
		root;
	const templates = block(get(schedule, "Templates"));
	for (const [name, body] of templates ?? []) {
		if (Array.isArray(body)) {
			into.set(lower(name), body);
		}
	}
	return { root, schedule };
}
