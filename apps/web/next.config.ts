import "@renown/env/web";
import { imageBuildConfig } from "@renown/config/next-image-build.mjs";
import type { NextConfig } from "next";

import {
	IMMUTABLE_CACHE_CONTROL,
	REVALIDATE_CACHE_CONTROL,
	WORKER_CACHE_CONTROL,
} from "./src/lib/cache-control";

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

const nextConfig: NextConfig = {
	// Lower-memory settings for the Docker image build (infra/dokploy).
	...imageBuildConfig(),
	// TEMP (Designer preview build, revert): a separate build folder.
	distDir: process.env.NEXT_DIST_DIR || ".next",
	// Inlined into the code at build time (src/lib/build-id.ts).
	env: {
		RENOWN_BUILD_ID: BUILD_ID,
		// "1": the kill switch, a worker that removes itself (README "Caching").
		RENOWN_SW_OFF: process.env.RENOWN_SW_OFF === "1" ? "1" : "",
	},
	generateBuildId: () => BUILD_ID,
	// Cloudflare and the browser keep nothing a deploy changes under the same
	// URL: unversioned files are asked again on every load (a 304 when
	// unchanged). Pages get their header in src/proxy.ts. Built code
	// (/_next/static) keeps Next's own immutable header, resized images
	// Next's own. Later rules win.
	async headers() {
		return [
			{
				headers: [{ key: "Cache-Control", value: REVALIDATE_CACHE_CONTROL }],
				source: "/((?!_next/static/|_next/image).*)",
			},
			{
				headers: [
					{ key: "Cache-Control", value: WORKER_CACHE_CONTROL },
					{ key: "Service-Worker-Allowed", value: "/" },
				],
				source: "/sw.js",
			},
			{
				headers: [{ key: "Cache-Control", value: WORKER_CACHE_CONTROL }],
				source: "/version.json",
			},
			{
				// A "v" names the build (src/lib/build-id.ts versioned).
				has: [{ key: "v", type: "query" }],
				headers: [{ key: "Cache-Control", value: IMMUTABLE_CACHE_CONTROL }],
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
