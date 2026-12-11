// A community boss as a still picture, for the lobby's goal card
// (goal-poster.tsx): the robot as the fight's own stage draws it
// (boss-stage.tsx), in its boss loadout, cut out on a clear ground. One
// picture as the robot is and one with the season's hat on, for every robot
// the rotation and the Smissmas goals can name. The card asks here, so it
// shows the hat only where the fight's stage would (boss-hat.ts).
// No markup, no requests.

import type { CommunityGoalDefinition } from "@renown/game-data";

import { goalBossHat } from "./boss-hat";

/** Where the pictures are: `<robot id>.webp`, and `<robot id>-hat.webp` for
 * a robot that can wear the hat. */
export const BOSS_PORTRAIT_ART = "/assets/renown/bosses/goal";

/** The robots with a picture. */
export const BOSS_PORTRAIT_ROBOT_IDS: ReadonlySet<string> = new Set([
	"captain-punch",
	"chief-blast-soldier",
	"colonel-barrage",
	"giant-charged-soldier",
	"giant-deflector-heavy",
	"giant-demoknight",
	"giant-heal-on-kill-heavy",
	"giant-heavy",
	"giant-medic",
	"giant-pyro",
	"giant-rapid-fire-demoman",
	"giant-rapid-fire-soldier",
	"giant-soldier",
	"major-bomber",
	"major-crits",
	"major-league-scout",
	"sentry-buster",
	"sergeant-crits",
	"sir-nukesalot",
	"steel-gauntlet",
	"super-scout",
	"tank",
]);

/** The boss's picture, with the season's hat on while it wears one; null for
 * a robot with no picture (the card then shows its wave icon). */
export function bossPortrait(
	definition: CommunityGoalDefinition,
	festive: boolean
): string | null {
	const { robotId } = definition.boss;
	if (!BOSS_PORTRAIT_ROBOT_IDS.has(robotId)) {
		return null;
	}
	const hat = goalBossHat(definition, festive) ? "-hat" : "";
	return `${BOSS_PORTRAIT_ART}/${robotId}${hat}.webp`;
}
