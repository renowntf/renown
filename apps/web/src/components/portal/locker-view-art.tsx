// Item art for the Locker: a drawn slot icon for every cosmetic kind.

import Image from "next/image";
import type { CSSProperties } from "react";

import type { CosmeticItem } from "../cosmetics/types";
import { TEAM_BLU, TEAM_RED, UNUSUAL_TINT } from "./locker-view-items";
import { CLASS_ICON_URLS } from "./shared";

function HatShape() {
	return (
		<svg aria-hidden="true" className="lk-art__hat" viewBox="0 0 64 48">
			<path d="M18 6h28l3 28H15z" />
			<path d="M4 34c8-4 48-4 56 0v6c-8 4-48 4-56 0z" />
			<path className="lk-art__band" d="M15.6 26h32.8l.7 6H14.9z" />
		</svg>
	);
}

function PoseShape() {
	return (
		<svg aria-hidden="true" className="lk-art__pose" viewBox="0 0 48 64">
			<circle cx="24" cy="9" r="7" />
			<path d="M16 19h16l4 20h-6l-2 23h-8l-2-23h-6z" />
			<path d="M16 21l-12 10 3 4 11-8zM32 21l12-12-3-4-12 11z" />
		</svg>
	);
}

/** An inked shotgun, the weapon a killstreak sheen is shown on. */
function GunShape() {
	return (
		<svg aria-hidden="true" className="lk-art__gun" viewBox="0 0 60 30">
			<path d="M2 9h40l3-3h12v7H44l-2 3H24l-3 4h-6z" />
			<path className="lk-art__wood" d="M2 9h13l6 11-4 8H8l2-8-8-5z" />
			<path d="M26 16h9l-1 6h-7z" />
		</svg>
	);
}

export function ItemArt({ item }: { item: CosmeticItem }) {
	if (item.kind === "sheen") {
		const team = item.color === "team";
		return (
			<span
				aria-hidden="true"
				className="lk-art lk-art--sheen"
				data-team={team}
				style={
					team
						? undefined
						: ({ "--sheen": item.color ?? "#f2ac0a" } as CSSProperties)
				}
			>
				<GunShape />
				<span className="lk-art__glint" />
			</span>
		);
	}
	if (item.kind === "paint") {
		const team = item.color === "team";
		return (
			<span
				aria-hidden="true"
				className="lk-art lk-can"
				data-shine={item.shine === true}
				data-team={team}
				style={
					{
						"--paint": team ? TEAM_RED : (item.color ?? "#7c6c57"),
						"--paint-2": team ? TEAM_BLU : (item.color ?? "#7c6c57"),
					} as CSSProperties
				}
			>
				<span className="lk-can__lid" />
				<span className="lk-can__body">
					<span className="lk-can__label" />
				</span>
			</span>
		);
	}
	if (item.image) {
		return (
			<span
				aria-hidden="true"
				className={`lk-art lk-art--image${item.kind === "australium" ? "lk-art--gold" : ""}`}
			>
				<Image alt="" height={64} src={item.image} unoptimized width={64} />
			</span>
		);
	}
	switch (item.kind) {
		case "hat": {
			const only = item.classes?.length === 1 ? item.classes[0] : undefined;
			const icon = only ? CLASS_ICON_URLS[only.toLowerCase()] : undefined;
			return (
				<span aria-hidden="true" className="lk-art lk-art--hat">
					<HatShape />
					{icon ? (
						<Image
							alt=""
							className="lk-art__class"
							height={22}
							src={icon}
							unoptimized
							width={22}
						/>
					) : null}
				</span>
			);
		}
		case "unusual":
			return (
				<span
					aria-hidden="true"
					className="lk-art lk-art--unusual"
					style={
						{
							"--fx": UNUSUAL_TINT[item.effect ?? item.id] ?? "#a66bd0",
						} as CSSProperties
					}
				>
					<HatShape />
				</span>
			);
		case "frame":
			return (
				<span
					aria-hidden="true"
					className="lk-art lk-art--frame"
					data-look={item.effect ?? item.id}
				>
					<span />
				</span>
			);
		case "nameplate":
			return (
				<span
					aria-hidden="true"
					className="lk-art lk-art--plate"
					data-look={item.effect ?? item.id}
				>
					<span>Name</span>
				</span>
			);
		case "backdrop":
			// The same drawing the avatar wears (cosmetics.css, .cos-bd).
			return (
				<span aria-hidden="true" className="lk-art lk-art--backdrop">
					<span className="cos-bd" data-look={item.effect ?? item.id} />
					<i />
				</span>
			);
		case "banner":
			return (
				<span aria-hidden="true" className="lk-art lk-art--banner">
					<span />
				</span>
			);
		case "profileEffect":
			return (
				<span aria-hidden="true" className="lk-art lk-art--card">
					<span />
					<span />
					<span />
				</span>
			);
		case "title":
			return (
				<span aria-hidden="true" className="lk-art lk-art--tag">
					<span>{item.name.split(" ")[0]}</span>
				</span>
			);
		case "noisemaker":
			return (
				<span aria-hidden="true" className="lk-art lk-art--sound">
					<svg aria-hidden="true" viewBox="0 0 48 48">
						<path d="M8 18h8l12-10v32L16 30H8z" />
						<path
							className="lk-art__wave"
							d="M33 16c4 4 4 12 0 16M38 11c7 7 7 19 0 26"
						/>
					</svg>
				</span>
			);
		case "pose":
			return (
				<span aria-hidden="true" className="lk-art lk-art--pose">
					<PoseShape />
				</span>
			);
		default:
			return <span aria-hidden="true" className="lk-art" />;
	}
}

export function Padlock() {
	return (
		<svg aria-hidden="true" className="lk-lock" viewBox="0 0 20 24">
			<path d="M5 10V7a5 5 0 0 1 10 0v3" fill="none" strokeWidth="3" />
			<rect height="12" rx="2" width="18" x="1" y="10" />
		</svg>
	);
}
