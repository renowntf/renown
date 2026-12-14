// Who has code in Renown: every GitHub account with a commit on the default
// branch of a public, non-fork repo of the renowntf organisation (GitHub's
// contributors list) or a pull request merged into one. Public data: a token
// only raises GitHub's rate limit. No list is kept by hand.

export const GITHUB_ORG = "renowntf";
const API = "https://api.github.com";
const PAGE = 100;
/** More pages than this per list is a runaway, not an organisation. */
const MAX_PAGES = 20;
const TIMEOUT_MS = 10_000;
/** An answer is reused this long, so a burst of links asks GitHub once. */
export const CONTRIBUTORS_KEEP_MS = 10 * 60_000;

export type GithubFetch = (url: string, init: RequestInit) => Promise<Response>;

export interface GithubReader {
	fetch: GithubFetch;
	token?: string;
}

/** GitHub ids (as text) and how many commits and merged pull requests each
 *  has in the org. */
export type Contributors = ReadonlyMap<string, number>;

async function readList(
	reader: GithubReader,
	path: string
): Promise<unknown[]> {
	const rows: unknown[] = [];
	for (let page = 1; page <= MAX_PAGES; page++) {
		const separator = path.includes("?") ? "&" : "?";
		const response = await reader.fetch(
			`${API}${path}${separator}per_page=${PAGE}&page=${page}`,
			{
				headers: {
					accept: "application/vnd.github+json",
					"user-agent": "renown.tf",
					"x-github-api-version": "2022-11-28",
					...(reader.token ? { authorization: `Bearer ${reader.token}` } : {}),
				},
				signal: AbortSignal.timeout(TIMEOUT_MS),
			}
		);
		// An empty repository has no contributors list.
		if (response.status === 204) {
			return rows;
		}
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

/** Reads every contributor of the org's public repos. Throws when GitHub
 *  does not answer, so a failed read never takes a badge away. */
export async function readOrgContributors(
	reader: GithubReader
): Promise<Contributors> {
	const repos = await readList(reader, `/orgs/${GITHUB_ORG}/repos?type=public`);
	const counts = new Map<string, number>();
	for (const value of repos) {
		const repo = record(value);
		if (
			!repo ||
			repo.fork === true ||
			repo.private === true ||
			typeof repo.name !== "string"
		) {
			continue;
		}
		const name = encodeURIComponent(repo.name);
		const people = await readList(
			reader,
			`/repos/${GITHUB_ORG}/${name}/contributors`
		);
		for (const person of people.map(record)) {
			const commits = person?.contributions;
			if (typeof commits === "number" && commits > 0) {
				add(counts, person, commits);
			}
		}
		// A merged pull request counts even when its commits carry an email
		// GitHub does not tie to the account (squash merges, other emails).
		const pulls = await readList(
			reader,
			`/repos/${GITHUB_ORG}/${name}/pulls?state=closed`
		);
		for (const pull of pulls.map(record)) {
			if (typeof pull?.merged_at === "string") {
				add(counts, record(pull.user), 1);
			}
		}
	}
	return counts;
}

function add(
	counts: Map<string, number>,
	person: Record<string, unknown> | null,
	amount: number
): void {
	const id = person?.id;
	if (person?.type === "User" && typeof id === "number") {
		const key = String(id);
		counts.set(key, (counts.get(key) ?? 0) + amount);
	}
}

/** What a GitHub `pull_request` webhook says, once its signature is checked. */
export interface MergedPull {
	authorId: string;
	login: string;
}

/**
 * The author of a pull request merged into a public renowntf repo, from a
 * `pull_request` event's body, or null for any other event.
 */
export function mergedPullOf(
	event: string | undefined,
	body: unknown
): MergedPull | null {
	const root = record(body);
	const pull = record(root?.pull_request);
	const repo = record(root?.repository);
	const owner = record(repo?.owner);
	const user = record(pull?.user);
	if (
		event !== "pull_request" ||
		root?.action !== "closed" ||
		pull?.merged !== true ||
		repo?.private !== false ||
		repo?.fork === true ||
		typeof owner?.login !== "string" ||
		owner.login.toLowerCase() !== GITHUB_ORG ||
		user?.type !== "User" ||
		typeof user.id !== "number" ||
		typeof user.login !== "string"
	) {
		return null;
	}
	return { authorId: String(user.id), login: user.login };
}

let kept: { at: number; contributors: Contributors } | null = null;

/** The org's contributors, read again once the kept answer is old. */
export async function orgContributors(
	reader: GithubReader,
	now: number
): Promise<Contributors> {
	if (kept && now - kept.at < CONTRIBUTORS_KEEP_MS) {
		return kept.contributors;
	}
	const contributors = await readOrgContributors(reader);
	kept = { at: now, contributors };
	return contributors;
}

/** Forgets the kept answer (tests). */
export function forgetOrgContributors(): void {
	kept = null;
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
		headers: {
			accept: "application/vnd.github+json",
			"user-agent": "renown.tf",
			"x-github-api-version": "2022-11-28",
			...(reader.token ? { authorization: `Bearer ${reader.token}` } : {}),
		},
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
