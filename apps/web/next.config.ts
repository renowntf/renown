import "@renown/env/web";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
	transpilePackages: ["shiki", "@renown/game-data"],
	typedRoutes: true,
};

export default nextConfig;
