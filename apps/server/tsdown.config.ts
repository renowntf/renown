import { defineConfig } from "tsdown";

export default defineConfig({
	clean: true,
	deps: {
		alwaysBundle: [/@renown\/.*/, /^discord\//, "@amajorai/gamecloud"],
		neverBundle: ["mongodb"],
	},
	entry: "./src/index.ts",
	format: "esm",
	outDir: "./dist",
	// Readable API stacks in the trace store: node runs with
	// --enable-source-maps (infra/dokploy/Dockerfile.server).
	sourcemap: true,
});
