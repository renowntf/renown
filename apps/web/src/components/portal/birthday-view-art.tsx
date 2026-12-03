// Gift art for the birthday crate, drawn in TF2's flat painted look.

import type { BirthdayGift } from "@renown/game-data";
import { BIRTHDAY_QUALITY_COLOURS } from "@renown/game-data";
import type { CSSProperties } from "react";

function PartyHat() {
	return (
		<svg aria-hidden="true" viewBox="0 0 64 64">
			<path d="M32 6 50 54H14Z" fill="#b8383b" />
			<path
				d="M32 6 36.6 18H27.4ZM24.3 26h15.4l3 8H21.3ZM18.2 42h27.6l3 8H15.2Z"
				fill="#f3e3c3"
			/>
			<path d="M32 6 50 54H32Z" fill="#000" opacity=".14" />
			<ellipse cx="32" cy="55" fill="#7a2427" rx="19" ry="4" />
			<circle cx="32" cy="7" fill="#f2c14e" r="6" />
			<circle cx="30" cy="5" fill="#fff4c9" r="2" />
		</svg>
	);
}

function NoiseMaker() {
	return (
		<svg aria-hidden="true" viewBox="0 0 64 64">
			<path d="M8 40 34 30l2 10-26 6Z" fill="#5885a2" />
			<path
				d="M14 38.4 18 37l1.2 7-4 .9ZM24 35l4-1.4 1.4 7.6-4 .9Z"
				fill="#f3e3c3"
			/>
			<path
				d="M35 30c10-6 20-4 20 4s-9 9-12 4 2-8 6-6"
				fill="none"
				stroke="#b8383b"
				strokeLinecap="round"
				strokeWidth="5"
			/>
			<circle cx="7" cy="43" fill="#f2c14e" r="4" />
		</svg>
	);
}

function Balloons() {
	return (
		<svg aria-hidden="true" viewBox="0 0 64 64">
			<path
				d="M24 36c2 8-4 14 2 24M40 34c-2 9 4 14-1 26"
				fill="none"
				stroke="#3b2a1a"
				strokeWidth="1.5"
			/>
			<ellipse cx="22" cy="22" fill="#b8383b" rx="13" ry="15" />
			<ellipse cx="42" cy="20" fill="#5885a2" rx="13" ry="15" />
			<path d="M20 37h5l-2.5 3ZM40 35h5l-2.5 3Z" fill="#3b2a1a" />
			<ellipse cx="17" cy="15" fill="#fff" opacity=".35" rx="3" ry="5" />
			<ellipse cx="37" cy="13" fill="#fff" opacity=".35" rx="3" ry="5" />
		</svg>
	);
}

function PaintCan({ colour }: { colour: string }) {
	return (
		<svg aria-hidden="true" viewBox="0 0 64 64">
			<path d="M14 18h36v36a4 4 0 0 1-4 4H18a4 4 0 0 1-4-4Z" fill="#8b9096" />
			<path d="M14 26h36v20H14Z" fill="#e9dcc0" />
			<path d="M20 30h24v12H20Z" fill={colour} />
			<ellipse cx="32" cy="18" fill="#b9bec4" rx="18" ry="5" />
			<ellipse cx="32" cy="18" fill={colour} rx="13" ry="3" />
			<path d="M26 18c0 6 2 9 3 9s1-4 3-4 1 6 3 6 2-5 2-11" fill={colour} />
		</svg>
	);
}

function Confetti() {
	const bits = [
		[10, 14, "#b8383b", 20],
		[50, 10, "#5885a2", -30],
		[56, 34, "#f2c14e", 40],
		[8, 40, "#5885a2", -15],
		[20, 54, "#f2c14e", 60],
		[46, 54, "#b8383b", -50],
		[32, 6, "#f3e3c3", 10],
		[30, 58, "#5885a2", 80],
	] as const;
	return (
		<svg aria-hidden="true" viewBox="0 0 64 64">
			<circle cx="32" cy="32" fill="#8650ac" opacity=".28" r="20" />
			<circle cx="32" cy="32" fill="#3b2a1a" r="11" />
			<circle cx="32" cy="28" fill="#c9a27a" r="5" />
			<path d="M24 41c2-6 14-6 16 0Z" fill="#c9a27a" />
			{bits.map(([x, y, fill, turn]) => (
				<rect
					fill={fill}
					height="7"
					key={`${x}-${y}`}
					transform={`rotate(${turn} ${x} ${y})`}
					width="4"
					x={x - 2}
					y={y - 3.5}
				/>
			))}
		</svg>
	);
}

function RefinedMetal() {
	return (
		<svg aria-hidden="true" viewBox="0 0 64 64">
			{[0, 1, 2].map((index) => (
				<g
					key={index}
					transform={`translate(${index * 6 - 6} ${index * -8 + 8})`}
				>
					<path d="M14 40 24 30h28l-10 10Z" fill="#d7dade" />
					<path d="M14 40h28v10H14Z" fill="#9ea4ab" />
					<path d="M42 40 52 30v10L42 50Z" fill="#6f767e" />
				</g>
			))}
		</svg>
	);
}

export function BoostStamp() {
	return (
		<span className="bd-boost">
			<b>2x</b>
			<small>XP · 24 h</small>
		</span>
	);
}

export function GiftArt({ gift }: { gift: BirthdayGift }) {
	switch (gift.kind) {
		case "avatar_hat":
			return <PartyHat />;
		case "sound":
			return <NoiseMaker />;
		case "profile_effect":
			return <Balloons />;
		case "name_colour":
			return <PaintCan colour="#f29bb8" />;
		case "unusual":
			return <Confetti />;
		case "metal":
			return <RefinedMetal />;
		case "boost":
			return <BoostStamp />;
		case "title":
			return (
				<span className="bd-tag">
					<i aria-hidden="true" />
					{gift.label}
				</span>
			);
		case "nameplate":
			return <span className="bd-plate">Cake Day</span>;
		default:
			return null;
	}
}

export function GiftSlot({
	delay,
	gift,
}: {
	/** Seconds before it lands, for the reveal. */
	delay?: number;
	gift: BirthdayGift;
}) {
	return (
		<li
			className="bd-slot"
			style={
				delay === undefined
					? undefined
					: ({ "--d": `${delay}s` } as CSSProperties)
			}
			title={gift.what}
		>
			<span className="bd-slot__art">
				<GiftArt gift={gift} />
			</span>
			<b style={{ color: BIRTHDAY_QUALITY_COLOURS[gift.quality] }}>
				{gift.label}
			</b>
			<small>{gift.what}</small>
		</li>
	);
}

export function PartyHatMini() {
	return (
		<svg aria-hidden="true" className="bd-minihat" viewBox="0 0 20 22">
			<path d="M10 2 17 20H3Z" fill="#b8383b" />
			<path d="M8.4 8h3.2l1.2 3H7.2ZM6 14h8l1.2 3H4.8Z" fill="#f3e3c3" />
			<circle cx="10" cy="2.5" fill="#f2c14e" r="2.5" />
		</svg>
	);
}
