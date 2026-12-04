/**
 * Next build settings for the Docker images in infra/dokploy. The Dockerfiles
 * set RENOWN_IMAGE_BUILD=1; local and CI builds keep Next's defaults.
 *
 * The images are built on the same host that serves renown.tf. At Next's
 * defaults one cold web build peaked at 5.5 GiB, so these settings trade build
 * speed for a lower peak:
 * - output "standalone": the image ships the traced server, not the
 *   workspace's node_modules.
 * - typescript.ignoreBuildErrors: the Dockerfile runs `tsc --noEmit` as its
 *   own step before `next build`, so the types are still checked, but not
 *   while Next holds the compiled app in memory.
 * - experimental.cpus: workers for page data and static pages (one per core
 *   less one by default).
 * - turbopackPluginRuntimeStrategy "workerThreads": Babel and PostCSS loaders
 *   run in threads of one process, not in a pool of Node processes.
 *
 * @typedef {{
 *   experimental?: { cpus: number, turbopackPluginRuntimeStrategy: "workerThreads" },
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
		experimental: { cpus: 2, turbopackPluginRuntimeStrategy: "workerThreads" },
		output: "standalone",
		typescript: { ignoreBuildErrors: true },
	};
}
