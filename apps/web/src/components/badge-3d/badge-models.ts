// Where each showcase item's 3D model (#263) and its still picture are: one
// GLB per item, all from one kit (the titan.tf coin body, struck metal and
// spell crystals for tiers), and a still of each drawn from the same
// file with the same light (tools/badge-models), for lists and small spots.
// The live model leads where an item is shown large (badge-model-3d.tsx).
// Both are kept out of git with the other TF2 art (tools/tf-assets).

import type { ShowcaseItem } from "@renown/game-data";

/** The folder of the models and their stills, on the site. */
export const BADGE_MODEL_ROOT = "/assets/renown/models/badges";

/** A coin's metal by its tier, as in the file names. */
const METALS = ["gravel", "bronze", "silver", "australium"] as const;
/** The four season grades, by their first level. */
const GRADES = [1, 26, 51, 76];
const HALLOWEEN = "halloween-";

/** A name in lower case with dashes, as the files are named. */
function slug(text: string): string {
	return text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}

function two(value: number): string {
	return String(value).padStart(2, "0");
}

/** The item's model under BADGE_MODEL_ROOT, without the extension; null when
 * it has none. */
export function badgeModelName(item: ShowcaseItem): string | null {
	switch (item.kind) {
		case "boss":
			return item.bossId.startsWith(HALLOWEEN)
				? `book/boss-${item.bossId.slice(HALLOWEEN.length)}`
				: null;
		case "coin": {
			const metal = METALS[item.tier];
			return metal ? `coins/coin-${item.achievementId}-${metal}` : null;
		}
		case "collector":
			return `collector/collector-${two(item.level)}`;
		case "grade":
			return GRADES.includes(item.level) ? `grades/grade-${item.level}` : null;
		case "mastery":
			return `mastery/mastery-${item.classId}-${item.rank}`;
		case "medal":
			return `medals/medal-${slug(item.badge)}`;
		case "robot":
			return `book/robot-${slug(item.robotId)}`;
		case "service":
			return `medals/service-${two(item.years)}`;
		case "spell":
			return `book/spell-${slug(item.spellId)}`;
		case "stamp":
			return `book/stamp-${slug(item.mapId)}`;
		default:
			return null;
	}
}

/** The model file of a name from badgeModelName. */
export function badgeModelFile(name: string): string {
	return `${BADGE_MODEL_ROOT}/${name}.glb`;
}

/** Its still picture: the model's first frame, square. */
export function badgeStillFile(name: string): string {
	return `${BADGE_MODEL_ROOT}/${name}.webp`;
}
