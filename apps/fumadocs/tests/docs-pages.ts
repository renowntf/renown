/// <reference types="bun" />
import { readdirSync, readFileSync } from "node:fs";

/*
 * The published pages, read from disk the way the site builds them: every
 * .mdx file in content/docs is one page at /docs/<file name>. The docs tests
 * share these readers so each rule reads the pages in one way.
 */

export const CONTENT_DIR = new URL("../content/docs/", import.meta.url);
export const APP_DIR = new URL("../", import.meta.url);

const MDX_EXTENSION = /\.mdx$/;

export function readDoc(name: string): string {
	return readFileSync(new URL(name, CONTENT_DIR), "utf8");
}

export function readAppFile(path: string): string {
	return readFileSync(new URL(path, APP_DIR), "utf8");
}

/** Every page file, such as "seasons.mdx". */
export const docFiles: readonly string[] = readdirSync(CONTENT_DIR).filter(
	(name) => name.endsWith(".mdx")
);

/** Every page slug, such as "seasons" ("index" is /docs itself). */
export const pageSlugs: readonly string[] = docFiles.map((name) =>
	name.replace(MDX_EXTENSION, "")
);

/** The URL of every page, such as "/docs/seasons", and "/docs" for index. */
export const pageUrls: ReadonlySet<string> = new Set(
	pageSlugs.map((slug) => (slug === "index" ? "/docs" : `/docs/${slug}`))
);

/** Every line of every page, as "file: line", for rules over the text. */
export function pageLines(): { file: string; line: string }[] {
	return docFiles.flatMap((file) =>
		readDoc(file)
			.split("\n")
			.map((line) => ({ file, line: line.trim() }))
	);
}
