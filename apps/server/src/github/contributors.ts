// Who has code in Renown: the author of a pull request merged into
// renowntf/renown, keyed by the numeric GitHub id (a login can be renamed or
// reused). A commit pushed straight to a branch does not count, and neither
// do bots or coding agents' accounts. Each merged pull request is kept once
// (github/merged-pulls.ts), from GitHub's signed webhook, a re-check every
// six hours and a one-time read of the whole history. Public data: a token
// only raises GitHub's rate limit. No list is kept by hand.

export const CONTRIBUTOR_REPO = "renowntf/renown";
const API = "https://api.github.com";
const PAGE = 100;
/** The re-check reads the most recently updated closed pull requests. */
export const RECHECK_PAGES = 3;
/** The one-time read of the whole history; more is a runaway. */
export const BACKFILL_PAGES = 50;
const TIMEOUT_MS = 10_000;

/** Coding agents that open pull requests from an account GitHub calls a
 *  User. Lower case; `[bot]` logins and Bot accounts are left out anyway. */
const AGENT_LOGINS = new Set([
	"claude",
	"codegen-sh",
	"codex",
	"copilot",
	"copilot-swe-agent",
	"cursor-agent",
	"devin-ai-integration",
	"google-labs-jules",
	"openhands-agent",
	"sweep-ai",
]);

export type GithubFetch = (url: string, init: RequestInit) => Promise<Response>;

export interface GithubReader {
	fetch: GithubFetch;
	token?: string;
}

/** One pull request merged into renowntf/renown, by a person. */
export interface MergedPull {
	authorId: string;
	login: string;
	mergedAt: Date;
	number: number;
	repo: string;
}

function headers(reader: GithubReader): Record<string, string> {
	return {
		accept: "application/vnd.github+json",
		"user-agent": "renown.tf",
		"x-github-api-version": "2022-11-28",
		...(reader.token ? { authorization: `Bearer ${reader.token}` } : {}),
	};
}

async function readList(
	reader: GithubReader,
	path: string,
	pages: number
): Promise<unknown[]> {
	const rows: unknown[] = [];
	for (let page = 1; page <= pages; page++) {
		const separator = path.includes("?") ? "&" : "?";
		const response = await reader.fetch(
			`${API}${path}${separator}per_page=${PAGE}&page=${page}`,
			{ headers: headers(reader), signal: AbortSignal.timeout(TIMEOUT_MS) }
		);
		if (!response.ok) {
			throw new Error(`GitHub answered ${response.status} for ${path}`);
		}
		const body: unknown = await response.json();
		if (!Array.isArray(body)) {
			throw new Error(`GitHub sent no list for ${path}`);
		}
		rows.push(...body);
		if (body.length < PAGE) {
			return rows;
		}
	}
	return rows;
}

function record(value: unknown): Record<string, unknown> | null {
	return typeof value === "object" && value !== null
		? (value as Record<string, unknown>)
		: null;
}

/** A person, not a bot or a coding agent: the only authors that count. */
export function isPerson(user: unknown): user is { id: number; login: string } {
	const found = record(user);
	const login = found?.login;
	return (
		found?.type === "User" &&
		typeof found.id === "number" &&
		Number.isSafeInteger(found.id) &&
		found.id > 0 &&
		typeof login === "string" &&
		!login.toLowerCase().endsWith("[bot]") &&
		!AGENT_LOGINS.has(login.toLowerCase())
	);
}

/** A merged pull request of renowntf/renown by a person, or null. */
function mergedOf(pull: Record<string, unknown> | null): MergedPull | null {
	const user = pull?.user;
	const mergedAt =
		typeof pull?.merged_at === "string" ? new Date(pull.merged_at) : null;
	if (
		!(pull && mergedAt) ||
		Number.isNaN(mergedAt.getTime()) ||
		typeof pull.number !== "number" ||
		!Number.isSafeInteger(pull.number) ||
		!isPerson(user)
	) {
		return null;
	}
	return {
		authorId: String(user.id),
		login: user.login,
		mergedAt,
		number: pull.number,
		repo: CONTRIBUTOR_REPO,
	};
}

/**
 * Reads the merged pull requests of renowntf/renown, newest change first, up
 * to `pages` pages of closed ones. Throws when GitHub does not answer, so a
 * failed read never changes a badge.
 */
export async function readMergedPulls(
	reader: GithubReader,
	pages: number
): Promise<MergedPull[]> {
	const pulls = await readList(
		reader,
		`/repos/${CONTRIBUTOR_REPO}/pulls?state=closed&sort=updated&direction=desc`,
		pages
	);
	return pulls.flatMap((pull) => mergedOf(record(pull)) ?? []);
}

/**
 * The pull request a GitHub `pull_request` webhook says was merged into
 * renowntf/renown by a person, or null for any other event.
 */
export function mergedPullOf(
	event: string | undefined,
	body: unknown
): MergedPull | null {
	const root = record(body);
	const repo = record(root?.repository);
	if (
		event !== "pull_request" ||
		root?.action !== "closed" ||
		typeof repo?.full_name !== "string" ||
		repo.full_name.toLowerCase() !== CONTRIBUTOR_REPO ||
		repo.private === true ||
		repo.fork === true
	) {
		return null;
	}
	const pull = record(root.pull_request);
	return pull?.merged === true ? mergedOf(pull) : null;
}

/** The login of a GitHub account by its id, or null when GitHub has none. */
export async function readGithubLogin(
	reader: GithubReader,
	githubId: string
): Promise<string | null> {
	if (!/^[0-9]{1,20}$/.test(githubId)) {
		return null;
	}
	const response = await reader.fetch(`${API}/user/${githubId}`, {
		headers: headers(reader),
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
	if (response.status === 404) {
		return null;
	}
	if (!response.ok) {
		throw new Error(`GitHub answered ${response.status} for a user`);
	}
	const login = record(await response.json())?.login;
	return typeof login === "string" && /^[A-Za-z0-9-]{1,39}$/.test(login)
		? login
		: null;
}
