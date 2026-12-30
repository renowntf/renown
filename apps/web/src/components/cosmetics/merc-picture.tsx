"use client";

// A merc as their own profile picture: the class's real TF2 model in 3D,
// head and shoulders, in the player's TF2 loadout, Catalog hat, paint and
// pose (portal/merc-stage.tsx with `bust`). He moves only in an animated
// pose. The Steam picture is under him and shows until he stands, and stays
// in low performance mode, without WebGL and when his model does not come.

import type { TfClassId, TfClassLoadout } from "@renown/game-data";
import { useEffect, useRef, useState } from "react";

import { useLowPerf } from "@/lib/low-perf/store";
import { sentenceCase } from "@/lib/sentence-case";
import { tfCatalog } from "@/lib/tf-stage-renown/catalog";

import { MercStage } from "../portal/merc-stage";
import { tfLoadoutOf } from "../portal/use-tf-loadouts";
import { mercLoadout } from "./merc-hat";
import type { MercLook } from "./types";

/** How long the look rests before he is dressed, so a sweep over the Hats
 * shelf does not stand up one merc after another. */
const SETTLE_MS = 160;

interface Dressed {
	classId: TfClassId;
	loadout: TfClassLoadout;
	pose?: string;
}

interface MercPictureProps {
	/** The card draws the look's Unusual effect itself. */
	drawnEffect: boolean;
	look: MercLook;
	/** Whose picture it is. */
	name: string;
	/** Told when he stands on the card, and when he is gone. */
	onStands: (stands: boolean) => void;
	/** Whose TF2 loadout he wears; stock without one. */
	steamId?: string;
}

function StandingMerc({
	drawnEffect,
	look,
	name,
	onStands,
	steamId,
}: MercPictureProps) {
	const { classId, hat, paint, pose } = look;
	const [dressed, setDressed] = useState<Dressed | null>(null);

	useEffect(() => {
		let live = true;
		const timer = setTimeout(async () => {
			// Both are fetched once a page, and the stage asks for them too.
			const [own, catalog] = await Promise.all([
				steamId ? tfLoadoutOf(steamId) : null,
				tfCatalog(classId).catch(() => null),
			]);
			if (live) {
				const loadout = mercLoadout(
					own?.classes[classId] ?? [],
					{ classId, hat, paint },
					catalog,
					drawnEffect
				);
				setDressed({ classId, loadout, pose });
			}
		}, SETTLE_MS);
		return () => {
			live = false;
			clearTimeout(timer);
		};
	}, [classId, drawnEffect, hat, paint, pose, steamId]);

	// Gone from the card: the Steam picture shows again.
	const stands = useRef(onStands);
	useEffect(() => {
		stands.current = onStands;
	}, [onStands]);
	useEffect(() => () => stands.current(false), []);

	return dressed ? (
		<MercStage
			bust
			className="cos-merc"
			classId={dressed.classId}
			label={`${name}'s ${sentenceCase(dressed.classId)}`}
			loadout={dressed.loadout}
			onState={(state) => onStands(state === "ready")}
			poseId={dressed.pose}
		/>
	) : null;
}

export function MercPicture(props: MercPictureProps) {
	const lowPerf = useLowPerf().on;
	return lowPerf ? null : <StandingMerc {...props} />;
}
