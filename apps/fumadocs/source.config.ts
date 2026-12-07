import { remarkMdxFiles, remarkMdxMermaid } from "fumadocs-core/mdx-plugins";
import { remarkBlockId } from "fumadocs-core/mdx-plugins/remark-block-id";
import { defineConfig } from "fumadocs-mdx/config";

import { remarkSeason } from "./src/lib/remark-season";

// Collections are declared with the macro API in src/lib/source.ts. This file
// only holds the global MDX options, which apply to every macro collection
// that does not set its own `mdxOptions`.
export default defineConfig({
	mdxOptions: {
		// Remote images are sized at build time so they reserve their box, but a
		// slow or failed fetch must not fail the whole docs build.
		remarkImageOptions: { external: { timeout: 15_000 }, onError: "ignore" },
		remarkPlugins: [
			// %season%, %season-dates% and %pass-levels% from the season config.
			remarkSeason,
			// ```mermaid code blocks become the <Mermaid> client component.
			remarkMdxMermaid,
			// ```files code blocks (an ASCII tree) become the <Files> component.
			remarkMdxFiles,
			// Paragraphs and list items get a stable id plus data-block="feedback"
			// so the selection feedback popover can say which block a reader meant.
			[remarkBlockId, { addDataAttribute: "feedback" }],
		],
	},
});
