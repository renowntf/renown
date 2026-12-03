"use client";

// How an item of the Collector's Book is drawn in its mount: a medal, a map
// stamp, a paint can, a hat, a boss portrait, a robot tile or its picture.

import type { CSSProperties } from "react";

import { QUALITY_COLORS } from "../cosmetics/types";
import type { BookItem, StampFace } from "./collector-book-types";
import { FestiveWeapon } from "./festive-weapon";
import { Medal, ServiceMedal } from "./medal";
import { SmissmasStamp } from "./smissmas-medals";

/** Team Spirit: half RED, half BLU. */
const TEAM_SPIRIT = "linear-gradient(90deg, #b8383b 50%, #5885a2 50%)";

/** The colour of each unusual effect drawn in the browser. */
const EFFECT_COLORS: Record<string, string> = {
	"burning-flames": "#e2701f",
	"circling-tf-logo": "#cf7336",
	"green-energy": "#6bbf3a",
	"purple-energy": "#8650ac",
	"scorching-flames": "#f0a020",
	sunbeams: "#f2c94c",
};

/** A TF2 paint can in the item's colour. Team Spirit is half RED, half BLU. */
function PaintCan({ color, shine }: { color?: string; shine?: boolean }) {
	const team = color === "team";
	return (
		<span
			aria-hidden="true"
			className="cb-cos-can"
			data-shine={Boolean(shine)}
			data-team={team}
			style={
				{
					"--paint": team ? TEAM_SPIRIT : (color ?? "#7c6c57"),
				} as CSSProperties
			}
		>
			<span className="cb-cos-can__label" />
		</span>
	);
}

/** A hat's shape, for hats with no picture yet. */
function HatShape({ halo }: { halo?: string }) {
	return (
		<svg aria-hidden="true" className="cb-cos-hat" viewBox="0 0 64 64">
			{halo ? (
				<g fill="none" stroke={halo} strokeLinecap="round">
					<circle cx="32" cy="30" opacity="0.5" r="26" strokeWidth="3" />
					<circle
						cx="32"
						cy="30"
						r="19"
						strokeDasharray="5 7"
						strokeWidth="3"
					/>
					<circle cx="12" cy="16" fill={halo} r="2.5" stroke="none" />
					<circle cx="53" cy="20" fill={halo} r="2" stroke="none" />
					<circle cx="46" cy="6" fill={halo} r="1.8" stroke="none" />
				</g>
			) : null}
			<path d="M21 44V24c0-5 5-8 11-8s11 3 11 8v20Z" fill="#3b3532" />
			<path d="M21 37h22v5H21Z" fill="#b8383b" />
			<path
				d="M9 45c0-2 2-3 4-3h38c2 0 4 1 4 3s-2 4-4 4H13c-2 0-4-2-4-4Z"
				fill="#2a2725"
			/>
		</svg>
	);
}

/** A map stamp: the map's picture in a perforated frame, the missions as
 * holes along the foot, the maker's cancellation mark on community stamps. */
function StampArt({ stamp }: { stamp: StampFace }) {
	const full = stamp.missions > 0 && stamp.cleared === stamp.missions;
	return (
		<span
			className="cb-stamp"
			data-community={stamp.community}
			data-full={full}
		>
			<span className="cb-stamp__pic">
				{/* biome-ignore lint/performance/noImgElement: small local picture */}
				<img alt="" decoding="async" height={72} src={stamp.image} width={96} />
				{stamp.community ? (
					<span aria-hidden="true" className="cb-stamp__mark">
						{stamp.maker ? `by ${stamp.maker.split(",")[0]}` : "Workshop"}
					</span>
				) : null}
			</span>
			<span aria-hidden="true" className="cb-stamp__holes">
				{Array.from({ length: Math.min(stamp.missions, 8) }, (_, hole) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: fixed holes
					<i data-punched={hole < stamp.cleared} key={hole} />
				))}
			</span>
		</span>
	);
}

export function ItemArt({ item }: { item: BookItem }) {
	if (item.smissmas) {
		return (
			<SmissmasStamp
				cancelled={item.owned}
				emblem={item.smissmas}
				label={item.label}
			/>
		);
	}
	if (item.stamp) {
		return <StampArt stamp={item.stamp} />;
	}
	if (item.cosmetic?.kind === "paint") {
		return <PaintCan color={item.cosmetic.color} shine={item.cosmetic.shine} />;
	}
	if (item.cosmetic?.kind === "unusual" && !item.image) {
		const effect = item.cosmetic.effect;
		return (
			<HatShape
				halo={(effect && EFFECT_COLORS[effect]) || QUALITY_COLORS.unusual}
			/>
		);
	}
	if (item.cosmetic && !item.image) {
		// A hat with no picture yet: its class emblem, or a hat's shape.
		return item.cosmetic.classIcon ? (
			// biome-ignore lint/performance/noImgElement: small local emblem
			<img
				alt=""
				decoding="async"
				height={96}
				src={item.cosmetic.classIcon}
				width={96}
			/>
		) : (
			<HatShape />
		);
	}
	if (item.badge) {
		return <Medal badge={item.badge} />;
	}
	if (item.service) {
		return <ServiceMedal badge={item.service} locked={!item.owned} />;
	}
	if (item.boss) {
		// The boss's portrait on Haunted quality's plate, with a little
		// lantern glow behind it.
		return (
			<span
				className="cb-robot cb-boss"
				data-boss={item.boss.gameId}
				data-kind="halloween"
			>
				{/* biome-ignore lint/performance/noImgElement: small local portrait */}
				<img alt="" decoding="async" height={64} src={item.image} width={64} />
			</span>
		);
	}
	if (item.robot) {
		// The wave bar tile: TF2's icon on its plate. Giants and bosses get
		// the red plate the wave bar gives them.
		return (
			<span className="cb-robot" data-kind={item.robot.robot.kind}>
				{/* biome-ignore lint/performance/noImgElement: small local icon */}
				<img alt="" decoding="async" height={64} src={item.image} width={64} />
				<FestiveWeapon robotClass={item.robot.robot.className} />
			</span>
		);
	}
	return (
		// biome-ignore lint/performance/noImgElement: small local painting
		<img alt="" decoding="async" height={96} src={item.image} width={96} />
	);
}
