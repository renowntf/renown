/**
 * How long a browser and the edge may keep the TF2 fonts. Every page's words
 * wait for them, and the files in public/ go out with max-age=0 unless a rule
 * says otherwise, so each visit asked the web server again for both. The
 * fonts are Team Fortress 2's own and do not change; a new one gets a new
 * file name.
 *
 * Sent by next.config.ts headers().
 */
export const FONT_CACHE_RULE = {
	headers: [
		{
			key: "Cache-Control",
			value: "public, max-age=2592000, stale-while-revalidate=2592000",
		},
	],
	source: "/assets/tf2/:font(tf2-(?:build|secondary)(?:-latin)?).woff2",
};
