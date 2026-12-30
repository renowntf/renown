// Where a merc stands in their match before they play: still on TF2's team
// screen, in spectator, or on the team without a class yet. Pure, so the
// lobby, the board and the bar on every screen (shell/queue-bar-view.ts)
// say the same words.

import type { LiveMatch, LiveMatchPlayer } from "@renown/game-data";
import { levelClassLabel } from "@renown/game-data";

/** On the mercs' team. An older API sends no team: on the team then. */
export function isDeployed(player: LiveMatchPlayer): boolean {
	return (player.team ?? "merc") === "merc";
}

/** How many people are in the match. Bots only keep seats warm: one steps
 * out for every merc who joins, so they never count as mercs. */
export function peopleIn(players: readonly LiveMatchPlayer[]): number {
	return players.filter((player) => !player.bot).length;
}

/** "3 mercs", or "1 merc, 4 bots" while bots fill the team. */
export function squadLine(players: readonly LiveMatchPlayer[]): string {
	const mercs = peopleIn(players);
	const bots = players.length - mercs;
	return [
		`${mercs} ${mercs === 1 ? "merc" : "mercs"}`,
		bots > 0 ? `${bots} ${bots === 1 ? "bot" : "bots"}` : null,
	]
		.filter(Boolean)
		.join(", ");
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

/** What the signed-in merc is still doing before they play, or null once
 * they play (or the mission is won). */
export function yourStanding(match: LiveMatch): string | null {
	const you = match.players.find((player) => player.isYou);
	if (!you || match.phase === "won" || (you.classId && isDeployed(you))) {
		return null;
	}
	return mercStanding(you);
}
