import { defineConfig } from "tsdown";

export default defineConfig({
	clean: true,
	deps: {
		alwaysBundle: [/@renown\/.*/],
		neverBundle: ["mongodb"],
	},
	entry: "./src/index.ts",
	format: "esm",
	outDir: "./dist",
});
