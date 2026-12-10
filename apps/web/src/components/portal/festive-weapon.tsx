"use client";

// A robot's Festive weapon, on its tile while the season wears Smissmas:
// TF2's string-light version of the weapon its popfile puts in its hands.
// Nothing shows outside Smissmas, for the Tank, for a weapon TF2 has no
// Festive version of, or before the icon has been extracted.

import type { MvmRobotLoadout } from "@renown/game-data";

import { festiveWeaponIcon, useFestiveArt } from "../festive-art";
import { useSeasonTheme } from "../season-theme";

export function FestiveWeapon({
	loadout,
}: {
	/** The robot's loadout where the tile shows it: on a mission, the one
	 * that mission gives it (robotLoadoutOn). */
	loadout: MvmRobotLoadout | null;
}) {
	const { theme } = useSeasonTheme();
	const winter = theme === "winter";
	const art = useFestiveArt(winter);
	const icon = winter ? festiveWeaponIcon(art, loadout) : null;
	if (!icon) {
		return null;
	}
	return (
		// biome-ignore lint/performance/noImgElement: small local icon
		<img
			alt=""
			className="xm-weapon"
			decoding="async"
			height={24}
			src={icon.src}
			title={icon.name}
			width={24}
		/>
	);
}
