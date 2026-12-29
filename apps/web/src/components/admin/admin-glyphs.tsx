// The admin pages' glyphs for the side nav and the phone section bar: filled
// shapes in the style of the portal's own (portal/shared.tsx, Glyph), never
// line icons. Pages the portal already has a glyph for use that one
// (admin-pages.tsx).

import type { ReactNode } from "react";

export type AdminGlyphName =
	| "bans"
	| "birthdays"
	| "chat"
	| "enlist"
	| "maps"
	| "notices"
	| "overview"
	| "players"
	| "rotations"
	| "rules"
	| "season"
	| "servers"
	| "support"
	| "team"
	| "trace"
	| "workshop";

const ADMIN_GLYPHS: Readonly<Record<AdminGlyphName, ReactNode>> = {
	// A no-entry sign: the game servers' admins and bans.
	bans: (
		<path
			clipRule="evenodd"
			d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zM5.5 10.5v3h13v-3z"
			fillRule="evenodd"
		/>
	),
	// A cake with three candles.
	birthdays: (
		<path d="M3 14h18v7H3zm2-4.5h14V13H5zM7.3 5h1.6v3.5H7.3zm3.9 0h1.6v3.5h-1.6zm3.9 0h1.6v3.5h-1.6zM8.1 1.5l1 1.6-1 1.2-1-1.2zm3.9 0 1 1.6-1 1.2-1-1.2zm3.9 0 1 1.6-1 1.2-1-1.2z" />
	),
	// A speech bubble with three dots.
	chat: (
		<path
			clipRule="evenodd"
			d="M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-5 4.5V17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm3 5.6V11h2.4V8.6zm3.8 0V11h2.4V8.6zm3.8 0V11H17V8.6z"
			fillRule="evenodd"
		/>
	),
	// A clipboard: the list of names.
	enlist: (
		<>
			<path
				clipRule="evenodd"
				d="M4.5 4h4v2.5h7V4h4v18h-15zM8 10v1.8h8V10zm0 3.8v1.8h8v-1.8zm0 3.8v1.8h5v-1.8z"
				fillRule="evenodd"
			/>
			<path d="M9.5 2h5v3.5h-5z" />
		</>
	),
	// A folded map in three panels.
	maps: (
		<path d="M2 5l6-2.3v16.5L2 21.5zm7.2-2.3 5.6 2.2v16.4l-5.6-2.1zM16 4.9l6-2.3v16.6l-6 2.3z" />
	),
	// A megaphone.
	notices: (
		<path d="M2.5 8.5H7l9.5-5v17L7 15.5H2.5zm4.7 8.1h3.3l1.3 4.9H8.5zm11.3-5.8H22v2.4h-3.5z" />
	),
	// A gauge with its needle: how things stand now.
	overview: (
		<path
			clipRule="evenodd"
			d="M12 3a10 10 0 0 1 10 10c0 2.6-1 5-2.6 6.8l-1.8-1.6A7.5 7.5 0 1 0 6.4 18.2l-1.8 1.6A10 10 0 0 1 12 3zm4.6 4.6 1.4 1.4-4.3 5.1a2 2 0 1 1-2.8-2.8z"
			fillRule="evenodd"
		/>
	),
	// A merc's head and shoulders.
	players: (
		<path d="M12 2.5a4.8 4.8 0 1 1 0 9.6 4.8 4.8 0 0 1 0-9.6zM3 21.5c0-4.4 3.6-7.6 9-7.6s9 3.2 9 7.6z" />
	),
	// A calendar page with one day marked: the playlist rotations.
	rotations: (
		<path
			clipRule="evenodd"
			d="M7 2h2v2h6V2h2v2h4v17H3V4h4zM5 9v10h14V9zm2 2h4v4H7z"
			fillRule="evenodd"
		/>
	),
	// Three sliders.
	rules: (
		<path d="M2 5.1h20v1.8H2zm0 6h20v1.8H2zm0 6h20v1.8H2zM6 3.5h3.5v5H6zm8 6h3.5v5H14zm-5.5 6H12v5H8.5z" />
	),
	// A calendar page with its rings and one day marked.
	season: (
		<>
			<path
				clipRule="evenodd"
				d="M3 4.5h18V21H3zm2.5 6v8h13v-8z"
				fillRule="evenodd"
			/>
			<path d="M6.8 2h2.4v4.5H6.8zm8 0h2.4v4.5h-2.4zM7.5 12.5h3.5V16H7.5z" />
		</>
	),
	// Two rack servers with their lights.
	servers: (
		<path
			clipRule="evenodd"
			d="M3 3.5h18v7H3zm3 2.7v1.6h1.6V6.2zm3.2 0v1.6h1.6V6.2zM3 13.5h18v7H3zm3 2.7v1.6h1.6v-1.6zm3.2 0v1.6h1.6v-1.6z"
			fillRule="evenodd"
		/>
	),
	// An envelope: what players wrote to staff.
	support: (
		<path d="M2.5 5h19L12 12.6zm-.5 2.2 6.2 5L2 17.6zm20 0v10.4l-6.2-5.4zM9.8 13.5l2.2 1.8 2.2-1.8 6.4 5.5H3.4z" />
	),
	// A shield with a star: the staff.
	team: (
		<path
			clipRule="evenodd"
			d="M12 1.5 21 5v6.2c0 5.4-3.8 9.6-9 11.3-5.2-1.7-9-5.9-9-11.3V5zm0 5-1.5 3.4-3.6.3 2.7 2.4-.8 3.6 3.2-1.9 3.2 1.9-.8-3.6 2.7-2.4-3.6-.3z"
			fillRule="evenodd"
		/>
	),
	// A magnifying glass.
	trace: (
		<path
			clipRule="evenodd"
			d="M10 2a8 8 0 0 1 6.32 12.9l5.39 5.39-1.42 1.42-5.39-5.39A8 8 0 1 1 10 2zm0 3a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"
			fillRule="evenodd"
		/>
	),
	// A wrench: maps made in the Steam Workshop.
	workshop: (
		<path d="M21.2 6.3 17.8 9.7l-2.9-.6-.6-2.9 3.4-3.4a5.5 5.5 0 0 0-7.2 6.8l-7.9 7.9a2.1 2.1 0 0 0 3 3l7.9-7.9a5.5 5.5 0 0 0 6.8-7.2z" />
	),
};

/** An admin section's glyph, drawn like the portal's. */
export function AdminGlyph({ name }: Readonly<{ name: AdminGlyphName }>) {
	return (
		<svg aria-hidden="true" viewBox="0 0 24 24">
			{ADMIN_GLYPHS[name]}
		</svg>
	);
}
