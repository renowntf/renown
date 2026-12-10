// The ConTracker's map (contracker-pda.tsx): where each contract sits on the
// screen and which of the game's ConTracker icons it wears. TF2 draws its
// contracts as nodes on a world map, joined into chains; here the daily
// orders make one chain, the weekly operations a second that zigzags under
// it, and the community boss sits on top while a fight runs. No markup.

const ART = "/assets/tf2/contracker";

/** The game's ConTracker icon for what a contract counts (its statKey). */
const ICONS: Readonly<Record<string, string>> = {
	assists: "icon-engineer",
	bombResets: "icon-scout",
	creditsCollected: "icon-cash",
	damage: "icon-flamethrower",
	giantsKilled: "icon-heavy",
	healing: "icon-medic",
	kills: "icon-sniperscope",
	missionsCompleted: "icon-maps",
	revives: "icon-syringes",
	robotsKilled: "icon-rocket",
	sentryBustersDestroyed: "icon-sentry",
	tanksDestroyed: "icon-sticky-launcher",
	wavesCleared: "icon-minigun",
};

export function contractIcon(statKey: string): string {
	return `${ART}/${ICONS[statKey] ?? "icon-maps"}.webp`;
}

/** A node's centre on the map, in percent of its width and height. */
export interface MapSpot {
	x: number;
	y: number;
}

export interface MapLayout {
	boss: MapSpot | null;
	daily: MapSpot[];
	weekly: MapSpot[];
}

/** Spread `count` nodes evenly between two edges, one in the middle. */
function spread(count: number, from: number, to: number): number[] {
	if (count <= 1) {
		return count === 1 ? [50] : [];
	}
	return Array.from(
		{ length: count },
		(_, index) => from + ((to - from) * index) / (count - 1)
	);
}

/** Where the nodes go: the boss on top, the daily chain in one row, the
 * weekly chain zigzagging over two rows below it. Without a boss the
 * chains move up. */
export function mapLayout(
	dailyCount: number,
	weeklyCount: number,
	hasBoss: boolean
): MapLayout {
	const dailyRow = hasBoss ? 40 : 22;
	const weeklyTop = hasBoss ? 63 : 50;
	const weeklyLow = hasBoss ? 85 : 78;
	return {
		boss: hasBoss ? { x: 50, y: 15 } : null,
		daily: spread(dailyCount, 24, 76).map((x) => ({ x, y: dailyRow })),
		weekly: spread(weeklyCount, 12, 88).map((x, index) => ({
			x,
			y: index % 2 === 0 ? weeklyTop : weeklyLow,
		})),
	};
}

/** The pick that means the community boss rather than a contract. */
export const BOSS_PICK = "community-boss";

/** What the ConTracker shows: the node picked, else the boss while a fight
 * runs, else the first contract not done, else the first. Null when there is
 * nothing on the map. */
export function shownPick<T extends { done: boolean; id: string }>(
	pickedId: string | null,
	contracts: readonly T[],
	hasBoss: boolean
): T | typeof BOSS_PICK | null {
	if (pickedId === BOSS_PICK && hasBoss) {
		return BOSS_PICK;
	}
	const picked = contracts.find((contract) => contract.id === pickedId);
	if (picked) {
		return picked;
	}
	if (hasBoss) {
		return BOSS_PICK;
	}
	return contracts.find((contract) => !contract.done) ?? contracts[0] ?? null;
}

/** An SVG polyline's points for a chain of nodes. */
export function chainPoints(spots: readonly MapSpot[]): string {
	return spots.map((spot) => `${spot.x},${spot.y}`).join(" ");
}
