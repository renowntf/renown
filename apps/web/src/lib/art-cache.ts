/**
 * How long the edge (Cloudflare) may hand out the art in public/assets
 * without asking the web server. These files keep their name when they
 * change, so browsers ask for them on every visit (max-age=0), and the edge
 * passed each of those questions on: thousands in a few seconds on a busy
 * page (#322). A minute at the edge takes nearly all of them away, and
 * changed art still shows a minute after its deploy at the latest.
 *
 * Browsers never see this header: only Cloudflare reads it. The two TF2
 * fonts have a longer time of their own (font-cache.ts).
 *
 * Sent by next.config.ts headers().
 */
export const ART_EDGE_RULE = {
	headers: [{ key: "Cloudflare-CDN-Cache-Control", value: "max-age=60" }],
	source: "/assets/:file((?!tf2/tf2-).*)",
};
