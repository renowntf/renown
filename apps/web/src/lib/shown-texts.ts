// What source files put in front of a merc, for the tests that keep removed
// texts removed (plus-text.test.ts). A file's shown texts are its string
// literals, the fixed parts of its template literals and its JSX text, each
// with its line. Comments are left out: they never reach a page.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import ts from "typescript";

/** A file read for a scan, its path relative to the folder scanned. */
export interface ScannedFile {
	path: string;
	text: string;
}

/** One shown text and the line it starts on. */
export interface ShownText {
	line: number;
	words: string;
}

const TEST = /\.test\.(ts|tsx|mts)$/;
const CODE = /\.(ts|tsx)$/;
const LINE_BREAK = /\r?\n/;
const SKIPPED_DIRS = new Set(["node_modules", ".next", ".source", "dist"]);

/**
 * Every file under `root` whose name matches `pattern`, tests and build
 * output left out, with its text.
 */
export function scanFiles(root: string, pattern: RegExp): ScannedFile[] {
	const walk = (dir: string): string[] =>
		readdirSync(dir).flatMap((name) => {
			const path = join(dir, name);
			if (statSync(path).isDirectory()) {
				return SKIPPED_DIRS.has(name) ? [] : walk(path);
			}
			return pattern.test(name) && !TEST.test(name) ? [path] : [];
		});
	return walk(root).map((path) => ({
		path: relative(root, path).split(sep).join("/"),
		text: readFileSync(path, "utf8"),
	}));
}

/** The texts a .ts or .tsx file can put on screen, comments left out. */
export function shownTexts(path: string, text: string): ShownText[] {
	const file = ts.createSourceFile(
		path,
		text,
		ts.ScriptTarget.Latest,
		false,
		path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
	);
	const shown: ShownText[] = [];
	const visit = (node: ts.Node) => {
		if (
			ts.isStringLiteralLike(node) ||
			ts.isTemplateHead(node) ||
			ts.isTemplateMiddle(node) ||
			ts.isTemplateTail(node) ||
			ts.isJsxText(node)
		) {
			const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
			shown.push({ line: line + 1, words: node.text });
		}
		ts.forEachChild(node, visit);
	};
	visit(file);
	return shown;
}

/** Each line of a plain text file (docs, plugin phrases) as a shown text. */
export function textLines(text: string): ShownText[] {
	return text.split(LINE_BREAK).map((words, at) => ({ line: at + 1, words }));
}

/**
 * Where `pattern` is shown in `files`, as "path:line: words". Code files are
 * read for their shown texts, any other file line by line.
 */
export function shownHits(
	files: readonly ScannedFile[],
	pattern: RegExp
): string[] {
	return files.flatMap((file) =>
		(CODE.test(file.path)
			? shownTexts(file.path, file.text)
			: textLines(file.text)
		)
			.filter(({ words }) => pattern.test(words))
			.map(({ line, words }) => `${file.path}:${line}: ${words.trim()}`)
	);
}
