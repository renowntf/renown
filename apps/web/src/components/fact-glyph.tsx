// One filled glyph for each kind of fact in the small fact tiles (owner, 13
// Dec 2026: "those grid displays should have icons, all text"). Same emblem
// style as the modifier glyphs (portal/modifier-glyphs.tsx): a 24 by 24 box,
// filled shapes, cut-outs by the even-odd rule. The tile sets the size and
// the colour.

import type { ReactNode } from "react";

export type FactGlyphName =
	| "damage"
	| "length"
	| "pays"
	| "phase"
	| "rank"
	| "rotation"
	| "team";

const FACT_GLYPHS: Readonly<Record<FactGlyphName, ReactNode>> = {
	// A blast.
	damage: (
		<path d="M22.2 12 17 14.1 19.2 19.2 14.1 17 12 22.2 9.9 17 4.8 19.2 7 14.1 1.8 12 7 9.9 4.8 4.8 9.9 7 12 1.8 14.1 7 19.2 4.8 17 9.9z" />
	),
	// A stopwatch.
	length: (
		<>
			<path d="M9.4 1.4h5.2v2.3H9.4zm8.9 3.6 1.7 1.7-1.6 1.6-1.7-1.7z" />
			<path
				clipRule="evenodd"
				d="M12 5.2a8.4 8.4 0 1 0 0 16.8 8.4 8.4 0 0 0 0-16.8zm-1.1 3.2h2.2v4.6l3.1 2-1.2 1.8-4.1-2.6z"
				fillRule="evenodd"
			/>
		</>
	),
	// A medal on its ribbon, a star struck in it.
	pays: (
		<>
			<path
				clipRule="evenodd"
				d="M12 1.6a6.9 6.9 0 1 0 0 13.8 6.9 6.9 0 0 0 0-13.8zM12 4.6l.9 2.6 2.7.1-2.1 1.7.8 2.6L12 10.1l-2.3 1.5.8-2.6-2.1-1.7 2.7-.1z"
				fillRule="evenodd"
			/>
			<path d="M7 15.2 5 22.6l4-1.7 3 1.9 3-1.9 4 1.7-2-7.4a8.6 8.6 0 0 1-10 0z" />
		</>
	),
	// A flag on its pole: the stage the fight has reached.
	phase: <path d="M4.6 1.8h2.6v20.4H4.6zm4 1.4h11.6l-3.2 4.6 3.2 4.6H8.6z" />,
	// A winners' podium.
	rank: <path d="M8.8 6.4h6.4V21H8.8zM2 12.2h5.4V21H2zm14.6 2.6H22V21h-5.4z" />,
	// Two arrows chasing each other round.
	rotation: (
		<>
			<path
				d="M4.6 10.7A7.5 7.5 0 0 1 18.5 8.25M19.4 13.3A7.5 7.5 0 0 1 5.5 15.75"
				fill="none"
				stroke="currentColor"
				strokeWidth="3"
			/>
			<path d="M20.1 11.6 22 6.2l-6.6 3.4zM3.9 12.4 2 17.8l6.6-3.4z" />
		</>
	),
	// Two mercs (Big Squad's own glyph is three).
	team: (
		<>
			<circle cx="8.6" cy="7.4" r="3.8" />
			<path d="M1.8 21v-2.2a6.8 6.8 0 0 1 13.6 0V21z" />
			<circle cx="17.4" cy="8.8" r="2.9" />
			<path d="M17.2 21v-2.2a8.5 8.5 0 0 0-1.8-5.3 5 5 0 0 1 6.8 4.7V21z" />
		</>
	),
};

export function FactGlyph({ name }: { name: FactGlyphName }) {
	return (
		<svg
			aria-hidden="true"
			className="rn-fact-glyph"
			fill="currentColor"
			height="20"
			viewBox="0 0 24 24"
			width="20"
		>
			{FACT_GLYPHS[name]}
		</svg>
	);
}
