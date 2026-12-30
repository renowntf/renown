// The faces of the showcase's items (showcase.tsx): each key's art, name and
// kind, drawn from the key alone so any page can show any merc's showcase.
// An item with a 3D model (#263) shows the model's still, and its painted
// art where the still is missing.

import type { ShowcaseItem } from "@renown/game-data";
import {
	ACHIEVEMENT_TIERS,
	ACHIEVEMENTS,
	CLASS_MASTERY,
	findMapById,
	getSeasonLevelBadge,
	halloweenBoss,
	MASTERY_RANKS,
	MVM_ROBOTS,
	parseShowcaseKey,
	robotHeadBadge,
	robotHeadStill,
	SPELLS,
	serviceBadge,
} from "@renown/game-data";
import type { ReactNode } from "react";

import { badgeModelName } from "./badge-3d/badge-models";
import { gradeBadge } from "./badge-3d/badge-picture";
import { BadgeStill } from "./badge-3d/badge-still";
import { mapThumbnail } from "./playlist-data";
import { AchievementCoin } from "./portal/achievements-view";
import { MasteryEmblem } from "./portal/class-mastery";
import { CollectorLevelSeal } from "./portal/collector-book";
import { PaintedMedal, ServiceMedal } from "./portal/painted-medals";
import { spellArt } from "./portal/shared";
import { RobotHead } from "./robot-head";

/** What a showcase item looks like: its art, its name, what kind it is. */
export interface ShowcaseFace {
	art: ReactNode;
	group: string;
	label: string;
	/** Its 3D model (badge-3d/badge-models.ts), when it has one. */
	model?: string;
	sub: string;
}

/** The item's painted art, name and kind. */
function paintedFace(item: ShowcaseItem): ShowcaseFace | null {
	switch (item.kind) {
		case "coin": {
			const definition = ACHIEVEMENTS.find((a) => a.id === item.achievementId);
			const tier = ACHIEVEMENT_TIERS[item.tier];
			return definition && tier
				? {
						art: (
							<AchievementCoin
								definition={definition}
								size={84}
								tier={item.tier}
							/>
						),
						group: "Achievement coins",
						label: definition.name,
						sub: `${tier.label} coin`,
					}
				: null;
		}
		case "medal":
			return {
				art: <PaintedMedal badge={item.badge} />,
				group: "Medals and badges",
				label: item.badge,
				sub: "Medal",
			};
		case "grade": {
			const badge = getSeasonLevelBadge(item.level);
			return {
				art: (
					// biome-ignore lint/performance/noImgElement: small local badge
					<img alt="" height={84} src={gradeBadge(item.level)} width={84} />
				),
				group: "Medals and badges",
				label: badge.grade,
				sub: "Season grade",
			};
		}
		case "robot": {
			const robot = MVM_ROBOTS.find((r) => r.id === item.robotId);
			return robot
				? {
						art: (
							<span className="sc-robot" data-kind={robot.kind}>
								<RobotHead
									badge={robotHeadBadge(robot)}
									kind={robot.kind}
									name={robot.name}
									size={64}
									src={robotHeadStill(robot)}
								/>
							</span>
						),
						group: "Robots",
						label: robot.name,
						sub: robot.kind === "boss" ? "Boss logged" : "Robot logged",
					}
				: null;
		}
		case "stamp": {
			const map = findMapById(item.mapId);
			return {
				art: (
					<span className="sc-stamp">
						{/* biome-ignore lint/performance/noImgElement: small local picture */}
						<img alt="" height={60} src={mapThumbnail(item.mapId)} width={80} />
					</span>
				),
				group: "Map stamps",
				label: map?.label ?? item.mapId,
				sub: "Map stamp",
			};
		}
		case "mastery": {
			const definition = CLASS_MASTERY.find((c) => c.id === item.classId);
			const rank = MASTERY_RANKS[item.rank - 1];
			return definition && rank
				? {
						art: (
							<MasteryEmblem
								classId={definition.id}
								rank={item.rank}
								size={66}
							/>
						),
						group: "Class mastery",
						label: `${definition.label} ${rank.title}`,
						sub: `Mastery rank ${rank.numeral}`,
					}
				: null;
		}
		case "collector":
			return {
				art: <CollectorLevelSeal level={item.level} size={76} />,
				group: "Collector",
				label: `Collector level ${item.level}`,
				sub: "Collector seal",
			};
		case "spell": {
			const spell = SPELLS.find((s) => s.id === item.spellId);
			return spell
				? {
						art: (
							// biome-ignore lint/performance/noImgElement: small local painting
							<img alt="" height={76} src={spellArt(spell.id)} width={76} />
						),
						group: "Spells",
						label: spell.label,
						sub: "Spell token",
					}
				: null;
		}
		case "boss": {
			const boss = halloweenBoss(item.bossId);
			return boss
				? {
						art: (
							<span className="sc-robot" data-kind="boss">
								{/* biome-ignore lint/performance/noImgElement: small local picture */}
								<img
									alt=""
									height={64}
									src={`/assets/renown/bosses/${boss.gameId}.png`}
									width={64}
								/>
							</span>
						),
						group: "Halloween bosses",
						label: boss.name,
						sub: "Boss defeated",
					}
				: null;
		}
		case "service": {
			const badge = serviceBadge(item.years);
			return {
				art: <ServiceMedal badge={badge} />,
				group: "Medals and badges",
				label: badge.name,
				sub: "Years of Service",
			};
		}
		default:
			return null;
	}
}

/** Draws any key, for any merc: everything comes from the key itself. Items
 * with a 3D model show its still. */
export function showcaseFace(item: ShowcaseItem): ShowcaseFace | null {
	const face = paintedFace(item);
	const model = badgeModelName(item);
	return face && model
		? {
				...face,
				art: <BadgeStill fallback={face.art} name={model} size={84} />,
				model,
			}
		: face;
}

export function faceOf(key: string): ShowcaseFace | null {
	const item = parseShowcaseKey(key);
	return item ? showcaseFace(item) : null;
}
