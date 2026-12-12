// The ConTracker's map (contracker-screen.tsx): where each contract sits on
// the screen, which of the game's ConTracker icons it wears, and the links
// between them. TF2 draws its contracts as nodes on a dark gridded screen,
// joined by lines; here the daily orders make one chain, the weekly
// operations a second that zigzags under it, and the community boss sits on
// top while a fight runs. No markup.

const ART = "/assets/tf2/contracker";

/** The game's ConTracker icon for what a contract counts (its statKey). */
const ICONS: Readonly<Record<string, string>> = {
	assists: "icon-engineer",
	backstabs: "icon-sniperscope",
	bombResets: "icon-scout",
	bossDamage: "icon-minigun",
	buildingsBuilt: "icon-engineer",
	buildingsDestroyed: "icon-sentry",
	creditsCollected: "icon-cash",
	damage: "icon-flamethrower",
	damageTaken: "icon-heavy",
	giantsKilled: "icon-heavy",
	headshots: "icon-sniperscope",
	healing: "icon-medic",
	kills: "icon-sniperscope",
	missionsCompleted: "icon-maps",
	revives: "icon-syringes",
	robotsKilled: "icon-rocket",
	sentryBustersDestroyed: "icon-sentry",
	tanksDestroyed: "icon-sticky-launcher",
	wavesCleared: "icon-minigun",
};

/** One of the game's ConTracker icons, by its file's name. */
export function artIcon(name: string): string {
	return `${ART}/${name}.webp`;
}

export function contractIcon(statKey: string): string {
	return artIcon(ICONS[statKey] ?? "icon-maps");
}

/** A node's centre on the map, in percent of its width and height. A node
 * on the upper row of a zigzag wears its name above it, clear of the lines
 * that leave it downwards. */
export interface MapSpot {
	name?: "above";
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

/** How far each node stands off its even place, as the game's hand-placed
 * maps do: no two links run at the same angle. */
const DAILY_X = [-3, 2, 4, -2, 3];
const DAILY_Y = [3, -4, 2, -2, 4];
const WEEKLY_X = [0, 2, -2, 3, -1, 2, -3, 1];
const WEEKLY_UP = [0, 3, 1, 4];
const WEEKLY_DOWN = [1, 0, 3, 0];

function nudge(steps: readonly number[], index: number): number {
	return steps[index % steps.length] ?? 0;
}

/** Where the nodes go: the boss on top, the daily chain across under it at
 * uneven heights, the weekly chain zigzagging below it. Without a boss the
 * chains move up. */
export function mapLayout(
	dailyCount: number,
	weeklyCount: number,
	hasBoss: boolean
): MapLayout {
	const dailyRow = hasBoss ? 36 : 20;
	const weeklyTop = hasBoss ? 74 : 58;
	const weeklyLow = hasBoss ? 88 : 80;
	const uneven = (count: number, steps: readonly number[], index: number) =>
		count > 1 ? nudge(steps, index) : 0;
	return {
		boss: hasBoss ? { x: 50, y: 13 } : null,
		daily: spread(dailyCount, 24, 76).map((x, index) => ({
			x: x + uneven(dailyCount, DAILY_X, index),
			y: dailyRow + uneven(dailyCount, DAILY_Y, index),
		})),
		weekly: spread(weeklyCount, 12, 88).map((x, index): MapSpot => {
			const at = x + uneven(weeklyCount, WEEKLY_X, index);
			const pair = Math.floor(index / 2);
			return index % 2 === 0
				? { name: "above", x: at, y: weeklyTop + nudge(WEEKLY_UP, pair) }
				: { x: at, y: weeklyLow - nudge(WEEKLY_DOWN, pair) };
		}),
	};
}

/** The pick that means the community boss rather than a contract. */
export const BOSS_PICK = "community-boss";

/** The longest the device waits for a feed that has not answered: it then
 * powers on with what it has. */
export const HOLD_MS = 2500;

/** True once the ConTracker knows what it will show: the orders have
 * answered or failed, and so has the boss feed (null where the screen has
 * none). The device stays off until then, so its screen lights on the page
 * it keeps instead of lighting on one and redrawing with the other. */
export function mapSettled(orders: string, bossFeed: string | null): boolean {
	return orders !== "loading" && bossFeed !== "loading";
}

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

/** One link of a chain: where it starts and how far it runs to the next
 * node, in percent of the map. The screen sends an arrowhead along it. */
export interface MapLink {
	dx: number;
	dy: number;
	x: number;
	y: number;
}

/** The links between a chain's nodes, in order. */
export function chainLinks(spots: readonly MapSpot[]): MapLink[] {
	return spots.slice(1).map((spot, index) => {
		const from = spots[index] ?? spot;
		return { dx: spot.x - from.x, dy: spot.y - from.y, x: from.x, y: from.y };
	});
}

/** Where the picked node sits: the boss's spot, or the spot of its contract
 * in the daily or the weekly chain. Null when the map does not hold it. */
export function pickedSpot<T>(
	shown: T | typeof BOSS_PICK,
	daily: readonly T[],
	weekly: readonly T[],
	layout: MapLayout
): MapSpot | null {
	if (shown === BOSS_PICK) {
		return layout.boss;
	}
	return (
		layout.daily[daily.indexOf(shown as T)] ??
		layout.weekly[weekly.indexOf(shown as T)] ??
		null
	);
}

/** The card's left edge on a wide device, in percent of the map's width: it
 * stands just right of the map. */
const CARD_EDGE = 102.4;
/** Half the wedge's height where it meets the card, in percent of the map's
 * height: the game's wedge is 3.3% of the device's width there. */
const WEDGE_HALF = 5;

/** The game's pointer from the picked node to its card, as an SVG polygon's
 * points: it leaves the node's centre and meets the card level with the node,
 * kept on the card's straight edge. */
export function wedgePoints(spot: MapSpot): string {
	const y = Math.min(Math.max(spot.y, 4), 86);
	return `${spot.x},${spot.y} ${CARD_EDGE},${y - WEDGE_HALF} ${CARD_EDGE},${y + WEDGE_HALF}`;
}

/** Which part of the orders map a pick belongs to. */
export type MapChain = "boss" | "daily" | "weekly";
