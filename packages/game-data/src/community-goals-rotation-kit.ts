// Community goals rotation: kits, a boss's wild mechanics sized from its
// health and the pace it is sized for, and the lines they bring to the feed.
// Not re-exported.

import {
	ADMIN,
	componentPool,
	counterattackOf,
	critHoursOf,
	GRAY,
	healerEscort,
	killstreakOf,
	stockVoice,
	uberOf,
	type VoiceLines,
} from "./community-goals-authoring";
import {
	COMMUNITY_DAY_MS,
	COMMUNITY_HOUR_MS,
	type CommunityStat,
} from "./community-goals-counters";
import type {
	CommunityEscort,
	CommunityGoalDefinition,
	CommunityPhase,
	CommunityVoiceCue,
} from "./community-goals-definition";
import {
	ROTATION_DAMAGE_PER_CLEAR,
	type RotationBoss,
	type RotationKit,
} from "./community-goals-rotation-config";

/** What every season boss carries on top of its own kit: a killstreak to
 * build, a part to break each day and Gray Mann's Medic Corps when it is
 * cornered (third phase). */
const SEASON_KIT: RotationKit = {
	components: [
		{ id: "power-core", name: "Power Core", stat: "tanksDestroyed" },
		{ id: "bomb-housing", name: "Bomb Housing", stat: "bombResets" },
		{ id: "servo-arm", name: "Servo Arm", stat: "giantsKilled" },
		{ id: "cooling-fins", name: "Cooling Fins", stat: "wavesCleared" },
		{ id: "voice-box", name: "Voice Box", stat: "sentryBustersDestroyed" },
	],
	escort: { name: "Medic Corps", phase: 2, sources: ["robots", "waves"] },
	killstreak: { name: "Killstreak", stat: "damage" },
};

/** About what one merc's mission clear brings of each stat, as the orders
 * count it (rotationOrders asks per 100 clears). */
const PER_CLEAR: Partial<Record<CommunityStat, number>> = {
	bombResets: 1.5,
	creditsCollected: 3000,
	giantsKilled: 4,
	missionsCompleted: 1,
	revives: 2,
	robotsKilled: 70,
	sentryBustersDestroyed: 0.8,
	tanksDestroyed: 0.6,
	wavesCleared: 6,
};

/** Share of the pace a killstreak hour, a component's day and a popped
 * ÜberCharge ask for: half of it, so a community at pace makes it. */
const KIT_PACE = 0.5;

/** The lines a boss's kit gets for a cue unless it brings its own. */
const KIT_VOICE: VoiceLines = {
	"component-broken": [
		{
			by: ADMIN,
			line: "A part came off. Mann Co. will be sending Gray Mann the bill.",
		},
	],
	counterattack: [
		{
			by: GRAY,
			line: "Asleep at your posts, Administrator? My robots never sleep.",
		},
	],
	"crit-hours": [
		{
			by: ADMIN,
			line: "Something in it has shorted out. Every hit lands double. Move.",
		},
	],
	escort: [{ by: GRAY, line: "Medics! Keep it standing, whatever it costs." }],
	"escort-down": [{ by: ADMIN, line: "The healers are scrap. Now it bleeds." }],
	killstreak: [
		{
			by: ADMIN,
			line: "Hour after hour. That is how Mann Co. does business. Again.",
		},
	],
	"killstreak-ended": [
		{ by: GRAY, line: "Tired already, gentlemen? Take a nap. I insist." },
	],
	"second-wind": [
		{ by: GRAY, line: "Did you think it would just lie down, Administrator?" },
	],
	"second-wind-stopped": [
		{
			by: ADMIN,
			line: "We pulled the plug before it could try. That is called planning.",
		},
	],
	uber: [
		{
			by: GRAY,
			line: "Invulnerable, Administrator. My Medics are very thorough.",
		},
	],
	"uber-faded": [{ by: ADMIN, line: "The charge has worn off. Hit it." }],
	"uber-popped": [
		{ by: ADMIN, line: "The charge is spent. Back to work, all of you." },
	],
};

/** The cues each part of a kit can raise. */
function kitCues(kit: RotationKit): CommunityVoiceCue[] {
	const cues: CommunityVoiceCue[] = [];
	if (kit.components) {
		cues.push("component-broken");
	}
	if (kit.counterattack) {
		cues.push("counterattack");
	}
	if (kit.critHours) {
		cues.push("crit-hours");
	}
	if (kit.escort) {
		cues.push("escort", "escort-down");
	}
	if (kit.killstreak) {
		cues.push("killstreak", "killstreak-ended");
	}
	if (kit.secondWind) {
		cues.push("second-wind", "second-wind-stopped");
	}
	if (kit.uber) {
		cues.push("uber", "uber-faded", "uber-popped");
	}
	return cues;
}

/** A rotation boss's lines: its kit's (its own or the stock kit lines), then
 * the stock cues. */
export function rotationVoice(boss: string, kit: RotationKit): VoiceLines {
	const wild: VoiceLines = {};
	for (const cue of kitCues(kit)) {
		const lines = kit.voice?.[cue] ?? KIT_VOICE[cue];
		if (lines) {
			wild[cue] = lines;
		}
	}
	return {
		...wild,
		...stockVoice(boss, {
			defeated: [
				{
					by: ADMIN,
					line: "It is down. Mann Co. thanks you. Payment is in the mail.",
				},
				{
					by: ADMIN,
					line: "Well done, mercenaries. Somebody sweep up the bolts.",
				},
			],
			escaped: "Better luck next time, gentlemen. There is always a next time.",
			missed:
				"Too slow, Administrator. My robots thank you for the spare time.",
			repair:
				"My engineers do not sleep, Administrator. They do not eat either.",
			sabotage: "Did you think I would fight fair? How quaint.",
			start: [
				{ by: ADMIN, line: `${boss} is loose. Do something about it.` },
				{
					by: GRAY,
					line: "Meet my latest model, gentlemen. Try not to break it. Or do.",
				},
			],
		}),
	};
}

/** What a kit is sized from: the boss's health, its repairs, the fight's
 * length and the mission clears it expects in that time. */
export interface KitSize {
	clears: number;
	/** In place of ROTATION_DAMAGE_PER_CLEAR. */
	damagePerClear?: number;
	hp: number;
	/** The pinned order that stops its Second Wind. */
	plugOrder?: string;
	regenPerHour: number;
	season: boolean;
	span: number;
}

/** A kit's escort and the phase that calls it in. */
export type KitEscort = { at: number; escort: CommunityEscort } | null;

/**
 * A kit's parts as a goal has them. Every number comes from the size:
 * - Killstreak: an hour at half the pace keeps it; +2% an hour, up to +20%
 *   (+30% for a season boss).
 * - Crit Hours: 2 hours at double damage, three times a week (twice for a
 *   season boss).
 * - ÜberCharge: 3 hours twice a week (4 for a season boss); popping it
 *   takes what the pace brings in that time, a quarter of it from one class.
 * - Escort: 3% of health (2% for a season boss) that heals half the base
 *   repair rate more, and falls for 125% of its health.
 * - Second Wind: at 5% back to 15% (12% for a season boss).
 * - Counterattack: a day under a quarter of the day's budget repairs 2%
 *   (1% for a season boss).
 * - Components: half a day's pace of their stat breaks one for 1.5% (0.6%
 *   for a season boss, which has a part every day for a month).
 * - Resistant class: three quarters damage.
 */
export function kitParts(
	kit: RotationKit,
	size: KitSize
): { escort: KitEscort; goal: Partial<CommunityGoalDefinition> } {
	const hours = Math.max(1, size.span / COMMUNITY_HOUR_MS);
	const days = Math.max(1 / 24, size.span / COMMUNITY_DAY_MS);
	const perHour = size.clears / hours;
	const perDay = size.clears / days;
	const pace = (stat: CommunityStat | "damage", clears: number) =>
		(stat === "damage"
			? (size.damagePerClear ?? ROTATION_DAMAGE_PER_CLEAR)
			: (PER_CLEAR[stat] ?? 1)) * clears;
	const goal: Partial<CommunityGoalDefinition> = {};
	if (kit.killstreak) {
		goal.killstreak = killstreakOf(
			kit.killstreak.name,
			kit.killstreak.stat,
			Math.max(1, Math.round(pace(kit.killstreak.stat, perHour) * KIT_PACE)),
			size.season ? 0.3 : 0.2
		);
	}
	if (kit.critHours) {
		goal.critHours = critHoursOf(
			kit.critHours.name,
			size.season ? 2 : 3,
			kit.critHours.announced
		);
	}
	if (kit.uber) {
		const windowHours = size.season ? 4 : 3;
		goal.uber = uberOf({
			...(kit.uber.class ? { class: kit.uber.class } : {}),
			// At least 2, so the label reads "Destroy 2 Tanks", never "1 Tanks".
			goal: Math.max(
				2,
				Math.round(
					pace(kit.uber.stat, perHour * windowHours) *
						KIT_PACE *
						(kit.uber.class ? 0.25 : 1)
				)
			),
			hours: windowHours,
			label: kit.uber.label,
			name: kit.uber.name,
			stat: kit.uber.stat,
		});
	}
	if (kit.secondWind) {
		goal.secondWind = {
			below: 0.05,
			healTo: size.season ? 0.12 : 0.15,
			name: kit.secondWind,
			...(size.plugOrder ? { orderId: size.plugOrder } : {}),
		};
	}
	if (kit.counterattack) {
		goal.counterattack = counterattackOf(
			kit.counterattack,
			size.hp,
			days,
			size.season ? 0.01 : 0.02
		);
	}
	if (kit.components) {
		goal.components = componentPool(
			size.hp,
			size.season ? 0.006 : 0.015,
			kit.components.map((part) => ({
				...part,
				goal: Math.max(1, Math.round(pace(part.stat, perDay) * KIT_PACE)),
			}))
		);
	}
	if (kit.resist) {
		goal.classResistance = { classes: kit.resist, multiplier: 0.75 };
	}
	const escort: KitEscort = kit.escort
		? {
				at: kit.escort.phase,
				escort: healerEscort(
					kit.escort.name,
					kit.escort.sources,
					size.hp,
					size.regenPerHour,
					size.season ? 0.02 : 0.03
				),
			}
		: null;
	return { escort, goal };
}

/** A phase list with the kit's escort put on its phase. */
export function withEscort(
	phases: CommunityPhase[],
	escort: KitEscort
): CommunityPhase[] {
	if (!escort) {
		return phases;
	}
	return phases.map((phase, index) =>
		index === Math.min(escort.at, phases.length - 1)
			? { ...phase, escort: escort.escort }
			: phase
	);
}

/** A season boss's kit: the shared parts and its own, its lines on top. */
export function seasonKit(boss: RotationBoss): RotationKit {
	return {
		...SEASON_KIT,
		...boss.kit,
		voice: { ...SEASON_KIT.voice, ...boss.kit.voice },
	};
}
