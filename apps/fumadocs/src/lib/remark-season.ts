import { visit } from "unist-util-visit";

import { SEASON_TOKENS } from "./season-now";

/*
 * Fills the season tokens of a page's text from the season config
 * (lib/season-now.ts): `%season%`, `%season-dates%` and `%pass-levels%`. It
 * runs before Fumadocs builds the search index and the Markdown copies, so
 * search, "Copy Markdown" and llms.txt read the same words as the page.
 * Tokens belong in plain text only, not in headings (their anchors are made
 * first), code or the frontmatter; tests/season-now.test.ts keeps them there.
 */
const TOKEN = /%[a-z-]+%/g;

export function fillSeasonTokens(value: string): string {
	return value.replace(TOKEN, (token) => SEASON_TOKENS[token] ?? token);
}

interface TextNode {
	type: "text";
	value: string;
}

function isTextNode(node: object): node is TextNode {
	return (
		"type" in node &&
		node.type === "text" &&
		"value" in node &&
		typeof node.value === "string"
	);
}

export function remarkSeason() {
	return (tree: Parameters<typeof visit>[0]) => {
		visit(tree, (node) => {
			if (isTextNode(node)) {
				node.value = fillSeasonTokens(node.value);
			}
		});
	};
}
