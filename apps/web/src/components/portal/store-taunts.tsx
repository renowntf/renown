// TF2's own backpack icon for a taunt (public/assets/renown/taunt-icons, from
// tools/taunt-icons.json and tools/weapon-icons.py), for the Mann Co. Store's
// tiles and the Loadout's Taunts shelf.
//
// Money rule: taunts are TF2's own animations, so they cost Australium bars (or are
// earned outright), never money.

import Image from "next/image";

import { ClassMark } from "../class-mark";
import type { LobbyTaunt } from "../lobby/taunts";

/** Taunts with no backpack icon in TF2's files: they show their class, or
 * the Renown rosette for every class. */
const NO_ICON = new Set(["directors-vision", "weapon"]);

export function TauntArt({ taunt }: { taunt: LobbyTaunt }) {
	if (!NO_ICON.has(taunt.id)) {
		return (
			<Image
				alt=""
				height={134}
				src={`/assets/renown/taunt-icons/${taunt.id}.webp`}
				unoptimized
				width={192}
			/>
		);
	}
	const classId = taunt.classes?.[0];
	if (classId) {
		return (
			<ClassMark
				className="st-taunt__class"
				classId={classId}
				named
				size={72}
			/>
		);
	}
	return (
		<Image
			alt=""
			className="st-taunt__class"
			height={72}
			src="/assets/renown/logo/rosette.svg"
			unoptimized
			width={72}
		/>
	);
}
