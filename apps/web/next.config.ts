import "@renown/env/web";
import { imageBuildConfig } from "@renown/config/next-image-build.mjs";
import type { NextConfig } from "next";

const DOCS_URL = (
	process.env.NEXT_PUBLIC_DOCS_URL ?? "https://docs.renown.tf"
).replace(/\/$/, "");

const nextConfig: NextConfig = {
	// Lower-memory settings for the Docker image build (infra/dokploy).
	...imageBuildConfig(),
	// TEMP (Designer preview build, revert): a separate build folder.
	distDir: process.env.NEXT_DIST_DIR || ".next",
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
