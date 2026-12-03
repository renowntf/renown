"use client";

// A robot's Festive weapon, on its tile while the season wears Smissmas:
// TF2's string-light version of the class's stock weapon. Nothing shows
// outside Smissmas, for the Tank, or before the icon has been extracted.

import { festiveWeaponIcon, useFestiveArt } from "../festive-art";
import { useSeasonTheme } from "../season-theme";

export function FestiveWeapon({ robotClass }: { robotClass: string | null }) {
	const { theme } = useSeasonTheme();
	const winter = theme === "winter";
	const art = useFestiveArt(winter);
	const icon = winter ? festiveWeaponIcon(art, robotClass) : null;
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
