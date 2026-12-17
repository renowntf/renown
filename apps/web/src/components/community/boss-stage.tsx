// The boss inside the fight's stage (fight-stage.tsx): its TF2 model, which
// turns under a finger or the mouse, with its painted head until the model
// is in (or for good, with "Load 3D", when it did not download), and the
// latest hits and repairs rising off it.

import type { CommunityGoalEvent } from "@renown/game-data";

import { MercStage } from "../portal/merc-stage";
import { bossArt, bossPreview } from "./boss-art";
import { goalBossHat } from "./boss-hat";
import { fmt, isHeal } from "./community-words";
import type { CommunityGoalEntry } from "./use-community-goals";

const HIT_KINDS = new Set([
	"damage",
	"objective-done",
	"objective-missed",
	"repair",
]);

/** The last three hits and repairs, one after another. */
export function BossHits({
	events,
}: {
	events: readonly CommunityGoalEvent[];
}) {
	const hits = events
		.filter((event) => HIT_KINDS.has(event.kind) && event.amount > 0)
		.slice(0, 3);
	return (
		<div aria-hidden="true" className="cf-hits">
			{hits.map((event) => {
				const heal = isHeal(event);
				return (
					<b
						className={heal ? "is-heal" : undefined}
						key={`${event.at}-${event.kind}`}
					>
						{heal ? "+" : "-"}
						{fmt(event.amount)}
					</b>
				);
			})}
		</div>
	);
}

export function BossStage({
	entry,
	festive,
}: {
	entry: CommunityGoalEntry;
	festive: boolean;
}) {
	const { definition } = entry;
	const art = bossArt(definition, festive);
	return (
		<div className="cf-stage__boss">
			{art.stage ? (
				<MercStage
					classId={definition.boss.robotId}
					className="cg-model"
					fallbackSrc={art.portrait}
					label={definition.boss.name}
					modelUrl={art.stage.modelUrl}
					robot={bossPreview(art, goalBossHat(definition, festive))}
				/>
			) : (
				<span className="cg-model is-failed">
					{/* biome-ignore lint/performance/noImgElement: local picture */}
					<img
						alt=""
						className="cg-model__fallback"
						height={320}
						src={art.portrait}
						width={320}
					/>
				</span>
			)}
		</div>
	);
}
