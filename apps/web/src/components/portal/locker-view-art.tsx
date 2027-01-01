// Item art for the Locker: a drawn slot icon for every cosmetic kind.

import Image from "next/image";
import type { CSSProperties } from "react";

import type { CosmeticItem } from "../cosmetics/types";
import { TfPaintCan } from "../tf-backpack-art";
import { UNUSUAL_TINT } from "./locker-view-items";
import { CLASS_ICON_URLS } from "./shared";
import { SheenArt } from "./sheen-art";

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

export function ItemArt({ item }: { item: CosmeticItem }) {
	if (item.kind === "sheen") {
		// The sheen on its own TF2 weapon in 3D (sheen-art.tsx).
		return <SheenArt color={item.color} sheen={item.sheen} />;
	}
	if (item.kind === "paint") {
		// TF2's own paint can, tinted in the paint (tf-backpack-art.tsx).
		return (
			<span aria-hidden="true" className="lk-art lk-can">
				<TfPaintCan
					color={item.color}
					color2={item.color2}
					shine={item.shine === true}
				/>
			</span>
		);
	}
	if (item.image && (item.kind === "lobby" || item.kind === "loading")) {
		// A full-size picture of the site, so it is asked for at tile size.
		return (
			<span
				aria-hidden="true"
				className="lk-art lk-art--image"
				data-kind={item.kind}
			>
				<Image alt="" height={36} sizes="200px" src={item.image} width={64} />
			</span>
		);
	}
	if (item.image) {
		const gold = item.kind === "australium";
		return (
			<span
				aria-hidden="true"
				className={`lk-art lk-art--image${gold ? " lk-art--gold" : ""}`}
				data-kind={item.kind}
				// The gold glint is cut to the weapon's own outline (weapon-art.css).
				style={
					gold
						? ({ "--art": `url("${item.image}")` } as CSSProperties)
						: undefined
				}
			>
				<Image alt="" height={64} src={item.image} unoptimized width={64} />
				{gold ? <span className="lk-art__gold" /> : null}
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
		case "avatar":
			// The class picture; the merc himself stands on the card beside it.
			return (
				<span aria-hidden="true" className="lk-art lk-art--image">
					<Image
						alt=""
						height={64}
						src={`/assets/tf2/class-${item.classes?.[0] ?? "soldier"}.png`}
						width={64}
					/>
				</span>
			);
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
