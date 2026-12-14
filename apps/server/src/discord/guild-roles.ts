// The Renown bot's few calls on Renown's Discord server (DISCORD_GUILD_ID),
// with its token (DISCORD_BOT_TOKEN): read a member, read the roles, give and
// take the roles Renown manages, and make one of those roles when it is
// missing. Roles only ever go from Renown to Discord here; what is read back
// (a member's boost) never grants anything on the site but a cosmetic title.
// The token goes in the Authorization header only: never in a log or error.

const API = "https://discord.com/api/v10";
const TIMEOUT_MS = 10_000;
/** A rate-limit wait longer than this is not waited out: the next round. */
const MAX_RETRY_WAIT_MS = 5000;
const ADMINISTRATOR = 1n << 3n;
const MANAGE_ROLES = 1n << 28n;
const SNOWFLAKE = /^[0-9]{15,21}$/;

/** The roles Renown gives, by what earns them. Names as in the server. */
export const MANAGED_ROLES = {
	contributor: "Renown Contributor",
	staff: "Renown Staff",
} as const;
export type ManagedRole = keyof typeof MANAGED_ROLES;
export const MANAGED_ROLE_KEYS = Object.keys(MANAGED_ROLES) as ManagedRole[];

export type DiscordFetch = (
	url: string,
	init: RequestInit
) => Promise<Response>;

export interface DiscordBot {
	fetch: DiscordFetch;
	guildId: string;
	token: string;
	/** Waits between a 429 and its retry (tests pass a no-op). */
	wait?: (ms: number) => Promise<void>;
}

/** The bot while its token and server are both set, else null. */
export function discordBotOf(
	values: { DISCORD_BOT_TOKEN?: string; DISCORD_GUILD_ID?: string },
	fetchImpl: DiscordFetch
): DiscordBot | null {
	const token = values.DISCORD_BOT_TOKEN?.trim().replace(/^Bot\s+/i, "") ?? "";
	const guildId = values.DISCORD_GUILD_ID?.trim() ?? "";
	return token && SNOWFLAKE.test(guildId)
		? { fetch: fetchImpl, guildId, token }
		: null;
}

async function call(
	bot: DiscordBot,
	method: string,
	path: string,
	body?: unknown
): Promise<Response> {
	for (let attempt = 0; ; attempt++) {
		const response = await bot.fetch(`${API}${path}`, {
			body: body === undefined ? undefined : JSON.stringify(body),
			headers: {
				authorization: `Bot ${bot.token}`,
				...(body === undefined ? {} : { "content-type": "application/json" }),
				"user-agent": "DiscordBot (https://renown.tf, 1)",
				"x-audit-log-reason": "Renown account link",
			},
			method,
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (response.status !== 429 || attempt > 0) {
			return response;
		}
		const retry = Number(
			(
				(await response.json().catch(() => null)) as {
					retry_after?: unknown;
				} | null
			)?.retry_after
		);
		const waitMs = Number.isFinite(retry)
			? Math.ceil(retry * 1000)
			: MAX_RETRY_WAIT_MS + 1;
		if (waitMs > MAX_RETRY_WAIT_MS) {
			return response;
		}
		await (bot.wait ?? ((ms) => new Promise((done) => setTimeout(done, ms))))(
			waitMs
		);
	}
}

async function readJson(bot: DiscordBot, path: string): Promise<unknown> {
	const response = await call(bot, "GET", path);
	if (!response.ok) {
		throw new Error(`Discord answered ${response.status} for a read`);
	}
	return await response.json();
}

interface GuildRole {
	id: string;
	managed: boolean;
	name: string;
	permissions: bigint;
	position: number;
}

export interface GuildMember {
	/** Boosting the server now. */
	booster: boolean;
	roles: string[];
}

function rolesOf(value: unknown): GuildRole[] {
	return Array.isArray(value)
		? value.flatMap((row) => {
				const role = row as Record<string, unknown>;
				return typeof role.id === "string" &&
					typeof role.name === "string" &&
					typeof role.position === "number"
					? [
							{
								id: role.id,
								managed: role.managed === true,
								name: role.name,
								permissions: BigInt(
									typeof role.permissions === "string" ? role.permissions : "0"
								),
								position: role.position,
							},
						]
					: [];
			})
		: [];
}

/** A member of the server, or null when the user is not in it. */
export async function readGuildMember(
	bot: DiscordBot,
	userId: string
): Promise<GuildMember | null> {
	if (!SNOWFLAKE.test(userId)) {
		return null;
	}
	const response = await call(
		bot,
		"GET",
		`/guilds/${bot.guildId}/members/${userId}`
	);
	if (response.status === 404) {
		return null;
	}
	if (!response.ok) {
		throw new Error(`Discord answered ${response.status} for a member`);
	}
	const body = (await response.json()) as {
		premium_since?: unknown;
		roles?: unknown;
	};
	return {
		booster:
			typeof body.premium_since === "string" && body.premium_since !== "",
		roles: Array.isArray(body.roles)
			? body.roles.filter((id): id is string => typeof id === "string")
			: [],
	};
}

/** What the bot may do with the managed roles, read once per round. */
export interface RolePlan {
	/** The bot has Manage Roles (or Administrator) on the server. */
	canManage: boolean;
	/** Each managed role's id, when it exists and sits below the bot's top role. */
	ids: Partial<Record<ManagedRole, string>>;
	/** Managed roles the bot cannot give: missing, or above its own top role. */
	missing: string[];
}

/**
 * Finds the managed roles, makes a missing one when the bot has Manage
 * Roles (no permissions, not shown apart, not mentionable), and says which
 * ones it cannot give.
 */
export async function planRoles(bot: DiscordBot): Promise<RolePlan> {
	const me = (await readJson(bot, "/users/@me")) as { id?: unknown };
	if (typeof me.id !== "string") {
		throw new Error("Discord sent no bot user");
	}
	const [roles, member] = await Promise.all([
		readJson(bot, `/guilds/${bot.guildId}/roles`).then(rolesOf),
		readJson(bot, `/guilds/${bot.guildId}/members/${me.id}`) as Promise<{
			roles?: unknown;
		}>,
	]);
	const own = new Set(Array.isArray(member.roles) ? member.roles : []);
	let permissions = 0n;
	let top = 0;
	for (const role of roles) {
		if (role.id === bot.guildId || own.has(role.id)) {
			permissions |= role.permissions;
			top = Math.max(top, role.position);
		}
	}
	const canManage = (permissions & (ADMINISTRATOR | MANAGE_ROLES)) !== 0n;
	const ids: Partial<Record<ManagedRole, string>> = {};
	const missing: string[] = [];
	for (const key of MANAGED_ROLE_KEYS) {
		const name = MANAGED_ROLES[key];
		let role = roles.find((row) => row.name === name && !row.managed);
		if (!role && canManage) {
			const made = await call(bot, "POST", `/guilds/${bot.guildId}/roles`, {
				hoist: false,
				mentionable: false,
				name,
				permissions: "0",
			});
			role = made.ok ? rolesOf([await made.json()])[0] : undefined;
		}
		if (canManage && role && role.position < top) {
			ids[key] = role.id;
		} else {
			missing.push(name);
		}
	}
	return { canManage, ids, missing };
}

/**
 * Gives and takes the managed roles so the member holds exactly the ones
 * `want` says. Roles Renown does not manage are never touched. Answers how
 * many roles changed.
 */
export async function setManagedRoles(
	bot: DiscordBot,
	plan: RolePlan,
	userId: string,
	held: readonly string[],
	want: Partial<Record<ManagedRole, boolean>>
): Promise<number> {
	let changed = 0;
	for (const key of MANAGED_ROLE_KEYS) {
		const id = plan.ids[key];
		if (!id) {
			continue;
		}
		const has = held.includes(id);
		const should = want[key] === true;
		if (has === should) {
			continue;
		}
		const response = await call(
			bot,
			should ? "PUT" : "DELETE",
			`/guilds/${bot.guildId}/members/${userId}/roles/${id}`
		);
		if (!response.ok) {
			throw new Error(`Discord answered ${response.status} for a role change`);
		}
		changed++;
	}
	return changed;
}
