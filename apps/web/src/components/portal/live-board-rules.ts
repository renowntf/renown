// The live board's pure rules: the scoreboard columns, short numbers for a
// phone column, and which of the player's contracts the match moved.

import type {
	ContractDefinition,
	LiveMatch,
	LiveMatchPlayer,
	PortalSnapshot,
} from "@renown/game-data";
import { cleanPlayerName, levelClassLabel } from "@renown/game-data";

import { isDeployed } from "./live-standing";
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

/** What a match is called, and the map it is on when that is another name.
 * Expeditions (and Raid, Escort and Gauntlet) have no missions: they go by
 * their map, once. */
export function boardTitle(
	missionTitle: string,
	mapLabel: string
): { onMap: string | null; title: string } {
	return missionTitle && missionTitle !== mapLabel
		? { onMap: mapLabel, title: missionTitle }
		: { onMap: null, title: mapLabel };
}

/** A name as the board prints it: no colour tags, never blank. */
export function boardName(player: LiveMatchPlayer): string {
	return (
		cleanPlayerName(player.displayName) ||
		(player.classId ? levelClassLabel(player.classId) : "Merc")
	);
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

/** Your place by damage among the mercs who play, those with as much damage
 * on the same place. Null while nobody has done any: there is no order yet. */
export function damageRank(
	players: readonly LiveMatchPlayer[]
): { of: number; place: number } | null {
	const you = players.find((player) => player.isYou);
	const playing = players.filter(isDeployed);
	if (
		!(you && isDeployed(you) && playing.some((player) => player.damage > 0))
	) {
		return null;
	}
	return {
		of: playing.length,
		place: 1 + playing.filter((player) => player.damage > you.damage).length,
	};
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
