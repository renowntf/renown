"use client";

// The picture of a season pass reward: the real cosmetic where the cosmetics
// code can draw it (an avatar frame), otherwise a flat TF2-menu style icon of
// what the thing is, coloured by the reward (a paint can in its paint).
// Australium bars are the live 3D bar (components/currency-3d).

import type { BattlePassReward } from "@renown/game-data";
import Image from "next/image";
import type { CSSProperties } from "react";

import { optimizedImage } from "@/lib/optimized-image";

import { CosmeticAvatar } from "../cosmetics/profile-card";
import { FRAME_IDS, type FrameId, QUALITY_COLORS } from "../cosmetics/types";
import { Currency3D } from "../currency-3d/currency-3d";

import "../../styles/season-pass.css";

type Vars = CSSProperties & Record<`--${string}`, string>;

export function knownFrame(look: string | undefined): FrameId | undefined {
	return look && (FRAME_IDS as readonly string[]).includes(look)
		? (look as FrameId)
		: undefined;
}

function Icon({ kind }: { kind: BattlePassReward["kind"] }) {
	switch (kind) {
		case "paint":
			return (
				<>
					<path
						className="bp-art__fill"
						d="M14 22h36v30a4 4 0 0 1-4 4H18a4 4 0 0 1-4-4z"
					/>
					<path d="M14 22h36v30a4 4 0 0 1-4 4H18a4 4 0 0 1-4-4z" />
					<ellipse className="bp-art__fill" cx="32" cy="22" rx="18" ry="5" />
					<ellipse cx="32" cy="22" rx="18" ry="5" />
					<path d="M20 16c4-8 20-8 24 0" />
					<path className="bp-art__drip" d="M22 27v9M30 27v5M40 27v12" />
				</>
			);
		case "hat":
			return (
				<>
					<path className="bp-art__fill" d="M20 14h24v30H20z" />
					<path d="M20 14h24v30H20zM8 44h48v6H8z" />
					<path className="bp-art__band" d="M20 36h24v6H20z" />
				</>
			);
		case "frame":
		case "unusual":
		case "casualBadge":
			return (
				<>
					<circle className="bp-art__fill" cx="32" cy="32" r="22" />
					<circle cx="32" cy="32" r="22" />
					<circle className="bp-art__hole" cx="32" cy="32" r="13" />
					<path d="M32 6v6M32 52v6M6 32h6M52 32h6" />
				</>
			);
		case "nameplate":
			return (
				<>
					<path className="bp-art__fill" d="M6 22h52v20H6z" />
					<path d="M6 22h52v20H6z" />
					<path d="M14 32h22M14 37h14" />
					<circle cx="50" cy="32" r="3" />
				</>
			);
		case "banner":
			return (
				<>
					<path className="bp-art__fill" d="M8 14h48v28H8z" />
					<path d="M8 14h48v28H8z" />
					<path d="M8 36l12-10 10 8 8-6 18 12" />
					<path d="M18 42v10M46 42v10" />
				</>
			);
		case "profileEffect":
			return (
				<>
					<path className="bp-art__fill" d="M12 8h40v48H12z" />
					<path d="M12 8h40v48H12z" />
					<path d="M12 22h40" />
					<circle cx="22" cy="32" r="2" />
					<circle cx="38" cy="28" r="2" />
					<circle cx="30" cy="42" r="2" />
					<circle cx="44" cy="46" r="2" />
					<circle cx="20" cy="48" r="2" />
				</>
			);
		case "emote":
			return (
				<>
					<path className="bp-art__fill" d="M8 12h48v30H28l-12 10v-10H8z" />
					<path d="M8 12h48v30H28l-12 10v-10H8z" />
					<path d="M32 19v12M32 35v2" />
				</>
			);
		case "stamp":
			return (
				<>
					<path className="bp-art__fill" d="M12 12h40v40H12z" />
					<path className="bp-art__perf" d="M12 12h40v40H12z" />
					<circle cx="32" cy="32" r="11" />
					<path d="M24 32h16" />
				</>
			);
		case "title":
			return (
				<>
					<path className="bp-art__fill" d="M6 22h40l12 10-12 10H6z" />
					<path d="M6 22h40l12 10-12 10H6z" />
					<path d="M14 30h22M14 35h14" />
				</>
			);
		case "contractReroll":
			return (
				<>
					<path d="M46 22a16 16 0 0 0-28 2M18 42a16 16 0 0 0 28-2" />
					<path d="M46 12v10H36M18 52V42h10" />
				</>
			);
		case "sheen":
			return (
				<>
					<path className="bp-art__fill" d="M12 50L46 12l6 6-38 34z" />
					<path d="M12 50L46 12l6 6-38 34zM10 46l8 8" />
					<path className="bp-art__band" d="M24 40l20-22" />
				</>
			);
		case "noisemaker":
			return (
				<>
					<path
						className="bp-art__fill"
						d="M18 42c0-14 4-26 14-26s14 12 14 26z"
					/>
					<path d="M18 42c0-14 4-26 14-26s14 12 14 26zM12 42h40M28 48a4 4 0 0 0 8 0M32 10v6" />
				</>
			);
		default:
			// pose
			return (
				<>
					<circle className="bp-art__fill" cx="32" cy="14" r="6" />
					<circle cx="32" cy="14" r="6" />
					<path d="M32 20v18M32 38l-10 16M32 38l10 16M32 26l-14-8M32 26l14 4" />
				</>
			);
	}
}

/** The art of one reward, drawn at `size` pixels. */
export function PassRewardArt({
	background,
	reward,
	size = 56,
}: {
	/** The theme picture, for banners. */
	background?: string;
	reward: BattlePassReward;
	size?: number;
}) {
	const frame = reward.kind === "frame" ? knownFrame(reward.look) : undefined;
	if (frame) {
		return (
			<span
				className="bp-art bp-art--live"
				style={{ height: size, width: size }}
			>
				<CosmeticAvatar
					look={{ displayName: reward.label, frame }}
					size={size}
				/>
			</span>
		);
	}
	if (!reward.image && reward.kind === "bars") {
		// Bars are the live 3D Australium bar, turning slowly.
		return (
			<span
				className="bp-art bp-art--live bp-art--bar"
				style={{ height: size, width: size }}
			>
				<Currency3D />
			</span>
		);
	}
	const { image } = reward;
	if (image) {
		return (
			<span
				className="bp-art"
				data-kind={reward.kind}
				style={{ height: size, width: size }}
			>
				<Image
					alt=""
					height={size}
					src={optimizedImage(image, 128)}
					unoptimized
					width={size}
				/>
			</span>
		);
	}
	const vars: Vars = {
		"--bp-art-accent": `var(--bp-q-${reward.quality}, ${QUALITY_COLORS[reward.quality]})`,
		height: `${size}px`,
		width: `${size}px`,
	};
	if (reward.colors?.[0]) {
		vars["--bp-art-fill"] = reward.colors[0];
		vars["--bp-art-band"] = reward.colors[1] ?? reward.colors[0];
	}
	const photo = reward.kind === "banner" && !!background;
	if (photo) {
		vars["--bp-art-photo"] = `url("${optimizedImage(background, 128)}")`;
	}
	return (
		<span
			className="bp-art"
			data-kind={reward.kind}
			data-photo={photo ? "" : undefined}
			style={vars}
		>
			<svg aria-hidden="true" viewBox="0 0 64 64">
				<Icon kind={reward.kind} />
			</svg>
		</span>
	);
}
