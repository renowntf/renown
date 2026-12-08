// The stage of the community goal: one giant robot that the whole community
// fights from the website.

import type {
	CommunityGoalDefinition,
	CommunityGoalEvent,
} from "@renown/game-data";
import { robotById } from "@renown/game-data";
import { sentenceCase } from "@/lib/sentence-case";
import { MercStage } from "../portal/merc-stage";
import { robotIcon, robotModel } from "../portal/robot-dossier";

import { fmt, isHeal, times } from "./community-words";
import type { CommunityGoalEntry } from "./use-community-goals";

const FALLBACK_ICON = "/assets/renown/robots/heavy_giant.png";

/** The boss's icon and model; a robot that is not in the list shows a giant
 * Heavy's icon. */
export function bossArt(definition: CommunityGoalDefinition) {
	const robot = robotById(definition.boss.robotId);
	return robot
		? { icon: robotIcon(robot), model: robotModel(robot), robot }
		: { icon: FALLBACK_ICON, model: null, robot: null };
}

/** The B.M.O.C., TF2's Santa hat, in the cut made for the robot's class: in
 * the festive season the boss wears it as TF2 would, bone-merged onto its
 * head. A class TF2 makes no cut for wears none. */
const SANTA_HAT_CLASSES = new Set([
	"demo",
	"engineer",
	"heavy",
	"medic",
	"pyro",
	"scout",
	"sniper",
	"soldier",
	"spy",
]);

function santaHat(robot: ReturnType<typeof robotById>): string[] | undefined {
	if (!robot || robot.kind === "tank" || robot.id === "sentry-buster") {
		return;
	}
	const cls = (robot.className ?? "").toLowerCase().replace("demoman", "demo");
	return SANTA_HAT_CLASSES.has(cls)
		? [`player/items/all_class/xms_santa_hat_${cls}`]
		: undefined;
}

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

/** The boss on its stage: its TF2 model, the weak-point reticle, damage
 * numbers coming off it, and the stamp once the fight is over. */
export function Stage({
	entry,
	festive,
}: {
	entry: CommunityGoalEntry;
	festive: boolean;
}) {
	const { definition, state } = entry;
	const art = bossArt(definition);
	const weak = definition.classWeakPoint;
	return (
		<div className={`cg-stage is-${state.status}`}>
			{festive ? (
				<span aria-hidden="true" className="cg-stage__garland" />
			) : null}
			<span aria-hidden="true" className="cg-stage__spot" />
			{art.model ? (
				<MercStage
					classId={definition.boss.robotId}
					className="cg-model"
					fallbackSrc={art.icon}
					label={definition.boss.name}
					modelUrl={art.model}
					wear={festive ? santaHat(art.robot) : undefined}
				/>
			) : (
				<span className="cg-model is-failed">
					{/* biome-ignore lint/performance/noImgElement: local icon */}
					<img
						alt=""
						className="cg-model__fallback"
						height={220}
						src={art.icon}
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
					<span>
						Weak to {sentenceCase(state.weakClass)} today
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
