"use client";

// The clock where it shows. Only these draw as the time goes by, so the
// portal and the screens around them stay still (#322).

import type { ReactNode } from "react";

import { formatCountdown, useClock, useClockValue } from "./playlist-data";
import { siteTime } from "./site-clock";

/** The time left until an end time of the API: "3d 13h", "1:12:05". */
export function Countdown({ endsAt }: { endsAt: string }) {
	return useClockValue((now) =>
		formatCountdown(Date.parse(endsAt) - siteTime(now))
	);
}

/**
 * Hands the page's clock to one part of a screen, which alone is drawn again
 * every second. Nothing shows while the page has no time yet.
 */
export function WithClock({
	children,
}: {
	children: (now: number) => ReactNode;
}) {
	const now = useClock();
	return now === null ? null : children(now);
}

/** The records' ages are in minutes, so their screen looks this often. */
const AGES_MS = 10_000;

/** As WithClock, for ages in minutes: a new time every ten seconds. */
export function WithSlowClock({
	children,
}: {
	children: (now: number) => ReactNode;
}) {
	const now = useClockValue((at) => Math.floor(at / AGES_MS) * AGES_MS);
	return now === null ? null : children(now);
}
