// The vendored copy of titan.tf's stage (hype packages/tf-stage/src) in
// apps/web/src/lib/tf-stage: which files it holds, and the sha256 of each,
// as tools/tf-stage-sync.ts copies them from a hype checkout. One source of
// truth: the copy is never edited here. A change goes into hype first and
// is synced over; tf-stage-vendor.test.ts fails when a file differs from
// the manifest.
//
// Node only (fs, crypto): the sync tool and the tests use it, pages never.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

/** apps/web/src/lib/tf-stage, the vendored files. */
export const VENDOR_DIR = resolve(import.meta.dirname, "../tf-stage");
export const MANIFEST_NAME = "VENDORED.json";

/** Where the files come from in hype. */
export const SOURCE_REPO = "https://github.com/titantf/hype";
export const SOURCE_PATH = "packages/tf-stage/src";

/** The modules Renown uses; the copy is them and every file they import.
 * The worn check (worn-matrix, worn-named, worn-cases and what they import:
 * worn-check, worn-fit, worn-pairs) and the measuring helpers (mesh-gap,
 * glb-bytes) live once, in hype, and Renown's tests feed them its own
 * catalogs and models. */
export const ENTRY_MODULES = [
	"assets.ts",
	"bodygroups.ts",
	"catalog.ts",
	"classes.ts",
	"dress.ts",
	"glb-bytes.ts",
	"kit.ts",
	"merc-build.ts",
	"mesh-gap.ts",
	"stance.ts",
	"tree.ts",
	"worn-cases.ts",
	"worn-matrix.ts",
	"worn-named-list.ts",
	"worn-named.ts",
] as const;

export interface VendorManifest {
	/** The hype commit the files were copied from. */
	commit: string;
	/** sha256 of each file's text with LF line ends, by file name. */
	files: Record<string, string>;
	path: string;
	source: string;
}

const CRLF = /\r\n/g;
const JS_EXTENSION = /\.js$/;
const RELATIVE_IMPORT =
	/(?:import|export)\s[^"']*?from\s+["'](\.\/[^"']+)["']|import\(\s*["'](\.\/[^"']+)["']\s*\)/g;

/** A file's text with LF line ends, as hype keeps it. */
export function lfText(text: string): string {
	return text.replace(CRLF, "\n");
}

/** A file's hash, line ends as LF so a Windows checkout hashes the same. */
export function textHash(text: string): string {
	return createHash("sha256").update(lfText(text)).digest("hex");
}

/** The files a module imports from its own folder, as file names. */
export function relativeImports(text: string): string[] {
	const found: string[] = [];
	for (const match of text.matchAll(RELATIVE_IMPORT)) {
		const spec = (match[1] ?? match[2] ?? "")
			.slice(2)
			.replace(JS_EXTENSION, "");
		found.push(spec.endsWith(".ts") ? spec : `${spec}.ts`);
	}
	return found;
}

/** The entry modules and every file they import, read from `dir`. */
export function moduleClosure(
	dir: string,
	entries: readonly string[] = ENTRY_MODULES
): Map<string, string> {
	const texts = new Map<string, string>();
	const queue = [...entries];
	while (queue.length > 0) {
		const name = queue.pop() as string;
		if (texts.has(name)) {
			continue;
		}
		const text = readFileSync(join(dir, name), "utf8");
		texts.set(name, text);
		queue.push(...relativeImports(text));
	}
	return texts;
}

export function readManifest(dir: string = VENDOR_DIR): VendorManifest {
	return JSON.parse(
		readFileSync(join(dir, MANIFEST_NAME), "utf8")
	) as VendorManifest;
}

/** The vendored folder's source files, the manifest left out. */
export function vendoredFiles(dir: string = VENDOR_DIR): string[] {
	return readdirSync(dir)
		.filter((name) => name !== MANIFEST_NAME)
		.sort();
}
