import "@renown/env/web";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { imageBuildConfig } from "@renown/config/next-image-build.mjs";
import type { NextConfig } from "next";

import { AOT_REDIRECTS } from "./src/lib/aot-addresses";
import { ART_EDGE_RULE } from "./src/lib/art-cache";
import { dayVersion, isCommit, readBuildStamp } from "./src/lib/build-stamp";
import { FONT_CACHE_RULE } from "./src/lib/font-cache";
import { FRAME_HEADERS_RULE } from "./src/lib/frame-headers";
import {
	COMMUNITY_REDIRECTS,
	LOCKER_REDIRECTS,
	MATCH_REDIRECTS,
	PICK_REDIRECTS,
	PLAY_REDIRECTS,
	RUN_LINK_REDIRECTS,
} from "./src/lib/old-addresses";
import {
	PICTURE_CACHE_SECONDS,
	PICTURE_REWRITE,
	pictureEdgeRules,
	picturePath,
} from "./src/lib/picture-cache";
import { STORE_REDIRECTS } from "./src/lib/store-addresses";

const DOCS_URL = (
	process.env.NEXT_PUBLIC_DOCS_URL ?? "https://docs.renown.tf"
).replace(/\/$/, "");

/**
 * This build's id: Next's own build id (generateBuildId), the id in the page
 * and in /version.json, and the name of the service worker's stores
 * (src/lib/build-id.ts). A deploy passes the git commit as RENOWN_BUILD_ID
 * (a build argument of infra/dokploy/Dockerfile.web); without it every build
 * makes a random one, so every deploy still reaches returning visitors. Set
 * in the environment the first time this file is read, so the build workers
 * Next starts later read the same id.
 */
process.env.RENOWN_BUILD_ID ||= `${Date.now().toString(36)}${Math.random()
	.toString(36)
	.slice(2, 8)}`;
const BUILD_ID = process.env.RENOWN_BUILD_ID;

/**
 * The commit this build was made from, its version name and the time of the
 * build, for the system menu's "Version · Build" line and /version.json
 * (src/lib/build-id.ts). The commit is the one `git archive` wrote into
 * build-stamp.txt, else RENOWN_BUILD_ID when that is a commit; a build from
 * a checkout has none. The version is the commit's day in UTC, else the
 * build's. Set once, like the build id, so every build worker reads the same.
 */
if (!process.env.RENOWN_BUILT_AT) {
	const stampFile = join(process.cwd(), "build-stamp.txt");
	const stamp = existsSync(stampFile)
		? readBuildStamp(readFileSync(stampFile, "utf8"))
		: null;
	const builtAt = new Date();
	const idCommit = isCommit(BUILD_ID) ? BUILD_ID : "";
	process.env.RENOWN_BUILT_AT = builtAt.toISOString();
	process.env.RENOWN_BUILD_COMMIT = stamp?.commit ?? idCommit;
	process.env.RENOWN_BUILD_VERSION = dayVersion(stamp?.committedAt ?? builtAt);
}

/**
 * The address of the resized pictures, which names the art in public/
 * (src/lib/picture-cache.ts). Set once, like the build id: the build workers
 * then need not read the art again.
 */
process.env.RENOWN_PICTURE_PATH ||= picturePath(join(process.cwd(), "public"));
const PICTURE_PATH = process.env.RENOWN_PICTURE_PATH;
const PICTURE_EDGE_RULES = pictureEdgeRules(PICTURE_PATH);

const nextConfig: NextConfig = {
	// Lower-memory settings for the Docker image build (infra/dokploy).
	...imageBuildConfig(),
	// No AGENTS.md written by `next dev`: this repo keeps no agent files.
	agentRules: false,
	// Inlined into the code at build time (src/lib/build-id.ts).
	env: {
		RENOWN_BUILD_COMMIT: process.env.RENOWN_BUILD_COMMIT,
		RENOWN_BUILD_ID: BUILD_ID,
		RENOWN_BUILD_VERSION: process.env.RENOWN_BUILD_VERSION,
		RENOWN_BUILT_AT: process.env.RENOWN_BUILT_AT,
		RENOWN_PICTURE_PATH: PICTURE_PATH,
		// "1": the kill switch, a worker that removes itself
		// (infra/dokploy/README.md, "Caching").
		RENOWN_SW_OFF: process.env.RENOWN_SW_OFF === "1" ? "1" : "",
	},
	generateBuildId: () => BUILD_ID,
	// No other site may frame a page (src/lib/frame-headers.ts), the TF2 fonts
	// are kept (src/lib/font-cache.ts), the edge keeps the art for a minute
	// (src/lib/art-cache.ts) and only this build's resized pictures
	// (src/lib/picture-cache.ts).
	async headers() {
		return [
			FRAME_HEADERS_RULE,
			FONT_CACHE_RULE,
			ART_EDGE_RULE,
			...PICTURE_EDGE_RULES,
		];
	},
	images: {
		minimumCacheTTL: PICTURE_CACHE_SECONDS,
		path: PICTURE_PATH,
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
	// A source map beside each built file, so staff read a player's error
	// stack in the source (src/lib/trace/source-map.ts). The code is public
	// on GitHub already.
	productionBrowserSourceMaps: true,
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
			// /locker, the old name of the Loadout's cosmetics shelves.
			...LOCKER_REDIRECTS,
			// /store, the Store's name, to the Store (Mann Co., /mann-co).
			...STORE_REDIRECTS,
			// /community, the boss fight's old page, to its dialog on Contracts.
			...COMMUNITY_REDIRECTS,
			// /attack-on-teufort, a copy of the AOT site, to the AOT site itself.
			...AOT_REDIRECTS,
			// /expeditions, a second address for a playlist, to its Play page.
			...PLAY_REDIRECTS,
			// /match with no run named, to Records.
			...MATCH_REDIRECTS,
			// /m/<run>, the link the game writes in chat, to the run's report.
			...RUN_LINK_REDIRECTS,
			// /pick outside the game's window, to the Gauntlet's Play page.
			...PICK_REDIRECTS,
		];
	},
	// The resized pictures' address to Next's optimizer (picture-cache.ts).
	async rewrites() {
		return { afterFiles: [], beforeFiles: [PICTURE_REWRITE], fallback: [] };
	},
	transpilePackages: ["shiki", "@renown/game-data"],
	typedRoutes: true,
};

export default nextConfig;
