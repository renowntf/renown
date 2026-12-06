export const appName = "Renown";
export const appDescription =
	"The player and server guide for Renown, a persistent co-op game layer for Team Fortress 2.";
export const docsRoute = "/docs";
export const docsImageRoute = "/og/docs";
export const docsContentRoute = "/llms.mdx/docs";

/**
 * Absolute origin of the docs site, used for canonical URLs, the sitemap,
 * robots.txt, JSON-LD and the llms files. Set NEXT_PUBLIC_SITE_URL at build
 * time when the docs are served from another host.
 */
export const siteUrl = (
	process.env.NEXT_PUBLIC_SITE_URL ?? "https://docs.renown.tf"
).replace(/\/+$/, "");

interface GitConfig {
	branch: string;
	contentDir: string;
	isPublic: boolean;
	repo: string;
	user: string;
}

/** isPublic is a switch: the GitHub links come back when it is true. */
export const gitConfig: GitConfig = {
	branch: "main",
	/** The docs folder inside the monorepo. */
	contentDir: "apps/fumadocs/content/docs",
	/**
	 * The repository is private for now. While it is, readers get no
	 * "Open in GitHub" link, because it would only lead them to a 404.
	 */
	isPublic: false,
	repo: "renown",
	user: "jiaweing",
};

/** The page's source file on GitHub, or undefined while the repo is private. */
export function githubSourceUrl(pagePath: string): string | undefined {
	if (!gitConfig.isPublic) {
		return undefined;
	}
	return `https://github.com/${gitConfig.user}/${gitConfig.repo}/blob/${gitConfig.branch}/${gitConfig.contentDir}/${pagePath}`;
}

/** Ask AI is off unless the docs service has an OpenRouter key (server only). */
export function isAskAIEnabled(): boolean {
	return Boolean(process.env.OPENROUTER_API_KEY);
}
