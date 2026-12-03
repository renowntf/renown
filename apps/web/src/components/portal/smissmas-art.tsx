"use client";

// Smissmas art, drawn in the same hand as the site's other medals: an ink
// outline, flat RED, green and gold, the cream of the Mann Co. paper. The
// emblems are TF2's own Smissmas props: the B.M.O.C., coal, stockings,
// presents, string lights.
// The medals, stamps and reward pictures built on them are in
// smissmas-medals.tsx.

import type { SmissmasEmblem } from "@renown/game-data";

import {
	CREAM,
	GOLD,
	GOLD_DARK,
	INK,
	RED,
	RED_DARK,
	GREEN,
} from "./smissmas-palette";

/** One emblem in a 24 by 24 box. */
export function SmissmasEmblemArt({ emblem }: { emblem: SmissmasEmblem }) {
	switch (emblem) {
		case "coal":
			return (
				<g strokeLinejoin="round">
					<path
						d="M4.5 15.5 7.8 9l5-2.2 5.4 3 1.4 6.2-4 3.6H8.2z"
						fill="#2b2826"
						stroke={CREAM}
						strokeWidth="1.1"
					/>
					<path
						d="M8.6 10.4l3.6-1.4M13.5 12.5l3 .5M9 15.6l2.8.6"
						stroke="#8d8474"
						strokeLinecap="round"
						strokeWidth="1.1"
					/>
				</g>
			);
		case "stocking":
			return (
				<g stroke={INK} strokeLinejoin="round" strokeWidth=".9">
					<path
						d="M9 5.5h7.4v8.2l-1 2.3-4.8 4.6c-1.9 1.4-4.6.4-4.6-1.9 0-1.1.6-2 1.6-2.6L9 13.6z"
						fill={RED}
					/>
					<rect fill={CREAM} height="3.8" rx="1.1" width="9.2" x="8.1" y="3" />
					<path d="M6.2 18.2c1.4-.2 2.4.6 2.8 1.8" fill="none" stroke={CREAM} />
				</g>
			);
		case "present":
			return (
				<g stroke={INK} strokeLinejoin="round" strokeWidth=".9">
					<rect fill={RED} height="10" width="14" x="5" y="10.2" />
					<rect fill="#d04a4c" height="3.6" width="16" x="4" y="7.6" />
					<rect
						fill={GOLD}
						height="12.6"
						stroke="none"
						width="2.2"
						x="10.9"
						y="7.6"
					/>
					<path
						d="M12 7.6c-1.8-3.2-5.4-3.6-5-1.6.3 1.4 3.6 1.6 5 1.6 1.4 0 4.7-.2 5-1.6.4-2-3.2-1.6-5 1.6z"
						fill={GOLD}
					/>
				</g>
			);
		case "fire":
			return (
				<g strokeLinecap="round">
					<path
						d="M5 19.6 19 16.4M5 16.4l14 3.2"
						stroke="#6b4423"
						strokeWidth="2.4"
					/>
					<path
						d="M12 2.8c1 3 5.2 5 5.2 9.2a5.2 5.2 0 0 1-10.4 0c0-2.1 1-3.3 2.1-4.2 0 2 1 3.2 2.1 3.2-1-3.1 0-6.2 1-8.2z"
						fill="#e8853d"
						stroke={INK}
						strokeWidth=".8"
					/>
					<path
						d="M12 8.8c.6 1.6 2.6 2.6 2.6 4.7a2.6 2.6 0 0 1-5.2 0c0-1.6 1.6-2.6 2.6-4.7z"
						fill={GOLD}
					/>
				</g>
			);
		case "hat":
			return <SantaHatArt />;
		case "bell":
			return (
				<g stroke={INK} strokeLinejoin="round" strokeWidth=".9">
					<path
						d="M12 3.6a1.6 1.6 0 0 1 1.6 1.6v.4c2.6.8 4 3 4 5.8v3.4l2.2 2.6H4.2l2.2-2.6v-3.4c0-2.8 1.4-5 4-5.8v-.4A1.6 1.6 0 0 1 12 3.6z"
						fill={GOLD}
					/>
					<circle cx="12" cy="19.6" fill={GOLD_DARK} r="1.9" />
					<path d="M9 8.8c-1 .9-1.4 2-1.4 3.4" fill="none" stroke={CREAM} />
				</g>
			);
		case "star":
			return (
				<path
					d="M12 2.4l2.7 6 6.5.7-4.9 4.3 1.5 6.4L12 16.5l-5.8 3.3 1.5-6.4-4.9-4.3 6.5-.7z"
					fill={GOLD}
					stroke={INK}
					strokeLinejoin="round"
					strokeWidth=".9"
				/>
			);
		case "candy-cane":
			return (
				<g fill="none" strokeLinecap="round">
					<path
						d="M9 21V9.2a4 4 0 0 1 8 0v1.6"
						stroke={INK}
						strokeWidth="4.6"
					/>
					<path
						d="M9 21V9.2a4 4 0 0 1 8 0v1.6"
						stroke={CREAM}
						strokeWidth="3"
					/>
					<path
						d="M9 21V9.2a4 4 0 0 1 8 0v1.6"
						stroke={RED}
						strokeDasharray="1.9 2.2"
						strokeLinecap="butt"
						strokeWidth="3"
					/>
				</g>
			);
		case "tree":
			return (
				<g stroke={INK} strokeLinejoin="round" strokeWidth=".9">
					<rect fill="#6b4423" height="3" width="2.6" x="10.7" y="18.8" />
					<path
						d="M12 3l4.6 6h-2.4l4 5.4h-2.8l3.8 5H4.8l3.8-5H5.8l4-5.4H7.4z"
						fill="#5f8a2c"
					/>
					<circle cx="9.6" cy="13.6" fill={GOLD} r="1" stroke="none" />
					<circle cx="14.2" cy="16.6" fill={CREAM} r="1" stroke="none" />
					<circle cx="13" cy="9.6" fill={CREAM} r=".9" stroke="none" />
					<path
						d="M12 1l.8 1.7 1.8.2-1.4 1.2.4 1.8-1.6-.9-1.6.9.4-1.8-1.4-1.2 1.8-.2z"
						fill={GOLD}
						strokeWidth=".6"
					/>
				</g>
			);
		default:
			return (
				<g fill="none" stroke={CREAM} strokeLinecap="round" strokeWidth="1.7">
					<path d="M12 2.5v19M3.8 7.25l16.4 9.5M3.8 16.75l16.4-9.5" />
					<path d="M9.4 3.9 12 6.2l2.6-2.3M9.4 20.1 12 17.8l2.6 2.3M3.7 10.3l3.4-1.1-.7-3.4M20.3 13.7l-3.4 1.1.7 3.4M3.7 13.7l3.4 1.1-.7 3.4M20.3 10.3l-3.4-1.1.7-3.4" />
				</g>
			);
	}
}

/** The B.M.O.C., TF2's Santa hat, in a 24 by 24 box. */
export function SantaHatArt() {
	return (
		<g stroke={INK} strokeLinejoin="round" strokeWidth=".9">
			<path
				d="M3.8 17C4.8 10.6 9 6 15 5.8c3 0 5 1.8 6 4l-2.1 1c-.9-1.2-2-1.8-3.1-1.2 1.6 2 2.6 4.6 3 7.4z"
				fill={RED}
			/>
			<path
				d="M7 16c.9-3.8 3.4-6.8 7-8"
				fill="none"
				opacity=".55"
				stroke={RED_DARK}
				strokeLinecap="round"
				strokeWidth="2.2"
			/>
			<rect fill={CREAM} height="4.6" rx="2.3" width="17.6" x="2.6" y="15.6" />
			<circle cx="20" cy="10.6" fill={CREAM} r="2.4" />
		</g>
	);
}

/** A tree with presents piled at its foot, for the Smissmas banner. */
export function SmissmasGifts({ className }: { className?: string }) {
	return (
		<svg aria-hidden="true" className={className} viewBox="0 0 120 96">
			<g transform="translate(22 -2) scale(3.3)">
				<SmissmasEmblemArt emblem="tree" />
			</g>
			<g transform="translate(-6 46) scale(2.2)">
				<SmissmasEmblemArt emblem="present" />
			</g>
			<g transform="translate(70 54) scale(1.9) rotate(6 12 12)">
				<g transform="translate(24 0) scale(-1 1)">
					<SmissmasEmblemArt emblem="present" />
				</g>
			</g>
			<g transform="translate(36 66) scale(1.35)">
				<g stroke={INK} strokeLinejoin="round" strokeWidth=".9">
					<rect fill={GREEN} height="9" width="13" x="5" y="11" />
					<rect fill="#5f8a2c" height="3.4" width="15" x="4" y="8.4" />
					<rect
						fill={CREAM}
						height="12.6"
						stroke="none"
						width="2"
						x="10.5"
						y="8.4"
					/>
				</g>
			</g>
		</svg>
	);
}

/** The B.M.O.C. on its own, for headings. */
export function SantaHat({ className }: { className?: string }) {
	return (
		<svg aria-hidden="true" className={className} viewBox="0 0 24 24">
			<SantaHatArt />
		</svg>
	);
}
