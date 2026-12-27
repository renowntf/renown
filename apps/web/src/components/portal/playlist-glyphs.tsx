// The Raid, Escort, Civilian, Defend the Fort, Invasion and Gauntlet emblems,
// drawn like the other playlist glyphs: filled shapes on a 24 by 24 grid,
// never lines. shared.tsx puts them in GLYPHS.

import type { ReactNode } from "react";

/** Raid: a control point, its flag flying over the round capture base. */
export const RAID_GLYPH: ReactNode = (
	<>
		<path d="M2.4 17.6a9.6 2.9 0 0 1 19.2 0v2a9.6 2.9 0 0 1-19.2 0z" />
		<path d="M10.9 1.5h2.2v16.4h-2.2z" />
		<path d="M13.1 2.2c2.6-.9 4.6 1.3 8.4.2v6.3c-3.8 1.1-5.8-1.1-8.4-.2z" />
	</>
);

/** Escort: the Civilian's umbrella, canopy up, with its hooked handle. */
export const ESCORT_GLYPH: ReactNode = (
	<>
		<path d="M11.3 1h1.4v2.4h-1.4z" />
		<path d="M1.6 11.8a10.4 9.4 0 0 1 20.8 0 3.47 2.3 0 0 0-6.93 0 3.47 2.3 0 0 0-6.94 0 3.47 2.3 0 0 0-6.93 0z" />
		<path d="M11.1 9.6h1.8v9.6a3.1 3.1 0 0 1-6.2 0v-1h1.8v1a1.3 1.3 0 0 0 2.6 0z" />
	</>
);

/** Civilian: an Engineer's hard hat, its ridge on top and its brim below, for
 * the three Engineers the squad keeps alive. Escort has the umbrella. */
export const CIVILIAN_GLYPH: ReactNode = (
	<>
		<path d="M9.7 3.6h4.6v8.2H9.7z" />
		<path d="M8.4 5.2v8H3.2C3.4 9.4 5.5 6.4 8.4 5.2zM15.6 5.2v8h5.2c-.2-3.8-2.3-6.8-5.2-8z" />
		<path d="M2.6 14.6h18.8c1 0 1.6.7 1.6 1.6 0 2.2-4.9 3.9-11 3.9S1 18.4 1 16.2c0-.9.6-1.6 1.6-1.6z" />
	</>
);

/** Defend the Fort: a keep, battlements up, with its gate cut out. */
export const FORT_GLYPH: ReactNode = (
	<path
		clipRule="evenodd"
		d="M2 3h4.4v3h3.4V3h4.4v3h3.4V3H22v7.2l-2 2V22H4v-9.8l-2-2zm7.4 19h5.2v-4.4a2.6 2.6 0 0 0-5.2 0z"
		fillRule="evenodd"
	/>
);

/**
 * Invasion: the MvM robots' bomb, nose down toward the hatch: the finned
 * tail on top, the round body with its band below. Missions' bomb is the
 * round one with a fuse.
 */
export const INVASION_GLYPH: ReactNode = (
	<>
		<path d="M9.4 1.2h5.2v4.4H9.4z" />
		<path d="M6.6 1.2 9 3.7v2.5L6.6 4.9zM17.4 1.2 15 3.7v2.5l2.4-1.3z" />
		<path
			clipRule="evenodd"
			d="M12 6.6c3.6 0 6.2 2.5 6.2 6.2v3.4c0 3.7-2.6 6.6-6.2 6.6s-6.2-2.9-6.2-6.6v-3.4c0-3.7 2.6-6.2 6.2-6.2zm-4.4 6v1.6h8.8v-1.6z"
			fillRule="evenodd"
		/>
	</>
);

/** One open-end wrench, upright, its jaws at both ends, cut short of the
 * middle so the nut between two of them stands clear. */
const WRENCH = (
	<>
		<path d="M9.2-1.4v2.6a2.8 2.8 0 0 0 5.6 0v-2.6h-1.9v2.9h-1.8v-2.9z" />
		<path d="M10.8 3.6h2.4v3.6h-2.4zM10.8 16.8h2.4v3.6h-2.4z" />
		<path d="M9.2 25.4v-2.6a2.8 2.8 0 0 1 5.6 0v2.6h-1.9v-2.9h-1.8v2.9z" />
	</>
);

/**
 * Gauntlet: two wrenches crossed behind a hex nut, the squad's Spare
 * Parts. Elite Ops has the skull, so this one has none.
 */
export const GAUNTLET_GLYPH: ReactNode = (
	<>
		<g transform="rotate(45 12 12)">{WRENCH}</g>
		<g transform="rotate(-45 12 12)">{WRENCH}</g>
		<path
			clipRule="evenodd"
			d="M12 7.9l3.55 2.05v4.1L12 16.1l-3.55-2.05v-4.1zm0 2.6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"
			fillRule="evenodd"
		/>
	</>
);
