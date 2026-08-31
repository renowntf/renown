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
		],
	},
	reactCompiler: true,
	transpilePackages: ["shiki", "@renown/game-data"],
	typedRoutes: true,
};

export default nextConfig;
