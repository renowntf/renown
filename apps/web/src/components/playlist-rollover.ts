// When a playlist's window ends, the next one takes its place without a new
// answer of the API. The portal looks at the clock every second, so the same
// list comes back until something in it changed: a screen that reads the
// playlists is then drawn on a rollover, not on every tick (#322).

import { getPlaylistState, type PlaylistState } from "@renown/game-data";

const HOUR_MS = 3_600_000;

/** What shows at a time, and the times it holds for: `from` up to `until`. */
interface Held<T> {
	from: number;
	shown: T;
	until: number;
}

/** The latest of these times; one that is no time counts for nothing. */
function latest(...times: readonly number[]): number {
	return Math.max(
		Number.NEGATIVE_INFINITY,
		...times.filter((time) => !Number.isNaN(time))
	);
}

/** One playlist at a time of the API. */
function stateAt(state: PlaylistState, at: number): Held<PlaylistState> {
	const { current, next, playlist } = state;
	const end = Date.parse(current.endsAt);
	if (at < end) {
		return { from: Number.NEGATIVE_INFINITY, shown: state, until: end };
	}
	const nextEnd = Date.parse(next.endsAt);
	if (at < nextEnd) {
		return {
			from: latest(end),
			shown: {
				current: next,
				next: getPlaylistState(playlist.id, new Date(next.endsAt)).current,
				playlist,
			},
			until: nextEnd,
		};
	}
	// Past both: the shared schedule. Its modifiers can change inside a window
	// (a weekend one), always on a whole hour, so it is asked again each hour.
	const shown = getPlaylistState(playlist.id, new Date(at));
	const hour = Math.floor(at / HOUR_MS) * HOUR_MS;
	return {
		from: latest(end, nextEnd, hour),
		shown,
		until: Math.min(hour + HOUR_MS, Date.parse(shown.current.endsAt)),
	};
}

/**
 * These playlists at any time of the API: the same list until one rolls over,
 * and the list it was given while none has. Each answer comes from that list,
 * so a clock that is set back brings the window before back as well.
 */
export function playlistRoller(
	base: readonly PlaylistState[]
): (at: number) => readonly PlaylistState[] {
	let held: (Held<readonly PlaylistState[]> & { at: number }) | null = null;
	return (at) => {
		// The same time always gets the same list, also with broken dates.
		if (held && (at === held.at || (at >= held.from && at < held.until))) {
			return held.shown;
		}
		const states = base.map((state) => stateAt(state, at));
		const rolled = states.some(({ shown }, index) => shown !== base[index]);
		held = {
			at,
			from: latest(...states.map(({ from }) => from)),
			shown: rolled ? states.map(({ shown }) => shown) : base,
			until: Math.min(...states.map(({ until }) => until)),
		};
		return held.shown;
	};
}
