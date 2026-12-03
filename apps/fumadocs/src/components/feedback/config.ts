import { gitConfig } from "@/lib/shared";

/**
 * Docs feedback is filed as a GitHub issue. It needs a token that may create
 * issues in the target repository (a fine-grained token with "Issues: write"):
 *
 * - DOCS_FEEDBACK_GITHUB_TOKEN: the token. Without it the feedback UI is hidden.
 * - DOCS_FEEDBACK_GITHUB_REPO: optional "owner/name", defaults to the docs repo.
 *
 * Docs pages are prerendered, so set both at build time as well as at runtime.
 */
export function getFeedbackConfig() {
	const token = process.env.DOCS_FEEDBACK_GITHUB_TOKEN?.trim();
	if (!token) {
		return null;
	}
	const repo =
		process.env.DOCS_FEEDBACK_GITHUB_REPO?.trim() ||
		`${gitConfig.user}/${gitConfig.repo}`;
	return { repo, token };
}

export function isFeedbackEnabled() {
	return getFeedbackConfig() !== null;
}
