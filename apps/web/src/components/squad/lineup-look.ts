// Where a merc of the lineup looks: from the pointer to a direction, how a
// head eases towards it, which party sees it, and when a look is worth
// sending to them. No three.js and no React.

import {
	type LookAim,
	PARTY_LOOK_BEAT_MS,
	PARTY_LOOK_GAP_MS,
	PARTY_LOOK_HEARD_MS,
	PARTY_LOOK_PITCH,
	PARTY_LOOK_YAW,
} from "@renown/game-data";

import type { Column } from "./lineup-columns";

/** How far in front of the squad the pointer is taken to be, in columns: the
 * nearer, the sooner a head has turned all the way. */
const AHEAD = 1.7;
const DEGREES = 180 / Math.PI;

function within(value: number, limit: number): number {
	// Adding 0 makes a rounded -0 a plain 0.
	return Math.round(Math.min(limit, Math.max(-limit, value))) + 0;
}

/** The direction from a merc's eyes to a point `right` and `up` of them on
 * the screen, both in columns. */
export function aimTowards(right: number, up: number): LookAim {
	return {
		pitch: within(
			Math.atan2(up, Math.hypot(AHEAD, right)) * DEGREES,
			PARTY_LOOK_PITCH
		),
		yaw: within(Math.atan2(right, AHEAD) * DEGREES, PARTY_LOOK_YAW),
	};
}

/** How a head is held now: its aim in radians, and how much of the turn
 * shows over its pose (0 none of it, 1 all). */
export interface HeldLook {
	pitch: number;
	weight: number;
	yaw: number;
}

/** A head gets most of the way (63%) to its aim in this many seconds. */
const EASE_S = 0.14;
/** Under this the pose is as good as its own. */
const LEAST = 0.004;

/** One step of a head towards `aim`, or back to its pose for null. Answers
 * null once the head is the pose's own again. */
export function easeLook(
	held: HeldLook | null,
	aim: LookAim | null,
	seconds: number
): HeldLook | null {
	const share = 1 - Math.exp(-seconds / EASE_S);
	if (!aim) {
		const weight = (held?.weight ?? 0) * (1 - share);
		return held && weight > LEAST ? { ...held, weight } : null;
	}
	const pitch = aim.pitch / DEGREES;
	const yaw = aim.yaw / DEGREES;
	// A head just starting to look turns straight there out of its pose.
	const from = held ?? { pitch, weight: 0, yaw };
	return {
		pitch: from.pitch + (pitch - from.pitch) * share,
		weight: from.weight + (1 - from.weight) * share,
		yaw: from.yaw + (yaw - from.yaw) * share,
	};
}

function sameLook(one: LookAim | null, other: LookAim | null): boolean {
	return one?.pitch === other?.pitch && one?.yaw === other?.yaw;
}

/** Whether a merc other than you stands in the lineup: only they could be
 * of your party and watch. */
export function someoneElseIn(columns: readonly Column[]): boolean {
	return columns.some(
		(column) =>
			column.kind === "merc" && !column.merc.you && Boolean(column.merc.steamId)
	);
}

/** Your party after the API was asked for it: null for none, undefined while
 * it never answered. A failed read keeps what is known. */
export function partyAfter(
	known: string | null | undefined,
	answer: { data: { partyId: string | null }; ok: true } | { ok: false }
): string | null | undefined {
	return answer.ok ? answer.data.partyId : known;
}

export interface LookSender {
	/** A party member's lineup was heard: they are watching. */
	heard: () => void;
	/** Your merc looks somewhere else now. */
	look: (aim: LookAim | null) => void;
	stop: () => void;
}

/** How long a refused lineup stays quiet. */
const REFUSED_MS = 30_000;

/**
 * Tells the party where your merc looks. On its own a lineup only says it is
 * there, every PARTY_LOOK_BEAT_MS; once a member is heard, and until they are
 * quiet for PARTY_LOOK_HEARD_MS, each new look goes out too, never closer
 * together than PARTY_LOOK_GAP_MS. `post` answers false when the API refused
 * it: the lineup is quiet for REFUSED_MS, then tries again.
 */
export function createLookSender(
	post: (aim: LookAim | null) => Promise<boolean>,
	now: () => number = Date.now
): LookSender {
	let aim: LookAim | null = null;
	let sent: LookAim | null = null;
	let sentAt = Number.NEGATIVE_INFINITY;
	let heardAt = Number.NEGATIVE_INFINITY;
	let refused = false;
	let waiting: ReturnType<typeof setTimeout> | undefined;
	const watched = () => !refused && now() - heardAt < PARTY_LOOK_HEARD_MS;

	function send() {
		clearTimeout(waiting);
		waiting = undefined;
		sent = aim;
		sentAt = now();
		post(aim)
			.then((taken) => {
				refused = !taken;
			})
			.catch(() => {
				refused = true;
			});
	}
	function sendSoon() {
		if (waiting !== undefined || !watched() || sameLook(aim, sent)) {
			return;
		}
		const wait = PARTY_LOOK_GAP_MS - (now() - sentAt);
		if (wait <= 0) {
			send();
		} else {
			waiting = setTimeout(() => {
				waiting = undefined;
				if (!sameLook(aim, sent)) {
					send();
				}
			}, wait);
		}
	}
	send();
	const beat = setInterval(() => {
		if (!refused || now() - sentAt >= REFUSED_MS) {
			send();
		}
	}, PARTY_LOOK_BEAT_MS);
	return {
		heard() {
			const isNew = !watched();
			heardAt = now();
			// Someone just came to watch: they hear of this lineup at once, not
			// at its next beat.
			if (isNew && !refused && now() - sentAt >= PARTY_LOOK_GAP_MS) {
				send();
			} else {
				sendSoon();
			}
		},
		look(next) {
			aim = next;
			sendSoon();
		},
		stop() {
			clearInterval(beat);
			clearTimeout(waiting);
		},
	};
}
