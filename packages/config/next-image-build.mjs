/**
 * Next build settings for the Docker images in infra/dokploy. The Dockerfiles
 * set RENOWN_IMAGE_BUILD=1 and run `next build --webpack`; local and CI builds
 * keep Next's defaults (Turbopack).
 *
 * The images are built on the same host that serves renown.tf, so each cold
 * build must fit in 3 GiB. On build-1 (8 cores) a Turbopack build of the web
 * app held 5.0 to 5.6 GiB of anonymous memory, and Turbopack keeps its whole
 * graph in the main process while the static pages are generated, so fewer
 * threads only brought it to 3.0 GiB. Webpack compiles in a build worker that
 * exits before static generation: 2.2 GiB (web) and 2.4 GiB (docs) at peak.
 * - output "standalone": the image ships the traced server, not the
 *   workspace's node_modules.
 * - typescript.ignoreBuildErrors: no TypeScript pass inside the image build.
 *   Types are checked by the repo checks (`check-types`, `types:check` in
 *   apps/fumadocs) before anything lands.
 * - experimental.cpus: two workers for page data and static pages (one per
 *   core less one by default).
 * - experimental.webpackBuildWorker: compile in a worker process, so its
 *   memory is freed before static generation. On by default, but off when the
 *   app has its own `webpack()` hook, as apps/fumadocs does.
 * - experimental.webpackMemoryOptimizations: webpack trades build speed for
 *   a lower peak.
 *
 * @typedef {{
 *   experimental?: {
 *     cpus: number,
 *     webpackBuildWorker: boolean,
 *     webpackMemoryOptimizations: boolean,
 *   },
 *   output?: "standalone",
 *   typescript?: { ignoreBuildErrors: boolean },
 * }} ImageBuildConfig
 * @param {Record<string, string | undefined>} env
 * @returns {ImageBuildConfig}
 */
export function imageBuildConfig(env = process.env) {
	if (env.RENOWN_IMAGE_BUILD !== "1") {
		return {};
	}
	return {
		experimental: {
			cpus: 2,
			webpackBuildWorker: true,
			webpackMemoryOptimizations: true,
		},
		output: "standalone",
		typescript: { ignoreBuildErrors: true },
	};
}
