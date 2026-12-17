// The stage of the community goal: one giant robot that the whole community
// fights from the website.

import type { CommunityGoalEvent } from "@renown/game-data";
import { useCallback } from "react";
import { sentenceCase } from "@/lib/sentence-case";
import { MercStage } from "../portal/merc-stage";
import { CLASS_ICON_URLS } from "../portal/shared";

import { bossArt, bossPreview } from "./boss-art";
import { type BossHat, hatWorn } from "./boss-hat";
import { fmt, isHeal, times } from "./community-words";
import type { CommunityGoalEntry } from "./use-community-goals";

const POP_KINDS = new Set([
	"damage",
	"objective-done",
	"objective-missed",
	"repair",
]);

function DamageNumbers({ events }: { events: readonly CommunityGoalEvent[] }) {
	const pops = events
		.filter((event) => POP_KINDS.has(event.kind) && event.amount > 0)
		.slice(0, 5);
	return (
		<ul aria-hidden="true" className="cg-pops">
			{pops.map((event, index) => {
				const heal = isHeal(event);
				return (
					<li
						className={`cg-pop ${heal ? "is-heal" : ""} ${event.kind === "objective-done" ? "is-crit" : ""}`}
						key={`${event.at}-${event.kind}`}
						style={{ animationDelay: `${index * 0.9}s` }}
					>
						{heal ? "+" : "-"}
						{fmt(event.amount)}
					</li>
				);
			})}
		</ul>
	);
}

/** The class the boss is weak to today, as TF2's scoreboard icon. The name
 * stays in the alt text and tooltip; a class with no icon shows its name. */
function WeakClass({ classId }: { classId: string }) {
	const name = sentenceCase(classId);
	const icon = CLASS_ICON_URLS[classId];
	if (!icon) {
		return <span>{name}</span>;
	}
	return (
		// biome-ignore lint/performance/noImgElement: local icon
		<img
			alt={name}
			className="cg-reticle__class"
			height={64}
			src={icon}
			title={name}
			width={64}
		/>
	);
}

/** The boss on its stage: its TF2 model, the weak-point reticle, damage
 * numbers coming off it, and the stamp once the fight is over. */
export function Stage({
	entry,
	festive,
	hat,
	onHat,
}: {
	entry: CommunityGoalEntry;
	festive: boolean;
	/** The season's hat for this boss, if it wears one (boss-hat.ts). */
	hat: BossHat | null;
	/** Told whether the hat went on the model, once it has loaded. */
	onHat: (worn: boolean) => void;
}) {
	const { definition, state } = entry;
	const art = bossArt(definition, hat !== null);
	const onWear = useCallback(
		(worn: ReadonlySet<string>) => onHat(hat ? hatWorn(hat, worn) : false),
		[hat, onHat]
	);
	const preview = bossPreview(art, hat);
	const weak = definition.classWeakPoint;
	return (
		<div className={`cg-stage is-${state.status}`}>
			{festive ? (
				<span aria-hidden="true" className="cg-stage__garland" />
			) : null}
			<span aria-hidden="true" className="cg-stage__spot" />
			{art.stage ? (
				<MercStage
					classId={definition.boss.robotId}
					className="cg-model"
					fallbackSrc={art.portrait}
					label={definition.boss.name}
					modelUrl={art.stage.modelUrl}
					onWear={onWear}
					robot={preview}
				/>
			) : (
				<span className="cg-model is-failed">
					{/* biome-ignore lint/performance/noImgElement: local icon */}
					<img
						alt=""
						className="cg-model__fallback"
						height={220}
						src={art.portrait}
						width={220}
					/>
				</span>
			)}
			<span aria-hidden="true" className="cg-stage__floor" />
			{state.weakClass && weak && state.status === "active" ? (
				<span className="cg-reticle">
					<svg aria-hidden="true" viewBox="0 0 40 40">
						<circle cx="20" cy="20" fill="none" r="13" strokeWidth="3" />
						<path d="M20 2v10M20 28v10M2 20h10M28 20h10" strokeWidth="3" />
					</svg>
					<span className="cg-reticle__words">
						Weak to <WeakClass classId={state.weakClass} /> today
						<b>{times(weak.multiplier)}</b>
					</span>
				</span>
			) : null}
			{state.status === "active" ? (
				<DamageNumbers events={state.events} />
			) : null}
			{state.status === "defeated" ? (
				<span className="cg-stamp">Defeated</span>
			) : null}
			{state.status === "escaped" ? (
				<span className="cg-stamp is-escaped">Got away</span>
			) : null}
		</div>
	);
}
