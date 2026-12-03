// The menu music: Team Fortress 2's own main menu themes and holiday music,
// taken from the game's sound archive (tf2_sound_misc), levelled to one
// loudness and kept in /assets/music. Which tracks play follows the season's
// theme, the same one that dresses the site (season-theme.ts).
//
// TF2 ships no Smissmas or summer menu music, so those seasons play the menu
// themes with their one seasonal piece mixed in. Halloween has its own menu
// music, and plays only that, as TF2 does during Scream Fortress.

import type { SeasonalThemeId } from "@renown/game-data";

export interface MusicTrack {
	id: string;
	title: string;
}

const MENU_THEMES: readonly MusicTrack[] = [
	...Array.from({ length: 29 }, (_, index) => {
		const number = index + 1;
		return {
			id: `menu-${String(number).padStart(2, "0")}`,
			title: `Main menu theme ${number}`,
		};
	}),
	{ id: "menu-saxxy", title: "Saxxy Awards menu theme" },
	{ id: "menu-soldier", title: "Soldier menu theme" },
	{ id: "menu-upgrade", title: "Upgrade Station" },
];

/** Each theme's own pieces, and how often one of them plays. */
const SEASONAL: Record<
	SeasonalThemeId,
	{ only: boolean; share: number; tracks: readonly MusicTrack[] }
> = {
	foundry: { only: false, share: 0, tracks: [] },
	halloween: {
		only: true,
		share: 1,
		tracks: [
			{ id: "halloween-haunted", title: "Scream Fortress menu theme" },
			{ id: "halloween-misfortune", title: "Scream Fortress menu theme 2" },
			{ id: "halloween-bump", title: "Bump in the Night" },
			{ id: "halloween-carousel", title: "Carousel of Curses" },
		],
	},
	summer: {
		only: false,
		share: 0.3,
		tracks: [{ id: "summer-mannrobics", title: "Mannrobics" }],
	},
	winter: {
		only: false,
		share: 0.3,
		tracks: [{ id: "winter-cossack", title: "Cossack Sandvich" }],
	},
};

export const MUSIC_BASE_URL = "/assets/music/";

/** Every track there is, for the asset check. */
export const ALL_TRACKS: readonly MusicTrack[] = [
	...MENU_THEMES,
	...Object.values(SEASONAL).flatMap((season) => season.tracks),
];

export function trackUrl(track: MusicTrack): string {
	return `${MUSIC_BASE_URL}${track.id}.mp3`;
}

/** Whether a track belongs to a theme's music at all. */
export function trackFitsTheme(
	track: MusicTrack,
	theme: SeasonalThemeId
): boolean {
	const season = SEASONAL[theme];
	return (
		season.tracks.some((own) => own.id === track.id) ||
		(!season.only && MENU_THEMES.some((menu) => menu.id === track.id))
	);
}

function pickFrom(
	tracks: readonly MusicTrack[],
	recent: readonly string[],
	random: () => number
): MusicTrack {
	// Never one of the last few again; with a short list, only not the last.
	const keep = Math.min(recent.length, Math.max(tracks.length - 1, 0));
	const skip = new Set(recent.slice(-keep));
	const fresh = tracks.filter((track) => !skip.has(track.id));
	const list = fresh.length > 0 ? fresh : tracks;
	return list[Math.floor(random() * list.length)] ?? (list[0] as MusicTrack);
}

/** How many tracks back a pick avoids repeating. */
export const RECENT_LIMIT = 12;

/**
 * The next track for a theme: a seasonal piece at the season's share, else a
 * menu theme, never one of the recent ones while others are left.
 */
export function pickTrack(
	theme: SeasonalThemeId,
	recent: readonly string[],
	random: () => number = Math.random
): MusicTrack {
	const season = SEASONAL[theme];
	if (season.only) {
		return pickFrom(season.tracks, recent, random);
	}
	const lastWasSeasonal = season.tracks.some(
		(track) => track.id === recent.at(-1)
	);
	if (season.tracks.length > 0 && !lastWasSeasonal && random() < season.share) {
		return pickFrom(season.tracks, recent, random);
	}
	return pickFrom(MENU_THEMES, recent, random);
}
