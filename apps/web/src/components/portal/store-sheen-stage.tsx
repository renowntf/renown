"use client";

// The Store's picture of a killstreak sheen: its TF2 weapon in 3D with the
// sheen running over it (sheen-art.tsx), or a merc holding that weapon as a
// Professional Killstreak one, where TF2 also lights his eyes in the sheen's
// colour (sheen-eyes.ts). The Store sells the sheen alone, so the words
// under the merc say what the eyes come from. Low performance mode draws no
// 3D merc, so there the weapon's own drawing is the only picture.

import { useState } from "react";

import { useLowPerf } from "@/lib/low-perf/store";

import type { CosmeticItem } from "../cosmetics/types";
import { MercStage } from "./merc-stage";
import { SheenArt } from "./sheen-art";
import { professionalLoadout, sheenWeapon } from "./sheen-weapons";

type Look = "professional" | "weapon";

const LOOKS: readonly { id: Look; label: string }[] = [
	{ id: "weapon", label: "The weapon" },
	{ id: "professional", label: "Professional Killstreak" },
];

export function StoreSheenStage({ item }: { item: CosmeticItem }) {
	const [picked, setPicked] = useState<Look>("weapon");
	const lowPerf = useLowPerf().on;
	const look = lowPerf ? "weapon" : picked;
	const weapon = sheenWeapon(item.sheen);
	return (
		<div className="mc-stage-art mc-stage-weapon" data-look={look}>
			{lowPerf ? null : (
				<div
					aria-label="How to see the sheen"
					className="mc-looks"
					role="group"
				>
					{LOOKS.map((entry) => (
						<button
							aria-pressed={entry.id === look}
							className="mc-looks__pick"
							key={entry.id}
							onClick={() => setPicked(entry.id)}
							type="button"
						>
							{entry.label}
						</button>
					))}
				</div>
			)}
			{look === "weapon" ? (
				<>
					<SheenArt color={item.color} sheen={item.sheen} />
					<p>On your {weapon.name}</p>
				</>
			) : (
				<>
					<div className="mc-stage-merc" data-testid="professional-sheen">
						<MercStage
							classId={weapon.classId}
							label={`Professional Killstreak ${weapon.name}`}
							loadout={professionalLoadout(item.sheen)}
							zoomable
						/>
					</div>
					<p className="mc-stage-note">
						The burning eyes come with a Professional Killstreak kit from TF2.
						This sheen is the glint on the weapon.
					</p>
				</>
			)}
		</div>
	);
}
