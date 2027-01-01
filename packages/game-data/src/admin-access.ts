// Who may use which part of the admin portal (renown.tf/admin). The API
// reads the role from the session on every request and checks it against
// these lists (apps/server admin-access.ts); the site asks the API once per
// visit (GET /api/renown/admin/me) and shows only the areas it answers.
//
// - admin: every area, and the only role that grants or takes back `mod`.
// - mod: Overview, Moderation (chat, trace, match ratings), Players and
//   Applications (who may answer which: applications.ts answeredBy) and
//   Creators (Workshop items: workshop-submissions.ts).
//   Support, Season and content, Servers and Team stay admin only.

import { playerNameText } from "./chat";
import { isRecord } from "./lib/numbers";

export const STAFF_ROLES = ["admin", "mod"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const ADMIN_AREAS = [
	"overview",
	"moderation",
	"players",
	"applications",
	"creators",
	"support",
	"season",
	"servers",
	"team",
] as const;
export type AdminArea = (typeof ADMIN_AREAS)[number];

const AREAS_OF: Readonly<Record<StaffRole, readonly AdminArea[]>> = {
	admin: ADMIN_AREAS,
	mod: ["overview", "moderation", "players", "applications", "creators"],
};

/** The staff role of an account's stored role, or null for everyone else. */
export function staffRoleOf(role: unknown): StaffRole | null {
	return role === "admin" || role === "mod" ? role : null;
}

/** The areas a staff role may open. */
export function areasOf(role: StaffRole): readonly AdminArea[] {
	return AREAS_OF[role];
}

/** Whether a staff role may open an area. */
export function mayOpen(role: StaffRole | null, area: AdminArea): boolean {
	return role !== null && AREAS_OF[role].includes(area);
}

/** The longest text of the player search, on the site and on the API: a
 * profile link with all its extras. */
export const PLAYER_QUERY_MAX = 120;

const CUSTOM_LINK =
	/steamcommunity\.com\/id\/([A-Za-z0-9_-]{2,32})(?:[/?#\s]|$)/i;

/** The name in a custom profile link (steamcommunity.com/id/<name>), or null
 * for any other text. Only Steam knows whose name it is. */
export function customLinkName(text: string): string | null {
	return CUSTOM_LINK.exec(text)?.[1] ?? null;
}

/** The most staff actions of one kind an answer of the portal lists: the role
 * changes on the Team page, and each part of the Overview. */
export const STAFF_ACTIONS_MAX = 20;

/** The answer of GET /api/renown/admin/me. */
export interface StaffMe {
	areas: AdminArea[];
	id: string;
	name: string;
	role: StaffRole;
}

const str = (value: unknown): string | null =>
	typeof value === "string" ? value : null;

/** The staff session's answer, or null when it is not one. */
export function parseStaffMe(value: unknown): StaffMe | null {
	if (!isRecord(value)) {
		return null;
	}
	const role = staffRoleOf(value.role);
	const id = str(value.id);
	if (!(role && id && Array.isArray(value.areas))) {
		return null;
	}
	return {
		// Never more than the role allows, whatever the answer says.
		areas: areasOf(role).filter((area) =>
			(value.areas as unknown[]).includes(area)
		),
		id,
		name: playerNameText(value.name) ?? "",
		role,
	};
}

/** One staff action, as the Overview lists it. */
export interface StaffAction {
	at: string;
	by: string;
	id: string;
	/** "Muted", "Made mod", ... */
	label: string;
	reason: string;
	/** The merc or the mission acted on, by name, when there is one. */
	target: string | null;
}

/** The answer of GET /api/renown/admin/overview. */
export interface AdminOverview {
	actions: StaffAction[];
	/** Applications that wait for an answer. */
	applications: number;
	/** The newest settings saves and closed trade reports, for the staff log. */
	desk: StaffAction[];
	/** Mutes and chat bans in force. */
	mutes: number;
	/** The newest Renown Passes staff gave and ended, for the staff log. */
	passes: StaffAction[];
	/** Chat reports that wait for staff. */
	reports: number;
	/** Workshop items that wait for an answer. */
	submissions: number;
	/** The newest role changes, for the staff log. */
	roles: TeamLogEntry[];
	/** The newest timed runs staff marked, for the staff log. */
	runs: StaffAction[];
}

const parseActions = (value: unknown): StaffAction[] =>
	Array.isArray(value)
		? value.flatMap((entry) => parseAction(entry) ?? [])
		: [];

function parseAction(value: unknown): StaffAction | null {
	if (!isRecord(value)) {
		return null;
	}
	const id = str(value.id);
	const at = str(value.at);
	const label = str(value.label);
	return id && at && label
		? {
				at,
				by: playerNameText(value.by) ?? "",
				id,
				label,
				reason: str(value.reason) ?? "",
				target: playerNameText(value.target),
			}
		: null;
}

const count = (value: unknown): number =>
	typeof value === "number" && Number.isFinite(value) && value > 0
		? Math.floor(value)
		: 0;

/** The Overview's answer, or null when it is not one. */
export function parseAdminOverview(value: unknown): AdminOverview | null {
	if (!(isRecord(value) && Array.isArray(value.actions))) {
		return null;
	}
	return {
		actions: parseActions(value.actions),
		applications: count(value.applications),
		desk: parseActions(value.desk),
		mutes: count(value.mutes),
		// An older API sends no desk, passes, roles or runs.
		passes: parseActions(value.passes),
		reports: count(value.reports),
		roles: Array.isArray(value.roles)
			? value.roles.flatMap((entry) => parseTeamLog(entry) ?? [])
			: [],
		runs: parseActions(value.runs),
		submissions: count(value.submissions),
	};
}

/** The ways into an account the player lookup names. */
export const PLAYER_LINKS = ["steam", "email", "discord", "github"] as const;
export type PlayerLink = (typeof PLAYER_LINKS)[number];

/** One merc as the player lookup shows them. */
export interface AdminPlayer {
	/** Banned now, on the site or on game servers. */
	banned: boolean;
	/** The game servers of a ban that is not on all of them. */
	bannedOn?: string[];
	/** A mute or chat ban in force; until null is a ban. */
	chatMute: {
		/** When it was made: a lift names it. */
		at?: string;
		by: string;
		reason: string;
		until: string | null;
	} | null;
	image: string | null;
	/** ISO time the site account was made; null without one. */
	joinedAt: string | null;
	/** The newest progress a game server sent for the merc. */
	lastGame: { at: string; serverId: string | null } | null;
	links: PlayerLink[];
	name: string;
	/** The Renown Pass in force; null without one. */
	pass: { until: string } | null;
	role: StaffRole | null;
	steamId: string | null;
	/** The site account; null for a merc who only played. */
	userId: string | null;
}

/** The answer of GET /api/renown/admin/players. */
export interface AdminPlayersAnswer {
	players: AdminPlayer[];
}

function parseMute(value: unknown): AdminPlayer["chatMute"] {
	return isRecord(value)
		? {
				...(typeof value.at === "string" ? { at: value.at } : {}),
				by: playerNameText(value.by) ?? "",
				reason: str(value.reason) ?? "",
				until: str(value.until),
			}
		: null;
}

function parsePlayer(value: unknown): AdminPlayer | null {
	if (!isRecord(value)) {
		return null;
	}
	const userId = str(value.userId);
	const steamId = str(value.steamId);
	if (!(userId || steamId)) {
		return null;
	}
	const lastGame =
		isRecord(value.lastGame) && str(value.lastGame.at)
			? {
					at: String(value.lastGame.at),
					serverId: str(value.lastGame.serverId),
				}
			: null;
	const passUntil = isRecord(value.pass) ? str(value.pass.until) : null;
	const bannedOn = Array.isArray(value.bannedOn)
		? value.bannedOn.filter((id) => typeof id === "string")
		: [];
	return {
		banned: value.banned === true,
		...(bannedOn.length > 0 ? { bannedOn } : {}),
		chatMute: parseMute(value.chatMute),
		image: str(value.image),
		joinedAt: str(value.joinedAt),
		lastGame,
		links: Array.isArray(value.links)
			? PLAYER_LINKS.filter((link) => (value.links as unknown[]).includes(link))
			: [],
		name: playerNameText(value.name) ?? "",
		pass: passUntil ? { until: passUntil } : null,
		role: staffRoleOf(value.role),
		steamId,
		userId,
	};
}

/** The player lookup's answer, or null when it is not one. */
export function parseAdminPlayers(value: unknown): AdminPlayersAnswer | null {
	return isRecord(value) && Array.isArray(value.players)
		? {
				players: value.players.flatMap((entry) => parsePlayer(entry) ?? []),
			}
		: null;
}

export const TEAM_ACTIONS = [
	"grant_mod",
	"revoke_mod",
	"reset_two_step",
] as const;
export type TeamAction = (typeof TEAM_ACTIONS)[number];

export const TEAM_ACTION_LABELS: Readonly<Record<TeamAction, string>> = {
	grant_mod: "Made mod",
	reset_two_step: "Reset two-step sign-in",
	revoke_mod: "Took back mod",
};

/** A staff account on the Team page. */
export interface TeamMember {
	image: string | null;
	name: string;
	role: StaffRole;
	steamId: string | null;
	/** An authenticator app or a passkey is set up. */
	twoStep: boolean;
	userId: string;
}

/** One change to the team: who changed whom, and when. */
export interface TeamLogEntry {
	action: TeamAction;
	at: string;
	by: { id: string; name: string };
	id: string;
	/** Why; only a two-step reset says. */
	reason?: string;
	target: { id: string; name: string };
}

/** The answer of GET /api/renown/admin/team. */
export interface TeamAnswer {
	log: TeamLogEntry[];
	members: TeamMember[];
}

function parsePerson(value: unknown): { id: string; name: string } | null {
	return isRecord(value) && str(value.id)
		? { id: String(value.id), name: playerNameText(value.name) ?? "" }
		: null;
}

function parseMember(value: unknown): TeamMember | null {
	if (!isRecord(value)) {
		return null;
	}
	const role = staffRoleOf(value.role);
	const userId = str(value.userId);
	return role && userId
		? {
				image: str(value.image),
				name: playerNameText(value.name) ?? "",
				role,
				steamId: str(value.steamId),
				twoStep: value.twoStep === true,
				userId,
			}
		: null;
}

function parseTeamLog(value: unknown): TeamLogEntry | null {
	if (!isRecord(value)) {
		return null;
	}
	const action = TEAM_ACTIONS.find((each) => each === value.action);
	const by = parsePerson(value.by);
	const target = parsePerson(value.target);
	const id = str(value.id);
	const at = str(value.at);
	const reason = str(value.reason);
	return action && by && target && id && at
		? { action, at, by, id, ...(reason ? { reason } : {}), target }
		: null;
}

/** The Team page's answer, or null when it is not one. */
export function parseTeamAnswer(value: unknown): TeamAnswer | null {
	if (
		!(
			isRecord(value) &&
			Array.isArray(value.members) &&
			Array.isArray(value.log)
		)
	) {
		return null;
	}
	return {
		log: value.log.flatMap((entry) => parseTeamLog(entry) ?? []),
		members: value.members.flatMap((entry) => parseMember(entry) ?? []),
	};
}
