// The Smissmas 2026 community bosses: Saint Nickel for the whole season
// (1 December to 5 January, community-goals-smissmas-season.ts) and one
// weekly boss for every week, Tuesday to Tuesday
// (community-goals-smissmas-weeks.ts).
//
// These are defaults: Admin replaces the whole list (see community-goals.ts
// for the rules and docs/community-goals for the API). Any season or week
// with no boss here gets one from community-goals-rotation.ts, with no
// holiday dress at all.
//
// Every reward is earned by playing, none is sold, none is a Valve item, and
// none changes how a merc fights: XP, titles, a banner, a nameplate and
// trophy pages in the Collector's Book.

import type { CommunityGoalDefinition } from "./community-goals-definition";
import { SMISSMAS_SEASON_GOAL } from "./community-goals-smissmas-season";
import { SMISSMAS_WEEKLY_GOALS } from "./community-goals-smissmas-weeks";

/** Every community goal Renown ships with. Admin replaces this list. */
export const DEFAULT_COMMUNITY_GOALS: readonly CommunityGoalDefinition[] = [
	SMISSMAS_SEASON_GOAL,
	...SMISSMAS_WEEKLY_GOALS,
];
