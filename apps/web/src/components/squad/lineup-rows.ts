// Where the squad lineup stands its places. No markup here, so it can be
// tested on its own.
//
// The squad stands in one row. On the end screen a row too long for the
// screen scrolls sideways inside the room. On the home lobby nobody scrolls:
// the mercs who do not fit the front row stand further behind, the way a
// big lobby in a game does it. Each rank behind is a little smaller and a
// little higher, and stands in the gaps of the rank in front, so every face
// shows. A lobby too low for ranks, in a small window, stands everyone in
// one row of small mercs instead, with every name on a plate.

/** The narrowest a column gets before a row scrolls (the end screen). */
export const LINEUP_MIN_COLUMN = 96;
/** The narrowest a front-rank column gets on the home lobby before a merc
 * steps back a rank. */
export const LOBBY_MIN_COLUMN = 100;
/** The longest front rank on the home lobby. */
export const LOBBY_FRONT_MAX = 5;
/** A lobby lower than this keeps the plates at the feet: it cannot hold you
 * at the smallest size (LOBBY_LEAST_COLUMN) with a tag over your head under
 * the party's strip. */
const OVERHEAD_MIN_ROOM_PX = 460;
/** Such a low lobby stands everyone in one row if it is wider than this: ten
 * places at 71 px or more. A phone is narrower and keeps its ranks. */
const ONE_ROW_OVER_PX = 760;
/** So does one this many times as wide as it is tall: a phone held sideways,
 * where two ranks would stand with their heads over the top edge. */
const ONE_ROW_OVER_SHAPE = 1.3;
/** The room's margin at each end, in columns (STAGE_MARGIN, both ends). */
const MARGIN_COLUMNS = 0.6;

/** Each rank behind stands this much smaller than the one in front... */
export const RANK_SCALE = 0.84;
/** ...and this much higher, in columns of the front rank. */
export const RANK_LIFT = 0.5;
/** On the home lobby the ranks behind open around you, in columns, so
 * nobody stands hidden behind the merc in the middle. */
const HERO_GAP = 0.34;

export interface LineupPlace {
	/** Sideways from where the grid would stand it, in its rank's columns. */
	nudge: number;
	/** 0 is the front rank. */
	rank: number;
	/** How many stand in its rank. */
	size: number;
	/** Its place in the rank, from the left. */
	spot: number;
}

/** How many stand in the front rank of a lobby `width` pixels wide. */
export function lobbyFrontCap(width: number): number {
	if (!(width > 0)) {
		return LOBBY_FRONT_MAX;
	}
	const fit = Math.floor(width / LOBBY_MIN_COLUMN - MARGIN_COLUMNS);
	return Math.max(1, Math.min(LOBBY_FRONT_MAX, fit));
}

/**
 * The size of each rank, front first. One rank while everyone fits `cap`.
 * Past that the front rank is an odd number (so one merc is its middle),
 * each rank behind may hold one more than the rank in front, and a rank
 * that would line up exactly behind the one in front sends a merc further
 * back instead.
 *
 * With `middle` (the home lobby, where you are that merc) the front rank is
 * odd even when everyone would fit: of four, three stand in front and one
 * behind, so you are in the exact middle and not beside it. Two stay a pair.
 */
export function lineupRanks(
	count: number,
	cap: number,
	middle = false
): readonly number[] {
	const total = Math.max(1, Math.floor(count));
	const most = Math.max(1, Math.floor(cap));
	if (total <= most && !(middle && total > 2 && total % 2 === 0)) {
		return [total];
	}
	const room = Math.min(most, total);
	const front = room % 2 === 1 ? room : room - 1;
	const ranks = [front];
	let left = total - front;
	while (left > 0) {
		const ahead = ranks.at(-1) as number;
		let take = Math.min(left, ahead + 1);
		if (take > 1 && take % 2 === ahead % 2) {
			take -= 1;
		}
		ranks.push(take);
		left -= take;
	}
	return ranks;
}

/** Whether a lobby `height` pixels tall is too low for names over the heads.
 * Not before it is measured (0). */
export function lowLobby(height: number): boolean {
	return height > 0 && height < OVERHEAD_MIN_ROOM_PX;
}

/** Whether the lobby stands everyone in one row: a room too low for ranks
 * one over the other, and wide enough for ten places side by side. */
export function lobbyOneRow(width: number, height: number): boolean {
	return (
		lowLobby(height) &&
		(width > ONE_ROW_OVER_PX || width > height * ONE_ROW_OVER_SHAPE)
	);
}

/** The ranks of a home lobby of this size, front first. */
export function lobbyRanks(
	count: number,
	width: number,
	height: number
): readonly number[] {
	return lobbyOneRow(width, height)
		? lineupRanks(count, count)
		: lineupRanks(count, lobbyFrontCap(width), true);
}

/**
 * Where each place stands, in the order the places are given: the front
 * rank first, left to right, then each rank behind. With `hero` (the home
 * lobby) the ranks behind open around the middle.
 */
export function placeInRanks(
	ranks: readonly number[],
	hero = false
): readonly LineupPlace[] {
	return ranks.flatMap((size, rank) =>
		Array.from({ length: size }, (_, spot) => {
			const x = spot - (size - 1) / 2;
			let nudge = 0;
			if (hero && rank > 0) {
				// Straight behind the middle: step to the side, left then right
				// by rank. Beside it: step out a little.
				const side = rank % 2 === 0 ? 0.5 : -0.5;
				nudge = x === 0 ? side : Math.sign(x) * HERO_GAP;
			}
			return { nudge, rank, size, spot };
		})
	);
}

/** A rank's size on screen, the front rank being 1. */
export function rankScale(rank: number): number {
	return RANK_SCALE ** rank;
}

/**
 * Which way a merc turns on the stage, in radians (negative faces the
 * viewer's left). `turn` is how far its class turns (the three-quarter view
 * of TF2's loadout screen); `offset` is how many columns it stands from the
 * middle of its row, negative to the left. The merc in the middle keeps
 * TF2's own turn; the others turn in towards the middle, the outer ones a
 * little more, as a squad does for its photograph. (Owner, 1 Dec 2026: a
 * whole squad facing left looked wrong.)
 */
export function facingYaw(
	turn: number,
	offset: number,
	forward = false
): number {
	const size = Math.abs(turn);
	if (forward || Math.abs(offset) < 0.25) {
		return -size;
	}
	const lean = size * (0.75 + 0.25 * Math.min(1, Math.abs(offset) / 2));
	return offset < 0 ? lean : -lean;
}

/** How tall a merc stands, in columns of its rank (lineup-stage MERC_HEIGHT). */
const MERC_COLUMNS = 1.28;
/** You, on the home lobby: taller than the rest and a step forward. */
const HERO_COLUMNS = 1.9;
/** The tallest you can stand, in columns: a Heavy (the tallest class), a
 * step forward, at the lobby's hero size (lineup-stage CLASS_HEIGHTS,
 * FORWARD_SCALE; squad-lineup HERO_SCALE). */
const HERO_TALLEST_COLUMNS = MERC_COLUMNS * 1.07 * 1.06 * 1.34;
/** Under your feet (the plate's floor) and over your head, in pixels: what
 * a short room must keep free so you stand whole in it. */
const HERO_ROOM_PX = 140;
/** The smallest a column gets on the home lobby, however low the room. */
const LOBBY_LEAST_COLUMN = 100;
/** The same two for a low lobby with everyone in one row: the tallest plate
 * (126), the string of lights (34) and a little air stay free, and a column
 * is as small as that takes, so the mercs beside you stand clear of the
 * party's strip. */
export const ONE_ROW_ROOM_PX = 164;
export const ONE_ROW_LEAST_COLUMN = 64;

/**
 * The widest a column may get on the home lobby, in pixels, for a room
 * `height` pixels tall: as wide as lets the tallest thing in the room (you,
 * or the rank furthest back with its name tags) still stand under the
 * ceiling. So a few mercs in a tall room stand large and fill it, and they
 * only get smaller as more join: more in a row makes the columns narrower,
 * and more ranks behind reach higher. Never over `most`, and not under
 * `least` (the old fixed size) unless the room is too low for you to stand
 * whole at that size, as on a phone: then you shrink to fit rather than
 * being cut off at the waist. (Owner, 30 Nov 2026: a Big Squad lobby with
 * three mercs looked empty. Owner, 3 Dec 2026: on a phone only the
 * Heavy's legs showed.)
 */
export function lobbyColumnCap(
	height: number,
	ranks: number,
	floor: number,
	least: number,
	most: number,
	/** What a short room keeps free under your feet and over your head: more
	 * where your name tag hangs over your head. */
	heroRoom = HERO_ROOM_PX,
	/** The smallest a column gets, however low the room. */
	leastColumn = LOBBY_LEAST_COLUMN
): number {
	if (!(height > 0)) {
		return least;
	}
	const back = Math.max(0, Math.floor(ranks) - 1);
	// The rank furthest back: lifted, smaller, with a name tag over its head.
	const reach = Math.max(
		HERO_COLUMNS,
		RANK_LIFT * back + MERC_COLUMNS * RANK_SCALE ** back + 0.3
	);
	const fit = (height - floor) / reach;
	const wanted = Math.max(least, Math.min(most, fit));
	// How wide a column may be for you to stand whole in this room.
	const whole = (height - heroRoom) / HERO_TALLEST_COLUMNS;
	return Math.round(Math.max(leastColumn, Math.min(wanted, whole)));
}
