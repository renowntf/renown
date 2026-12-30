// Every admin tunable section, in the order the admin form, the history and
// tunableKeysSet list them, and the built-in values they hold. The sections
// themselves are declared in tunables-sections-*.ts by group.

import { BOT_MULTIPLIER_ON_SERVER } from "./bot-multiplier";
import type { TunableSection, TunableValues } from "./tunables-fields";
import {
	DAILY_DUTY_SECTION,
	HONORS_SECTION,
	RECRUITMENT_SECTION,
	SERVICE_BADGES_SECTION,
	STREAK_REWARDS_SECTION,
} from "./tunables-sections-duty";
import { PLAY_XP_SECTION } from "./tunables-sections-play";
import {
	BOT_MULTIPLIER_SECTION,
	PLUGIN_SECTION,
	ROBOT_TIERS_SECTION,
} from "./tunables-sections-plugin";
import {
	ACHIEVEMENTS_SECTION,
	CLASS_MASTERY_SECTION,
	COLLECTOR_LEVEL_SECTION,
	LEVELS_SECTION,
	ROBOT_BOUNTIES_SECTION,
	WEAPON_MASTERY_SECTION,
} from "./tunables-sections-progression";
import {
	COMMUNITY_GOALS_SECTION,
	COSMETICS_SECTION,
	PARTY_SECTION,
	PRIVATE_SERVERS_SECTION,
	SEASONS_SECTION,
	SMISSMAS_SECTION,
} from "./tunables-sections-seasons";

export const TUNABLE_SECTIONS: readonly TunableSection[] = [
	CLASS_MASTERY_SECTION,
	WEAPON_MASTERY_SECTION,
	LEVELS_SECTION,
	PLAY_XP_SECTION,
	ACHIEVEMENTS_SECTION,
	COLLECTOR_LEVEL_SECTION,
	DAILY_DUTY_SECTION,
	STREAK_REWARDS_SECTION,
	RECRUITMENT_SECTION,
	SERVICE_BADGES_SECTION,
	HONORS_SECTION,
	ROBOT_BOUNTIES_SECTION,
	SMISSMAS_SECTION,
	COSMETICS_SECTION,
	PARTY_SECTION,
	PRIVATE_SERVERS_SECTION,
	BOT_MULTIPLIER_SECTION,
	SEASONS_SECTION,
	COMMUNITY_GOALS_SECTION,
	ROBOT_TIERS_SECTION,
	PLUGIN_SECTION,
];

/**
 * The sections the admin form and the site are offered: all of them but the
 * Bot Multiplier while the game server does not run it. TUNABLE_SECTIONS keeps
 * it, so a stored config that sets it still reads and checks.
 */
export const OFFERED_TUNABLE_SECTIONS: readonly TunableSection[] =
	TUNABLE_SECTIONS.filter(
		(section) =>
			BOT_MULTIPLIER_ON_SERVER || section.id !== BOT_MULTIPLIER_SECTION.id
	);

const SECTION_BY_ID = new Map<string, TunableSection>(
	TUNABLE_SECTIONS.map((section) => [section.id, section])
);

export function tunableSection(id: string): TunableSection | undefined {
	return SECTION_BY_ID.get(id);
}

/** Every tunable at its built-in value: what the game did before tunables. */
export const DEFAULT_TUNABLES: TunableValues = Object.fromEntries(
	TUNABLE_SECTIONS.map((section) => [
		section.id,
		Object.fromEntries(
			section.fields.map((field) => [field.key, field.default])
		),
	])
) as unknown as TunableValues;
