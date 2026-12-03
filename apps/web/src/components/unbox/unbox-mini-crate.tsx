"use client";

// The small crate, for a slot in a loot grid (the mission debrief): the same
// crate as the full unbox, opened in place.

import type { CSSProperties } from "react";
import { useEffect, useRef } from "react";

import { prefersReducedMotion } from "@/lib/reduced-motion";

import { playSound, type SoundId } from "../sound";

/** How long the small crate rattles before it pops. debrief.css waits the
 * same time before the item shows. */
export const MINI_SHAKE_MS = 260;
export const MINI_SHAKE_RARE_MS = 620;

const MINI_SPLINTERS = Array.from({ length: 8 }, (_, index) => ({
	angle: index * 45 + ((index * 19) % 17) - 8,
	distance: 26 + ((index * 13) % 16),
}));

/**
 * The closed crate in a loot slot. When `open` turns true it rattles, pops
 * its lock and bursts in the slot's `--quality` colour. Put it inside the
 * slot, which shows the item underneath.
 */
export function UnboxMiniCrate({
	cue,
	open,
	rare = false,
	rocking = false,
}: {
	/** Sounds to play as it pops; leave out for a crate opened in bulk. */
	cue?: readonly SoundId[] | null;
	open: boolean;
	rare?: boolean;
	/** Waiting its turn: a little rock now and then. */
	rocking?: boolean;
}) {
	const wasOpen = useRef(open);
	const cueNow = useRef(cue);
	cueNow.current = cue;

	useEffect(() => {
		const opening = open && !wasOpen.current;
		wasOpen.current = open;
		const sounds = cueNow.current;
		if (!(opening && sounds && sounds.length > 0)) {
			return;
		}
		const timer = window.setTimeout(
			() => {
				for (const id of sounds) {
					playSound(id);
				}
			},
			prefersReducedMotion() ? 0 : rare ? MINI_SHAKE_RARE_MS : MINI_SHAKE_MS
		);
		return () => window.clearTimeout(timer);
	}, [open, rare]);

	return (
		<span
			aria-hidden="true"
			className="ub-mini"
			data-open={open}
			data-rare={rare}
			data-rocking={rocking && !open}
		>
			<span className="ub-mini__body">
				<span className="ub-mini__box" />
				<span className="ub-mini__lid" />
				<span className="ub-mini__lock" />
			</span>
			<span className="ub-mini__flash" />
			<span className="ub-mini__splinters">
				{MINI_SPLINTERS.map((bit) => (
					<i
						key={bit.angle}
						style={
							{
								"--a": `${bit.angle}deg`,
								"--d": `${bit.distance}px`,
							} as CSSProperties
						}
					/>
				))}
			</span>
		</span>
	);
}
