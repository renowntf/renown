// The live board's pure rules: the scoreboard columns, short numbers for a
// phone column, and which of the player's contracts the match moved.

import type {
	ContractDefinition,
	LiveMatch,
	LiveMatchPlayer,
	PortalSnapshot,
} from "@renown/game-data";
import { cleanPlayerName, levelClassLabel } from "@renown/game-data";

import { formatNumber } from "./shared";

export type StatKey =
	| "damage"
	| "tankDamage"
	| "healing"
	| "support"
	| "credits";

/** The columns of the in-game scoreboard, in its order. A phone column is
 * too narrow for the full names, so each has a short one as well. */
export const STATS: readonly { key: StatKey; label: string; short: string }[] =
	[
		{ key: "damage", label: "Damage", short: "Dmg" },
		{ key: "tankDamage", label: "Tank", short: "Tank" },
		{ key: "healing", label: "Healing", short: "Heal" },
		{ key: "support", label: "Support", short: "Supp" },
		{ key: "credits", label: "Money", short: "Cash" },
	];

/** A number that fits a phone column: 131,230 becomes 131K. */
export function shortNumber(value: number): string {
	if (value < 10_000) {
		return formatNumber(value);
	}
	if (value < 100_000) {
		return `${(Math.floor(value / 100) / 10).toFixed(1)}K`;
	}
	if (value < 1_000_000) {
		return `${Math.floor(value / 1000)}K`;
	}
	return `${(Math.floor(value / 100_000) / 10).toFixed(1)}M`;
}

/** A name as the board prints it: no colour tags, never blank. */
export function boardName(player: LiveMatchPlayer): string {
	return (
		cleanPlayerName(player.displayName) ||
		(player.classId ? levelClassLabel(player.classId) : "Merc")
	);
}

/** On the team and playing, not still on the team screen or spectating. */
export function isDeployed(player: LiveMatchPlayer): boolean {
	return (player.team ?? "merc") === "merc";
}

/** Where a merc is, for their row: their class, or what they are still
 * doing before they play. */
export function mercStanding(player: LiveMatchPlayer): string {
	if (player.team === "none") {
		return "Choosing a team";
	}
	if (player.team === "spectator") {
		return "Spectating";
	}
	return player.classId ? levelClassLabel(player.classId) : "Choosing a class";
}

/** Down: a merc who played and died. One still joining is not down. */
export function isMercDown(player: LiveMatchPlayer): boolean {
	return !player.alive && isDeployed(player) && player.classId !== null;
}

/** The squad by damage, then by name, with names cleaned for print. */
export function boardPlayers(match: LiveMatch): LiveMatchPlayer[] {
	return match.players
		.map((player) => ({ ...player, displayName: boardName(player) }))
		.toSorted(
			(a, b) =>
				b.damage - a.damage || a.displayName.localeCompare(b.displayName)
		);
}

/** The top number in each column, so its row can light up. */
export function bestStats(
	players: readonly LiveMatchPlayer[]
): Record<StatKey, number> {
	return Object.fromEntries(
		STATS.map((stat) => [
			stat.key,
			Math.max(0, ...players.map((player) => player[stat.key])),
		])
	) as Record<StatKey, number>;
}

export interface BoardContract {
	contract: ContractDefinition;
	done: boolean;
	gained: number;
}

/** The player's contracts that the server reported, moved ones first. */
export function boardContracts(
	match: LiveMatch,
	snapshot: PortalSnapshot
): readonly BoardContract[] {
	const known = new Map<string, ContractDefinition>();
	for (const contract of [
		...snapshot.seasonContracts,
		...snapshot.missionContracts,
		...snapshot.mapContracts,
		...snapshot.masteryContracts,
		...snapshot.weeklyMissions.map((rotation) => rotation.mission),
		...snapshot.dailyExpeditions.map((rotation) => rotation.contract),
		snapshot.dailyMission.contract,
	]) {
		if (!known.has(contract.id)) {
			known.set(contract.id, contract);
		}
	}
	const rows = match.contracts.flatMap((entry): BoardContract[] => {
		const definition = known.get(entry.id);
		if (!definition) {
			return [];
		}
		const progress = Math.min(entry.progress, definition.goal);
		return [
			{
				contract: { ...definition, progress },
				done: progress >= definition.goal,
				gained: progress - Math.min(entry.startProgress, progress),
			},
		];
	});
	// A contract finished before this match is old news.
	const current = rows.filter((row) => !row.done || row.gained > 0);
	current.sort((a, b) => {
		if (a.gained > 0 !== b.gained > 0) {
			return a.gained > 0 ? -1 : 1;
		}
		return (
			b.contract.progress / Math.max(1, b.contract.goal) -
			a.contract.progress / Math.max(1, a.contract.goal)
		);
	});
	return current;
}
