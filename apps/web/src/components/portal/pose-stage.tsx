"use client";

// A pose of the Catalog on the merc himself: the Locker's and the Store's
// preview of it. The merc stands in it in 3D, dressed in your own TF2
// loadout, as others see him on your profile and in the lobby. Pick another
// class, or see it move as the animated upgrade makes it (pose-upgrade.tsx).

import { animatedPoseId, TF_CLASS_IDS, type TfClassId } from "@renown/game-data";
import Image from "next/image";
import { useEffect, useState } from "react";

import { useLowPerf } from "@/lib/low-perf/store";
import { prefersReducedMotion } from "@/lib/reduced-motion";
import { sentenceCase } from "@/lib/sentence-case";

import { MercStage } from "./merc-stage";
import { CLASS_ICON_URLS } from "./shared";
import { useTfLoadouts } from "./use-tf-loadouts";

import "../../styles/locker/pose.css";

/** How long the pointer rests on a pose before the merc takes it, so a sweep
 * over the shelf does not stand up one merc after another. */
const SETTLE_MS = 160;

function useSettled(value: string): string {
	const [settled, setSettled] = useState(value);
	useEffect(() => {
		const timer = setTimeout(() => setSettled(value), SETTLE_MS);
		return () => clearTimeout(timer);
	}, [value]);
	return settled;
}

export function PoseStage({
	animated,
	name,
	poseId: wanted,
	steamId,
}: {
	/** You own its animated upgrade, so it starts moving. */
	animated: boolean;
	name: string;
	poseId: string;
	/** Whose TF2 loadout he wears; stock without one. */
	steamId?: string | null;
}) {
	const [classId, setClassId] = useState<TfClassId>("soldier");
	const poseId = useSettled(wanted);
	const [picked, setPicked] = useState<boolean | null>(null);
	const loadouts = useTfLoadouts([steamId]);
	const lowPerf = useLowPerf().on;
	const upgrade = animatedPoseId(poseId);
	const canMove = Boolean(upgrade) && !lowPerf && !prefersReducedMotion();
	const moving = canMove && (picked ?? animated);
	const loadout = steamId ? loadouts.get(steamId)?.classes[classId] : null;
	return (
		<div className="ps">
			<MercStage
				className="ps-merc"
				classId={classId}
				label={`${sentenceCase(classId)}, ${name}`}
				loadout={loadout ?? []}
				poseId={moving ? upgrade : poseId}
			/>
			<fieldset className="ps-classes">
				<legend className="sr-only">See it on a class</legend>
				{TF_CLASS_IDS.map((id) => (
					<button
						aria-label={sentenceCase(id)}
						aria-pressed={id === classId}
						data-sound="tab"
						key={id}
						onClick={() => setClassId(id)}
						title={sentenceCase(id)}
						type="button"
					>
						<Image
							alt=""
							height={32}
							src={CLASS_ICON_URLS[id] ?? ""}
							unoptimized
							width={32}
						/>
					</button>
				))}
			</fieldset>
			{canMove ? (
				<button
					className="rn-btn rn-btn--sm"
					onClick={() => setPicked(!moving)}
					type="button"
				>
					{moving ? "Show it still" : "Show it moving"}
				</button>
			) : null}
		</div>
	);
}
