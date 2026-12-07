import "@renown/env/web";
import { imageBuildConfig } from "@renown/config/next-image-build.mjs";
import type { NextConfig } from "next";

const DOCS_URL = (
	process.env.NEXT_PUBLIC_DOCS_URL ?? "https://docs.renown.tf"
).replace(/\/$/, "");

/**
 * This build's id: Next's own build id, the name of the service worker's
 * stores and the version in the URL of the site's icons and models
 * (src/lib/build-id.ts). A new one for every build, so every deploy reaches
 * returning visitors. Set in the environment the first time this file is
 * read, so the build workers Next starts later read the same id. A deploy
 * can set RENOWN_BUILD_ID itself (a commit SHA, for one).
 */
process.env.RENOWN_BUILD_ID ||= `${Date.now().toString(36)}${Math.random()
	.toString(36)
	.slice(2, 8)}`;
const BUILD_ID = process.env.RENOWN_BUILD_ID;

/** Asked again on every load: an answer that changes with a deploy. */
const REVALIDATE = "no-cache";
/** A file whose URL carries the build id: the same URL never changes. */
const IMMUTABLE = "public, max-age=31536000, immutable";

const nextConfig: NextConfig = {
	// Lower-memory settings for the Docker image build (infra/dokploy).
	...imageBuildConfig(),
	// TEMP (Designer preview build, revert): a separate build folder.
	distDir: process.env.NEXT_DIST_DIR || ".next",
	// Inlined into the code at build time (src/lib/build-id.ts).
	env: { RENOWN_BUILD_ID: BUILD_ID },
	generateBuildId: () => BUILD_ID,
	// Cloudflare and the browser keep nothing a deploy changes under the same
	// URL: pages, the service worker and unversioned files are asked again
	// on every load (a 304 when unchanged). Built code (/_next/static) keeps
	// Next's own immutable header, resized images Next's own.
	async headers() {
		return [
			{
				headers: [{ key: "Cache-Control", value: REVALIDATE }],
				source: "/((?!_next/static/|_next/image).*)",
			},
			{
				// "private" too: Cloudflare keeps its 4 h Browser Cache TTL off a
				// private answer (infra/dokploy/README.md, "Caching").
				headers: [
					{ key: "Cache-Control", value: `private, ${REVALIDATE}` },
					{ key: "Service-Worker-Allowed", value: "/" },
				],
				source: "/sw.js",
			},
			{
				// A "v" names the build (src/lib/build-id.ts versioned).
				headers: [{ key: "Cache-Control", value: IMMUTABLE }],
				has: [{ key: "v", type: "query" }],
				source: "/:folder(assets|icons|sw)/:path*",
			},
		];
	},
	images: {
		remotePatterns: [
			{
				hostname: "wiki.teamfortress.com",
				pathname: "/w/images/**",
				protocol: "https",
			},
			{
				hostname: "avatars.fastly.steamstatic.com",
				pathname: "/**",
				protocol: "https",
			},
			{
				hostname: "avatars.steamstatic.com",
				pathname: "/**",
				protocol: "https",
			},
			{
				hostname: "steamcdn-a.akamaihd.net",
				pathname: "/steamcommunity/public/images/avatars/**",
				protocol: "https",
			},
		],
	},
	reactCompiler: true,
	// renown.tf/docs is the field manual's address on the main site; the
	// manual itself runs on its own host (apps/fumadocs), as Ryu's and
	// Alchemy's docs do. Temporary redirects, so the address can move later.
	async redirects() {
		return [
			{ destination: `${DOCS_URL}/docs`, permanent: false, source: "/docs" },
			{
				destination: `${DOCS_URL}/docs/:path*`,
				permanent: false,
				source: "/docs/:path*",
			},
		];
	},
	transpilePackages: ["shiki", "@renown/game-data"],
	typedRoutes: true,
};

export default nextConfig;
