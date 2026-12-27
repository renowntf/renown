// Reading the site's addresses from its files: every page and handler the
// app folder answers, and every internal link written in the source. Reads
// files only: no build, no browser, no requests. Which files count, and the
// rules the links are held to, are in route-links.ts.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** The repository's root folder. */
export const REPO_DIR = fileURLToPath(new URL("../../../../", import.meta.url));
export const APP_DIR = join(REPO_DIR, "apps", "web", "src", "app");
const PUBLIC_DIR = join(REPO_DIR, "apps", "web", "public");
/** TF2's own files are not in git: the site's build puts them in place
 * from this list, "<sha256>  <path>" a line. */
const TF2_FILES = readFileSync(
	join(REPO_DIR, "tools", "tf-assets", "manifest.txt"),
	"utf8"
);

/** A page (page.tsx), or an address answered by code: a route handler
 * (route.ts) or a metadata file (sitemap.ts, opengraph-image.tsx). */
export interface AppRoute {
	/** Its folder, from the repo root: "apps/web/src/app/brand". */
	dir: string;
	kind: "handler" | "page";
	/** "/records/player/[steamId]", "/" for the home page. */
	path: string;
	pattern: RegExp;
}

/** A site address written in a source file where a link stands, its query
 * and hash cut off. A part filled in at run time (`${id}`) reads ":param". */
export interface LinkMention {
	/** From the repo root, with the line: "apps/web/src/x.tsx:12". */
	at: string;
	file: string;
	path: string;
}

const PAGE_FILE = /^page\.[jt]sx?$/;
const HANDLER_FILE = /^route\.[jt]sx?$/;
/** Metadata files and the address each answers in its folder. */
const METADATA_FILES: Readonly<Record<string, string>> = {
	"manifest.ts": "manifest.webmanifest",
	"opengraph-image.tsx": "opengraph-image",
	"robots.ts": "robots.txt",
	"sitemap.ts": "sitemap.xml",
	"twitter-image.tsx": "twitter-image",
};
const SOURCE_FILE = /\.(tsx?|mjs|js)$/;
const TEST_FILE = /\.test\.tsx?$/;
const SKIPPED_DIRS = new Set([".next", "node_modules", "dist", ".source"]);

function posix(path: string): string {
	return path.split(sep).join("/");
}

/** Every source file under `dir` (from the repo root), tests left out. */
export function sourceFiles(dir: string): string[] {
	const full = join(REPO_DIR, dir);
	if (!existsSync(full)) {
		return [];
	}
	return readdirSync(full).flatMap((name) => {
		const path = join(full, name);
		if (statSync(path).isDirectory()) {
			return SKIPPED_DIRS.has(name) ? [] : sourceFiles(join(dir, name));
		}
		return SOURCE_FILE.test(name) && !TEST_FILE.test(name)
			? [posix(relative(REPO_DIR, path))]
			: [];
	});
}

function segmentPattern(segment: string): string {
	if (segment.startsWith("[[...")) {
		return "(?:/[^?#]+)?";
	}
	if (segment.startsWith("[...")) {
		return "/[^?#]+";
	}
	if (segment.startsWith("[")) {
		return "/[^/?#]+";
	}
	return `/${segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`;
}

function routeAt(
	dir: string,
	segments: string[],
	kind: AppRoute["kind"]
): AppRoute {
	const body = segments.map(segmentPattern).join("");
	return {
		dir: posix(relative(REPO_DIR, dir)),
		kind,
		path: `/${segments.join("/")}`,
		pattern: new RegExp(`^${body || "/"}$`),
	};
}

/** Every address the app folder answers. Route groups ("(x)") add nothing
 * to the address; "_x" and "@x" folders are not routes. */
export function appRoutes(dir = APP_DIR, segments: string[] = []): AppRoute[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) {
			if (name.startsWith("_") || name.startsWith("@")) {
				return [];
			}
			const grouped = name.startsWith("(") && name.endsWith(")");
			return appRoutes(path, grouped ? segments : [...segments, name]);
		}
		if (PAGE_FILE.test(name)) {
			return [routeAt(dir, segments, "page")];
		}
		if (HANDLER_FILE.test(name)) {
			return [routeAt(dir, segments, "handler")];
		}
		const metadata = METADATA_FILES[name];
		return metadata ? [routeAt(dir, [...segments, metadata], "handler")] : [];
	});
}

/** A link's address with each part filled at run time made concrete. */
export function sampleOf(path: string): string {
	return path.replace(/:param/g, "x");
}

/** Whether a file in apps/web/public answers this address. A part filled
 * at run time ("/brand/:param.svg") needs only its folder. */
export function publicFileAt(path: string): boolean {
	const parts = path.split("/").filter(Boolean);
	if (parts.some((part) => part.includes(":param"))) {
		const folder = join(PUBLIC_DIR, ...parts.slice(0, -1));
		return existsSync(folder) && statSync(folder).isDirectory();
	}
	const file = join(PUBLIC_DIR, ...parts);
	return (
		(existsSync(file) && statSync(file).isFile()) ||
		TF2_FILES.includes(`  apps/web/public/${parts.join("/")}\n`)
	);
}

/** Comments out, line breaks kept, so a line number stays right. A string's
 * "//" (https://) stays: a line comment needs a space or a line start
 * before it. */
function withoutComments(text: string): string {
	return text
		.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, " "))
		.replace(/(^|[\s;,{}()])\/\/[^\n]*/g, "$1");
}

const STRING =
	/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g;
const SITE_URL = /^https?:\/\/(?:www\.)?renown\.tf(?=[/?#]|$)/;
const LEADING_CONSTANT = /^\$\{\s*([A-Z][A-Z0-9_]*)\s*\}/;
const PLACEHOLDER = /\$\{[^}]*\}/g;
const OPEN_PLACEHOLDER = /\$\{[^}]*$/;
/** A path on this site: "/", or "/" then a part. */
const SITE_PATH = /^\/(?:$|[a-z0-9:])/;
/** Where a path ends: its query, its hash, or a space. */
const PATH_END = /[?#\s]/;
const TRAILING_SLASHES = /\/+$/;

/** A string's value as a site path, or null for anything else. */
function pathOf(
	value: string,
	constants: ReadonlyMap<string, string>
): string | null {
	let text = value.replace(SITE_URL, "");
	const constant = text.match(LEADING_CONSTANT);
	if (constant?.[1] && constants.has(constant[1])) {
		text = (constants.get(constant[1]) ?? "") + text.slice(constant[0].length);
	}
	// A placeholder cut by a template inside it (`/x${a ? `?b` : ""}`) ends
	// the path; one that is not a whole part (`/x${query}`) adds no part.
	const closed = text.replace(OPEN_PLACEHOLDER, "");
	text = closed.replace(PLACEHOLDER, (_found, at: number) =>
		closed[at - 1] === "/" ? ":param" : ""
	);
	if (text === "" && value !== text) {
		text = "/";
	}
	if (!SITE_PATH.test(text)) {
		return null;
	}
	const path = text.split(PATH_END)[0] ?? "";
	return path.length > 1 ? path.replace(TRAILING_SLASHES, "") : path;
}

/** Where a string stands for it to be a link. */
export interface LinkContext {
	/** The text just before the string (from two lines up) makes it one. */
	before: RegExp;
	/** The top-level const or function holding the string is named as a
	 * link or a link builder. */
	holder: RegExp;
}

/** Compared or tested: a path there is read, not linked to. */
const COMPARED =
	/(?:[=!]==?|startsWith\(|endsWith\(|includes\(|indexOf\(|\bcase|\.test\(|\.match\()\s*$/;
const TOP_LEVEL =
	/^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:const|let|function)\s+(\w+)/;

/** Every top-level `const NAME = "/x"`: the paths other links build on. */
export function pathConstants(files: readonly string[]): Map<string, string> {
	const constants = new Map<string, string>();
	const declared =
		/(?:^|\n)(?:export\s+)?const\s+([A-Z][A-Z0-9_]*)\s*(?::\s*\w+\s*)?=\s*["'`](\/[^"'`$]*)["'`]/g;
	for (const file of files) {
		const text = readFileSync(join(REPO_DIR, file), "utf8");
		for (const match of text.matchAll(declared)) {
			if (match[1] && match[2]) {
				constants.set(match[1], match[2]);
			}
		}
	}
	return constants;
}

function holderAt(lines: readonly string[], index: number): string {
	for (let at = index; at >= 0; at -= 1) {
		const name = lines[at]?.match(TOP_LEVEL)?.[1];
		if (name) {
			return name;
		}
	}
	return "";
}

/** Every site path in a source file that stands where a link does. A full
 * renown.tf address is a link wherever it stands. */
export function linksIn(
	file: string,
	context: LinkContext,
	constants: ReadonlyMap<string, string>
): LinkMention[] {
	const text = withoutComments(readFileSync(join(REPO_DIR, file), "utf8"));
	const lines = text.split("\n");
	const found: LinkMention[] = [];
	for (const match of text.matchAll(STRING)) {
		const value = match[1] ?? match[2] ?? match[3] ?? "";
		const path = pathOf(value, constants);
		if (path === null) {
			continue;
		}
		const index = match.index ?? 0;
		const lineIndex = text.slice(0, index).split("\n").length - 1;
		const lineStart = lines
			.slice(0, Math.max(0, lineIndex - 2))
			.join("\n").length;
		const before = text.slice(lineStart, index);
		const linked =
			SITE_URL.test(value) ||
			(!COMPARED.test(before) &&
				(context.before.test(before) ||
					context.holder.test(holderAt(lines, lineIndex))));
		if (linked) {
			found.push({ at: `${file}:${lineIndex + 1}`, file, path });
		}
	}
	return found;
}
