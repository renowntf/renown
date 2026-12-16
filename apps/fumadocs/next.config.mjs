import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { createMDX } from "fumadocs-mdx/next";

// Shared with apps/web. Relative, because the docs app does not depend on the
// @renown/config workspace package.
import { imageBuildConfig } from "../../packages/config/next-image-build.mjs";

const withMDX = createMDX();
const appRoot = dirname(fileURLToPath(import.meta.url));

/*
 * fumadocs-ui (the base-ui build) and this app resolve two copies of
 * fumadocs-core, with different peer hashes. The link and framework context
 * must be one module, or links inside the API reference and other fumadocs
 * parts lose the Next router. Point every import at fumadocs-ui's copy, as
 * Ryu's docs do.
 */
const uiRequire = createRequire(
	createRequire(import.meta.url).resolve("fumadocs-ui/package.json")
);
const frameworkAliases = Object.fromEntries(
	[
		"fumadocs-core/framework",
		"fumadocs-core/framework/next",
		"fumadocs-core/link",
		"fumadocs-core/dynamic-link",
	].map((specifier) => [specifier, uiRequire.resolve(specifier)])
);

/** @type {import('next').NextConfig} */
const config = {
	// Lower-memory settings for the Docker image build (infra/dokploy).
	...imageBuildConfig(),
	// No AGENTS.md written by `next dev`: this repo keeps no agent files.
	agentRules: false,
	// Self-contained server bundle for the docs Docker image
	// (infra/dokploy/Dockerfile.docs). The workspace root is two levels up.
	output: "standalone",
	outputFileTracingRoot: join(appRoot, "../.."),
	reactStrictMode: true,
	// The API reference has one page per route and no page of its own, so its
	// folder address goes to the first route (the Status group comes first).
	redirects: async () => [
		{
			destination: "/docs/api/status/getRoot",
			permanent: false,
			source: "/docs/api",
		},
	],
	// The own-link rule shared with renown.tf (game-data own-links.ts) ships
	// as TypeScript source.
	transpilePackages: ["@renown/game-data"],
	turbopack: {
		resolveAlias: Object.fromEntries(
			Object.entries(frameworkAliases).map(([specifier, path]) => [
				specifier,
				`./${relative(appRoot, path).replaceAll("\\", "/")}`,
			])
		),
	},
	webpack(webpackConfig) {
		for (const [specifier, path] of Object.entries(frameworkAliases)) {
			webpackConfig.resolve.alias[`${specifier}$`] = path;
		}
		return webpackConfig;
	},
};

export default withMDX(config);
