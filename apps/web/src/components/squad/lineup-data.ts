// What the squad lineup shows for a party (and a party in the queue) and for
// the end screen of a run. No markup here, so it can be tested on its own.

import type {
	DebriefMerc,
	MatchSquadMerc,
	PartyMember,
	PartyStatus,
	RunDebrief,
} from "@renown/game-data";
import { afkTimeText, debriefXpTotal } from "@renown/game-data";

import { partySlots } from "../party-roster";
import { formatNumber } from "../portal/shared";
import type { LineupMerc, LineupOpenSlot } from "./lineup-types";
import { LINEUP_SQUAD_MAX } from "./lineup-types";

/** What the green check by a merc says: where they are, never "Ready". The
 * ready-up before the queue is a word on the plate, not the check. */
export const ARRIVED_LABEL = "In the server";

/**
 * A party member's status, from real facts only. Before the queue, a party
 * of two or more shows who readied up (party-ready.ts) and who it waits for;
 * the leader only starts the queue, so nothing is said of them. In the queue
 * a member reads only that they left it, or that their slot is held once the
 * match is ready. The green check (tone
 * `ready`) is only for a member whose game client joined the server of the
 * party's match (`arrivedAt`, kept by the API for the whole mission).
 */
function memberStatus(
	member: PartyMember,
	queue: PartyStatus["queue"],
	together: boolean,
	searching: boolean
): LineupMerc["status"] {
	if (together && member.arrivedAt !== null) {
		return { label: ARRIVED_LABEL, tone: "ready" };
	}
	if (member.away && !member.you) {
		return { label: "Away", tone: "away" };
	}
	if (searching && member.queued === false) {
		return { label: "Not in queue", tone: "waiting" };
	}
	if (queue?.stage === "ready") {
		return { label: "Slot held", tone: "held" };
	}
	// Otherwise the plates say nothing in the queue: its one clock and stage
	// already show on the sheet and the bar (#106).
	if (queue || searching) {
		return null;
	}
	if (together && !member.leader && member.ready !== undefined) {
		return member.ready
			? { label: "Ready", tone: "readied" }
			: { label: "Not ready", tone: "waiting" };
	}
	return null;
}

/**
 * The party's mercs in their places, then invites and open slots. While the
 * party is in the queue, the lineup is the lobby: who waits with you.
 */
export function partyLineup(status: PartyStatus): {
	caption: string | null;
	mercs: readonly LineupMerc[];
	open: readonly LineupOpenSlot[];
	variant: "party" | "lobby";
} {
	const { queue } = status;
	const members = status.party?.members ?? [];
	const together = members.length > 1;
	// The party is in the queue when any member is, the reader or not.
	const searching =
		together && members.some((member) => member.queued === true);
	const mercs: LineupMerc[] = [];
	const open: LineupOpenSlot[] = [];
	for (const slot of partySlots(status).slots) {
		if (slot.kind === "member") {
			const { member } = slot;
			const state = memberStatus(member, queue, together, searching);
			mercs.push({
				avatarUrl: member.image,
				classId: member.playerClass ?? null,
				displayName: member.displayName,
				key: member.steamId,
				leader: member.leader,
				status: state,
				steamId: member.steamId,
				you: member.you,
			});
		} else if (slot.kind === "pending") {
			open.push({
				key: `pending:${slot.pending.steamId}`,
				note: slot.pending.displayName,
				pending: true,
			});
		} else {
			open.push({
				key: `empty:${slot.index}`,
				note: "",
			});
		}
	}
	return {
		caption: null,
		mercs,
		open,
		variant: queue ? "lobby" : "party",
	};
}

/**
 * The squad's MVP: the most damage when the server sends it, else the merc
 * whose ribbon is for damage, else none.
 */
export function debriefMvp(squad: readonly DebriefMerc[]): DebriefMerc | null {
	const withDamage = squad.filter(
		(merc) => typeof merc.damage === "number" && merc.damage > 0
	);
	if (withDamage.length > 0) {
		return withDamage.reduce((best, merc) =>
			(merc.damage ?? 0) > (best.damage ?? 0) ? merc : best
		);
	}
	return squad.find((merc) => /damage/i.test(merc.ribbon ?? "")) ?? null;
}

/**
 * The lineup of a run report with no debrief: the `squad` of the match
 * answer (up to ten mercs), already in scoreboard order. The MVP is the merc with the most
 * damage, and the best healer gets a ribbon when someone healed at all.
 */
export function matchLineup(
	squad: readonly MatchSquadMerc[]
): readonly LineupMerc[] {
	const shown = squad.slice(0, LINEUP_SQUAD_MAX);
	const reader = squad.find((merc) => merc.you);
	if (reader && !shown.includes(reader)) {
		shown[shown.length - 1] = reader;
	}
	const best = (score: (merc: MatchSquadMerc) => number | null) =>
		squad.reduce<MatchSquadMerc | null>((top, merc) => {
			const value = score(merc) ?? 0;
			return value > 0 && value > ((top && score(top)) ?? 0) ? merc : top;
		}, null);
	const mvp = best((merc) => merc.damage);
	const healer = best((merc) => merc.healing);
	return shown.map((merc) => {
		const stats = [];
		// Their AFK time comes first: only three facts fit a plate.
		if (merc.afk) {
			stats.push({ label: "AFK", value: afkTimeText(merc.afk) });
		}
		if (merc.damage !== null) {
			stats.push({ label: "Damage", value: formatNumber(merc.damage) });
		}
		if (merc.robots !== null) {
			stats.push({ label: "Robots", value: formatNumber(merc.robots) });
		}
		if (merc.healing !== null && merc.healing > 0) {
			stats.push({ label: "Healing", value: formatNumber(merc.healing) });
		}
		let ribbon: string | null = null;
		if (merc === mvp) {
			ribbon = "Most damage";
		} else if (merc === healer) {
			ribbon = "Most healing";
		}
		return {
			avatarUrl: merc.avatarUrl,
			classId: merc.classId,
			displayName: merc.displayName,
			key: merc.playerId,
			mvp: merc === mvp,
			ribbon,
			stats: stats.slice(0, 3),
			steamId: /^\d{17}$/.test(merc.playerId) ? merc.playerId : null,
			you: merc.you,
		};
	});
}

/** The end screen's lineup: the scoreboard's order, the reader always in.
 * The whole squad stands, up to ten in the larger modes. */
export function debriefLineup(debrief: RunDebrief): readonly LineupMerc[] {
	let squad = debrief.squad.slice(0, LINEUP_SQUAD_MAX);
	const reader = debrief.squad.find((merc) => merc.you);
	if (reader && !squad.includes(reader)) {
		squad = [...squad.slice(0, LINEUP_SQUAD_MAX - 1), reader];
	}
	const mvp = debriefMvp(debrief.squad);
	return squad.map((merc) => {
		const stats = [];
		if (typeof merc.damage === "number") {
			stats.push({ label: "Damage", value: formatNumber(merc.damage) });
		}
		if (typeof merc.robots === "number") {
			stats.push({ label: "Robots", value: formatNumber(merc.robots) });
		}
		if (merc.xp.credits > 0) {
			stats.push({ label: "Credits", value: formatNumber(merc.xp.credits) });
		}
		stats.push({ label: "XP", value: formatNumber(debriefXpTotal(merc)) });
		return {
			avatarUrl: merc.avatarUrl,
			classId: merc.classId,
			displayName: merc.displayName,
			key: merc.playerId,
			mvp: merc === mvp,
			ribbon: merc.ribbon,
			stats: stats.slice(0, 3),
			steamId: /^\d{17}$/.test(merc.playerId) ? merc.playerId : null,
			you: merc.you,
		};
	});
}
