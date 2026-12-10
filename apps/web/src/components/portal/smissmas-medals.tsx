"use client";

// Smissmas medals, stamps and reward pictures, drawn in the same hand as the
// site's other medals around the emblems of smissmas-art.tsx.

import type { SmissmasEmblem, SmissmasRewardKind } from "@renown/game-data";
import { type ReactNode, useId } from "react";

import { SantaHatArt, SmissmasEmblemArt } from "./smissmas-art";
import {
	BRASS,
	CREAM,
	GOLD,
	GREEN,
	GREEN_DARK,
	groundOf,
	INK,
	RED,
	RED_DARK,
} from "./smissmas-palette";

/** TF2's Festivizer bulbs (festive_lights_red), as in smissmas.css: the
 *  glass in units of its width, and each colour from socket to tip. */
const FESTIVE_GLASS =
	"M-.5 1V3.05C-.5 3.38-.24 3.52-.12 3.68L0 3.85.12 3.68C.24 3.52.5 3.38.5 3.05V1Z";
const FESTIVE_TONES = ["team", "amber", "green"] as const;
const FESTIVE_LIT = {
	amber: ["#ffd35a", "#ffbf54", "#ff9410", "#f48800"],
	green: ["#c6ff4a", "#b5ff26", "#a5ff00", "#89d500"],
	team: ["#f94700", "#ef1500", "#c80902", "#a70905"],
} as const;

/** A Smissmas contract's medal: a RED and green ribbon, a brass rim with
 *  snow on it, and the contract's emblem on the enamel. */
export function SmissmasMedal({
	badge,
	emblem,
}: {
	badge: string;
	emblem: SmissmasEmblem;
}) {
	const id = useId();
	const rim = `${id}-rim`;
	const [light, mid, dark] = BRASS;
	const [ground, groundDark] = groundOf(emblem);
	return (
		<svg
			aria-label={`${badge} badge`}
			className="rn-medal xm-medal"
			role="img"
			viewBox="0 0 64 64"
		>
			<defs>
				<linearGradient id={rim} x1="0.15" x2="0.85" y1="0.05" y2="0.95">
					<stop offset="0" stopColor={light} />
					<stop offset="0.5" stopColor={mid} />
					<stop offset="1" stopColor={dark} />
				</linearGradient>
			</defs>

			{/* Ribbon: RED, green down the middle, a gold thread each side. */}
			<path d="M17.5 1h29l-5.5 22h-18z" fill={RED} />
			<path d="M26.4 1h11.2l-1.5 22h-8.2z" fill={GREEN} />
			<path d="M25.6 1h1.2l1 22h-1.2zM37.2 1h1.2l-1.8 22h-1.2z" fill={GOLD} />
			<path d="M21.3 16h21.4L41 23H23z" fill="#000" opacity=".28" />

			<circle cx="32" cy="39" fill={dark} r="23" />
			<circle cx="32" cy="38.2" fill={`url(#${rim})`} r="22.6" />
			<circle cx="32" cy="38.5" fill={dark} r="18.2" />
			<circle cx="32" cy="39" fill={groundDark} r="17.2" />
			<circle cx="32" cy="39.6" fill={ground} r="16" />

			<g transform="translate(19.4 26.4) scale(1.05)">
				<SmissmasEmblemArt emblem={emblem} />
			</g>

			{/* Snow settled on the top of the rim. */}
			<path
				d="M14.6 30.2a19.6 19.6 0 0 1 34.8 0"
				fill="none"
				stroke={CREAM}
				strokeLinecap="round"
				strokeWidth="4.6"
			/>
			<circle cx="21" cy="24.6" fill={CREAM} r="1.9" />
			<circle cx="40.6" cy="22.6" fill={CREAM} r="1.6" />
		</svg>
	);
}

const HOLES = 11;

/** A Smissmas stamp for the Collector's Book: perforated, a RED or green
 *  field with the contract's emblem, cancelled once the contract is done. */
export function SmissmasStamp({
	cancelled,
	emblem,
	label,
}: {
	cancelled: boolean;
	emblem: SmissmasEmblem;
	label: string;
}) {
	const id = useId();
	const mask = `${id}-perf`;
	const [ground, groundDark] = groundOf(emblem);
	const holes: ReactNode[] = [];
	for (let i = 0; i <= HOLES; i++) {
		const x = 6 + (52 * i) / HOLES;
		const y = 4 + (56 * i) / HOLES;
		holes.push(
			<circle cx={x} cy={4} key={`t${i}`} r="1.9" />,
			<circle cx={x} cy={60} key={`b${i}`} r="1.9" />,
			<circle cx={6} cy={y} key={`l${i}`} r="1.9" />,
			<circle cx={58} cy={y} key={`r${i}`} r="1.9" />
		);
	}
	return (
		<svg
			aria-label={`${label}, Smissmas stamp`}
			className="xm-stamp"
			role="img"
			viewBox="0 0 64 64"
		>
			<defs>
				<mask id={mask}>
					<rect fill="#fff" height="64" width="64" />
					<g fill="#000">{holes}</g>
				</mask>
			</defs>
			<g mask={`url(#${mask})`}>
				<rect fill={CREAM} height="56" width="52" x="6" y="4" />
				<rect fill={groundDark} height="40" width="44" x="10" y="8" />
				<rect fill={ground} height="37" width="41" x="11.5" y="9.5" />
				{/* A drift of snow along the foot of the picture. */}
				<path
					d="M11.5 46.5v-3c3-2 6-.6 9-1.6s5.6.8 8.6-.4 6 .6 9 0 6 1.2 8.6.2 4.4.4 5.8 1.2v3.6z"
					fill={CREAM}
				/>
				<g transform="translate(17.6 11.6) scale(1.2)">
					<SmissmasEmblemArt emblem={emblem} />
				</g>
				<text
					className="xm-stamp__word"
					fill={RED_DARK}
					fontSize="7.4"
					textAnchor="middle"
					x="32"
					y="56.4"
				>
					SMISSMAS
				</text>
				{cancelled ? (
					<g
						fill="none"
						opacity=".62"
						stroke={INK}
						strokeLinecap="round"
						strokeWidth="1.3"
					>
						<circle cx="45" cy="17" r="8.6" />
						<path d="M30 12.6c3-1.6 5 1.6 8 0M28.6 17c3-1.6 5 1.6 8 0M30 21.4c3-1.6 5 1.6 8 0" />
					</g>
				) : null}
			</g>
		</svg>
	);
}

/** The picture of a Smissmas reward on the reward shelf. */
export function SmissmasRewardArt({
	colors,
	image,
	kind,
	label,
}: {
	colors?: readonly string[];
	/** For a hat: TF2's own backpack icon. */
	image?: string;
	kind: SmissmasRewardKind;
	label: string;
}) {
	const id = useId();
	switch (kind) {
		case "hat": {
			const year = /\b\d{4}\b/.exec(label)?.[0];
			return (
				<svg aria-hidden="true" className="xm-reward__art" viewBox="0 0 64 64">
					{image ? (
						<image height="84" href={image} width="84" x="-12" y="-16" />
					) : (
						<g transform="translate(5 4) scale(2.2)">
							<SantaHatArt />
						</g>
					)}
					{/* The hat is dated: a brass tag on a string. */}
					{year ? (
						<g transform="rotate(-9 44 52)">
							<path
								d="M35 40c2 3 4 5 6 6"
								fill="none"
								stroke={INK}
								strokeLinecap="round"
								strokeWidth="1"
							/>
							<path
								d="M38 46h20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H38l-4-6z"
								fill={BRASS[0]}
								stroke={BRASS[2]}
								strokeLinejoin="round"
								strokeWidth="1.3"
							/>
							<circle cx="38.6" cy="52" fill={BRASS[2]} r="1.1" />
							<text
								className="xm-stamp__word"
								fill={BRASS[2]}
								fontSize="8.4"
								textAnchor="middle"
								x="49.6"
								y="55.2"
							>
								{year}
							</text>
						</g>
					) : null}
				</svg>
			);
		}
		case "paint": {
			const [top = RED, bottom = GREEN] = colors ?? [];
			return (
				<svg aria-hidden="true" className="xm-reward__art" viewBox="0 0 64 64">
					{/* A Mann Co. paint can, two colours in the splash. */}
					<ellipse cx="32" cy="50" fill="#5d554a" rx="17" ry="5" />
					<path
						d="M15 22v28c0 2.8 7.6 5 17 5s17-2.2 17-5V22z"
						fill="#b9ae99"
						stroke={INK}
						strokeWidth="1.4"
					/>
					<path d="M15 31h34v10H15z" fill={CREAM} />
					<text
						className="xm-stamp__word"
						fill={INK}
						fontSize="6.6"
						textAnchor="middle"
						x="32"
						y="38.6"
					>
						MANN CO.
					</text>
					<ellipse
						cx="32"
						cy="22"
						fill={top}
						rx="17"
						ry="5"
						stroke={INK}
						strokeWidth="1.4"
					/>
					<path
						d="M32 22c-6 0-10 1-12 2 4 1 8 0 12-.4 4 .4 8 1.4 12 .4-2-1-6-2-12-2z"
						fill={bottom}
					/>
					<path
						d="M38 26v8c0 1.6 2.4 1.6 2.4 0v-8"
						fill={top}
						stroke={INK}
						strokeWidth="1"
					/>
				</svg>
			);
		}
		case "banner":
			return (
				<svg aria-hidden="true" className="xm-reward__art" viewBox="0 0 64 64">
					<path
						d="M10 9h44"
						stroke="#6b4423"
						strokeLinecap="round"
						strokeWidth="3"
					/>
					<path
						d="M14 10h36v40l-18-8-18 8z"
						fill={GREEN}
						stroke={INK}
						strokeLinejoin="round"
						strokeWidth="1.4"
					/>
					{/* The Foundry under snow: chimneys and a roofline. */}
					<path d="M18 38V28h5v-6h3v6h4l6-4 6 4v10z" fill={GREEN_DARK} />
					<path
						d="M18 28.4h5M26 28.4h4l6-4 6 4"
						fill="none"
						stroke={CREAM}
						strokeLinecap="round"
						strokeWidth="2"
					/>
					<path
						d="M14 10h36v5c-3 1.6-6-.6-9 .6s-6-.8-9 .4-6-.6-9 .4-6-1.2-9-.4z"
						fill={CREAM}
					/>
					<circle cx="24" cy="20" fill={CREAM} r=".9" />
					<circle cx="40" cy="19" fill={CREAM} r="1" />
					<circle cx="33" cy="33" fill={GOLD} r="1.1" />
				</svg>
			);
		case "frame": {
			// TF2's Festivizer lights (smissmas.css --xm-lights-*) strung round
			// the frame: RED, amber and green in the game's order, clockwise
			// from the top left, every bulb pointing out from the wire.
			const sides = [
				{ angle: 180, at: (s: number) => [s, 10] },
				{ angle: -90, at: (s: number) => [54, s] },
				{ angle: 0, at: (s: number) => [64 - s, 54] },
				{ angle: 90, at: (s: number) => [10, 64 - s] },
			];
			const bulbs: ReactNode[] = [];
			sides.forEach((side, sideIndex) => {
				for (let i = 0; i < 5; i++) {
					const [x, y] = side.at(16 + i * 8);
					const tone = FESTIVE_TONES[(sideIndex * 5 + i) % 3];
					bulbs.push(
						<g
							key={`${sideIndex}-${i}`}
							transform={`translate(${x} ${y}) rotate(${side.angle}) scale(2.1)`}
						>
							<path d={FESTIVE_GLASS} fill={`url(#${id}-${tone})`} />
							<rect
								fill="#2e3429"
								height="1.05"
								rx=".14"
								width="1.05"
								x="-.525"
								y="-.15"
							/>
							<rect
								fill="#3e4537"
								height=".26"
								rx=".1"
								width="1.23"
								x="-.615"
								y=".86"
							/>
							<rect
								fill="#fff"
								height="1.55"
								opacity=".55"
								rx=".07"
								width=".14"
								x="-.3"
								y="1.4"
							/>
						</g>
					);
				}
			});
			return (
				<svg aria-hidden="true" className="xm-reward__art" viewBox="0 0 64 64">
					<defs>
						{FESTIVE_TONES.map((tone) => (
							<linearGradient
								id={`${id}-${tone}`}
								key={tone}
								x1="0"
								x2="0"
								y1="0"
								y2="1"
							>
								{FESTIVE_LIT[tone].map((color, i) => (
									<stop key={color} offset={i / 3} stopColor={color} />
								))}
							</linearGradient>
						))}
					</defs>
					<rect
						fill="#3a332c"
						height="44"
						rx="3"
						stroke={INK}
						strokeWidth="1.4"
						width="44"
						x="10"
						y="10"
					/>
					<rect fill="#1e1a17" height="32" width="32" x="16" y="16" />
					<path
						d="M24 46c0-6 3.6-9 8-9s8 3 8 9M32 35a5 5 0 1 0 0-10 5 5 0 0 0 0 10z"
						fill="#5d554a"
					/>
					<rect
						fill="none"
						height="44"
						rx="3"
						stroke="#2f3629"
						strokeWidth="1.3"
						width="44"
						x="10"
						y="10"
					/>
					{bulbs}
				</svg>
			);
		}
		case "title":
			return (
				<svg aria-hidden="true" className="xm-reward__art" viewBox="0 0 64 64">
					<defs>
						<linearGradient id={`${id}-plate`} x1="0" x2="0" y1="0" y2="1">
							<stop offset="0" stopColor={BRASS[0]} />
							<stop offset="1" stopColor={BRASS[1]} />
						</linearGradient>
					</defs>
					{/* A brass name plate with the title engraved, a sprig of holly. */}
					<rect
						fill={`url(#${id}-plate)`}
						height="22"
						rx="3"
						stroke={BRASS[2]}
						strokeWidth="1.4"
						width="52"
						x="6"
						y="22"
					/>
					<text
						className="xm-stamp__word"
						fill={BRASS[2]}
						fontSize={label.length > 10 ? 6.4 : 7.6}
						textAnchor="middle"
						x="32"
						y="36"
					>
						{label.toUpperCase()}
					</text>
					<path
						d="M44 22c2-5 6-6 9-5-1 3-4 6-9 5zM44 22c-1-5 1-9 4-10 1 3 0 7-4 10z"
						fill={GREEN}
						stroke={INK}
						strokeWidth=".8"
					/>
					<circle
						cx="44.6"
						cy="21.4"
						fill={RED}
						r="2"
						stroke={INK}
						strokeWidth=".7"
					/>
				</svg>
			);
		default:
			return null;
	}
}
