// Two mercs in one taunt on the lineup's stage (lineup-stage.ts): a partner
// taunt where they touch (the High Five). Both step out in front of the row,
// face each other and start on the same tick of the clock. The one who began
// the taunt plays the starter's half, the other the joiner's; a taunt whose
// halves have no files plays its opening move on both.
//
// They stay together only while both are in it. When one leaves the stage,
// starts another taunt or is done, both walk back to their own places
// (settlePairs, asked on every frame).
//
// No React and no markup here.

import type * as Three from "three";

import type { Built } from "./lineup-stage-kit";
import { apartFor } from "./lineup-stage-reach";
import {
	clockNow,
	endTaunt,
	type StageTaunt,
	startTaunt,
	TAUNT_FADE,
	type TauntClip,
	type TauntMerc,
	type tauntClips,
} from "./lineup-stage-taunts";

/** The two halves of a partner taunt, each its own animation. */
export interface PairHalves {
	/** How far apart the two stand, in columns, at a merc's plain size. */
	apart: number;
	joiner: StageTaunt;
	starter: StageTaunt;
}

export interface StagePair {
	/** Null for a taunt whose halves have no files. */
	halves: PairHalves | null;
	/** What both play without the halves, and one plays alone. */
	opening: StageTaunt;
}

/** Square to each other: the one on the left faces the viewer's right. */
const FACE = Math.PI / 2;

/** Room beside the middle of a merc in a pair, in columns at his plain size:
 * half of him, and the arm he does not reach out with. */
const BESIDE = 0.4;

/** A merc's part in a pair, on Built. */
export interface PairPart {
	apart: number;
	ends: number;
	from: number;
	/** On the way home: where they met no longer moves. */
	leaving: boolean;
	partner: Built;
	/** Where he stands in it, across the stage, how large, and turned how. */
	size: number;
	/** With reduced motion he is there at once and does not walk. */
	still: boolean;
	x: number;
	yaw: number;
}

export interface PairClips {
	/** Null for the opening move on both: as far as it reaches. */
	apart: number | null;
	clips: readonly [TauntClip, TauntClip];
}

/** The clips of a pair, starter first: both halves, or else the opening move
 * for both. Null when a merc has neither. Never one half and one opening. */
export async function pairClips(
	clipOf: ReturnType<typeof tauntClips>,
	[starter, joiner]: readonly [TauntMerc, TauntMerc],
	{ halves, opening }: StagePair
): Promise<PairClips | null> {
	const load = async (
		first: StageTaunt,
		second: StageTaunt,
		apart: number | null
	) => {
		const [one, two] = await Promise.all([
			clipOf(starter, first),
			clipOf(joiner, second),
		]);
		return one && two ? { apart, clips: [one, two] as const } : null;
	};
	return (
		(halves && (await load(halves.starter, halves.joiner, halves.apart))) ??
		load(opening, opening, null)
	);
}

/** Where the two of a pair meet: halfway between their places, both as large
 * as the larger one stands, so that their hands are at one height. Nearer the
 * middle of the stage when one of them would stand over its edge, `half` away
 * from there (a phone, where one of two is in the middle already). */
function meet(one: Built, two: Built, half = Number.POSITIVE_INFINITY) {
	const grow = Math.max(one.place.grow, two.place.grow);
	const apart = one.pair?.apart ?? 0;
	const room = Math.max(0, half - (apart / 2 + BESIDE) * grow);
	const halfway = (one.place.x + two.place.x) / 2;
	const middle = Math.min(room, Math.max(-room, halfway));
	const oneLeft = one.place.x <= two.place.x;
	for (const built of [one, two]) {
		if (built.pair) {
			const side = (built === one) === oneLeft ? -1 : 1;
			built.pair.x = middle + (side * built.pair.apart * grow) / 2;
			built.pair.yaw = -side * FACE;
			built.pair.size =
				(built.place.size / (built.place.scale * built.place.grow)) * grow;
		}
	}
}

/** Starts a pair's clips on both mercs at one moment, for as long as the
 * longer clip; the shorter one holds its last frame. */
export function startPair(
	THREE: typeof Three,
	mercs: readonly [Built, Built],
	{ apart, clips }: PairClips,
	reducedMotion: boolean
) {
	for (const built of mercs) {
		leavePair(built);
	}
	for (const built of mercs) {
		endTaunt(built);
	}
	const reach = apart ?? apartFor(THREE, mercs, [clips[0].clip, clips[1].clip]);
	const length = Math.max(...clips.map(({ clip }) => clip.duration));
	const from = clockNow();
	mercs.forEach((built, index) => {
		const found = clips[index] as TauntClip;
		startTaunt(THREE, built, found, { seconds: 0 }, reducedMotion);
		const { taunt } = built;
		if (!taunt) {
			return;
		}
		taunt.at = from;
		taunt.ends = from + length;
		taunt.action.setLoop(THREE.LoopOnce, 1);
		taunt.action.clampWhenFinished = true;
		if (reducedMotion) {
			// The same moment of both, not the same share of each.
			taunt.action.time = Math.min(found.clip.duration, length * 0.3);
			taunt.mixer.update(0);
		}
		built.pair = {
			apart: reach,
			ends: from + length,
			from,
			leaving: false,
			partner: mercs[1 - index] as Built,
			size: built.place.size,
			still: reducedMotion,
			x: built.place.x,
			yaw: built.place.yaw,
		};
	});
	meet(...mercs);
}

/** Takes a merc out of his pair: he and his partner walk home, and what they
 * play for it fades out on the way. */
export function leavePair(built: Built) {
	const partner = built.pair?.partner;
	const both = partner?.pair?.partner === built ? [built, partner] : [built];
	const home = clockNow() + TAUNT_FADE;
	for (const merc of both) {
		if (merc.pair && !merc.pair.leaving) {
			merc.pair.leaving = true;
			merc.pair.ends = Math.min(merc.pair.ends, home);
			if (merc.taunt) {
				merc.taunt.ends = Math.min(merc.taunt.ends, home);
			}
		}
	}
}

/** Looks after the pairs among the mercs on stage: ends one that is over or
 * has lost a merc, and moves one whose places or whose stage changed. `half` is
 * half the stage's width, in columns. */
export function settlePairs(live: readonly Built[], half?: number) {
	const now = clockNow();
	for (const built of live) {
		const { pair } = built;
		if (!pair) {
			continue;
		}
		if (now >= pair.ends) {
			built.pair = null;
			continue;
		}
		if (pair.leaving) {
			continue;
		}
		const { partner } = pair;
		if (
			built.taunt &&
			partner.taunt &&
			partner.pair?.partner === built &&
			live.includes(partner)
		) {
			meet(built, partner, half);
		} else {
			leavePair(built);
		}
	}
}

/** How far a merc is from his own place (0) to where the pair stands (1). */
export function pairShare({ ends, from, still }: PairPart): number {
	if (still) {
		return 1;
	}
	const now = clockNow();
	const near = Math.min(now - from, ends - now) / TAUNT_FADE;
	const share = Math.min(1, Math.max(0, near));
	return share * share * (3 - 2 * share);
}

/** True once a merc stands where the pair meets, and is not on his way. */
export const standsPaired = ({ pair }: Pick<Built, "pair">): boolean =>
	pair !== null && pairShare(pair) === 1;
