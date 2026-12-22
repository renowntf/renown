// The fight's rewards as pictures (goal-view.tsx): one track of what a merc
// earns by their own damage (the first hit, then the contributor tiers) and
// the prizes that hang on how the fight ends. Ticks mean "you qualify now",
// as XP is paid when the fight ends. No markup.

import type {
	CommunityGoalDefinition,
	CommunityMetal,
	CommunityReward,
} from "@renown/game-data";
import { communityRewards } from "@renown/game-data";

import { zoneWords } from "@/lib/time-zone/format";

import { fmt } from "./community-words";
import { medal } from "./fight-facts";
import type { CommunityGoalEntry } from "./use-community-goals";

export const XP_STAR = "/assets/tf2/contracker/star-on.webp";
const TITLE_ICON = "/assets/renown/items/title.webp";
const BANNER_ICON = "/assets/renown/items/banner.webp";

const METAL_ICON: Record<CommunityMetal, string> = {
	australium: "/assets/tf2/casual-tier8.png",
	bronze: "/assets/tf2/casual-tier4.png",
	gold: "/assets/tf2/casual-tier5.png",
	silver: "/assets/tf2/badges/level-25.webp",
};

const HOUR = 3_600_000;

export interface Stop {
	/** The damage that reaches it. */
	at: number;
	icon: string;
	lines: string[];
	/** Tints the picture (the bronze tier shares the gold one's art). */
	metal?: "cf-metal-bronze";
	title: string;
}

/** The reward every merc gets for a first hit, win or lose. */
function firstHit(definition: CommunityGoalDefinition) {
	return (
		definition.rewards.find(
			(reward) =>
				reward.kind === "xp" &&
				reward.when === "always" &&
				reward.who === "everyone" &&
				(reward.minDamage ?? 1) <= 1
		) ?? null
	);
}

/** The track: the first hit, then each contributor tier. */
export function fightStops(definition: CommunityGoalDefinition): Stop[] {
	const stops: Stop[] = [];
	const first = firstHit(definition);
	if (first?.xp) {
		stops.push({
			at: 1,
			icon: XP_STAR,
			lines: ["First hit"],
			title: `+${fmt(first.xp)} XP`,
		});
	}
	const tiers = (definition.contributorTiers ?? []).toSorted(
		(a, b) => a.minDamage - b.minDamage
	);
	for (const tier of tiers) {
		stops.push({
			at: tier.minDamage,
			icon: METAL_ICON[tier.metal],
			lines: [`${fmt(tier.minDamage)} damage`, `+${fmt(tier.xp)} XP`],
			...(tier.metal === "bronze" ? { metal: "cf-metal-bronze" as const } : {}),
			title: tier.name,
		});
	}
	return stops;
}

export type StopMark = "earned" | "locked" | "next";

/** Where each stop stands for `damage`, and how full its line is (0 to
 * 100): a stop's line runs from its left half (filling toward it) to its
 * right half (filling toward the next). */
export function stopMarks(
	stops: readonly Stop[],
	damage: number,
	over: boolean
): { fill: number; mark: StopMark }[] {
	const next = stops.findIndex((stop) => damage < stop.at);
	return stops.map((stop, index) => {
		const prev = stops[index - 1];
		const after = stops[index + 1];
		const got = damage >= stop.at;
		let fill = 0;
		if (got) {
			fill = after
				? 50 +
					50 *
						Math.min(
							1,
							(2 * Math.max(0, damage - stop.at)) / (after.at - stop.at)
						)
				: 100;
		} else if (prev && damage >= prev.at) {
			fill =
				50 * Math.max(0, (2 * (damage - prev.at)) / (stop.at - prev.at) - 1);
		}
		let mark: StopMark = "locked";
		if (got) {
			mark = "earned";
		} else if (index === next && !over) {
			mark = "next";
		}
		return { fill, mark };
	});
}

export interface NextStop {
	icon: string;
	/** What is left to do, or what the stop paid. */
	line: string;
	metal?: "cf-metal-bronze";
	/** How far from the last stop to this one (0 to 1); null when there is no
	 * next stop, only the one reached. */
	share: number | null;
	title: string;
}

/** The stop a merc works toward; the last one reached once there is no next
 * one or the fight is over. Null when there is none to show. */
export function nextStop(
	stops: readonly Stop[],
	damage: number,
	over: boolean
): NextStop | null {
	const index = over ? -1 : stops.findIndex((stop) => damage < stop.at);
	const next = stops[index];
	if (next) {
		const from = stops[index - 1]?.at ?? 0;
		return {
			icon: next.icon,
			line:
				next.at <= 1 ? "Land a hit" : `${fmt(next.at - damage)} damage to go`,
			...(next.metal ? { metal: next.metal } : {}),
			share: Math.max(0, (damage - from) / (next.at - from)),
			title: `Next: ${next.title}`,
		};
	}
	const last = stops.findLast((stop) => damage >= stop.at);
	return last
		? {
				icon: last.icon,
				line: last.lines.at(-1) ?? "",
				...(last.metal ? { metal: last.metal } : {}),
				share: null,
				title: last.title,
			}
		: null;
}

export interface Prize {
	/** The boss's head stands for its trophy. */
	head?: boolean;
	icon: string;
	id: string;
	lines: string[];
	/** The merc qualifies now. */
	met: boolean;
	/** The first line holds a day, right only once the reader's zone is
	 * known. */
	timed?: true;
	title: string;
}

/** "Beat it by 29 Dec" in the merc's own time. */
function localDay(at: number, zone: string): string {
	return zoneWords(at, { day: "numeric", month: "short" }, zone, "en-GB");
}

/** A prize's name without the words its picture says already. */
function prizeTitle(
	definition: CommunityGoalDefinition,
	reward: CommunityReward
) {
	if (reward.kind === "trophy") {
		const name = reward.name.replace(/ trophy$/i, "");
		return name === definition.boss.name ? "Trophy page" : name;
	}
	if (reward.kind === "xp") {
		const head = reward.name.split(": ")[0] ?? reward.name;
		const plain =
			reward.when === "defeat" &&
			reward.who === "everyone" &&
			(reward.minDamage ?? 1) <= 1;
		return plain || head === reward.name ? `+${fmt(reward.xp ?? 0)} XP` : head;
	}
	return reward.name.replace(/ (banner|nameplate)$/i, "");
}

/** What a merc must do for a prize, in a line. */
function prizeNeed(
	definition: CommunityGoalDefinition,
	reward: CommunityReward,
	zone: string
) {
	if (reward.who === "top") {
		return `Top ${reward.top ?? 0}${reward.when === "always" ? ", win or lose" : ""}`;
	}
	switch (reward.when) {
		case "early":
			return `Beat it by ${localDay(
				Date.parse(definition.endsAt) - (reward.earlyHours ?? 0) * HOUR,
				zone
			)}`;
		case "overkill":
			return `${fmt(reward.overkill ?? 0)} past zero`;
		case "close":
			return `Under ${Math.round((reward.closeShare ?? 0) * 100)}% health left`;
		default:
			return (reward.minDamage ?? 1) > 1
				? `${fmt(reward.minDamage ?? 0)} damage`
				: "Land a hit";
	}
}

const PRIZE_ICON: Record<CommunityReward["kind"], string> = {
	banner: BANNER_ICON,
	nameplate: medal("rough-day"),
	title: TITLE_ICON,
	trophy: XP_STAR,
	xp: XP_STAR,
};

/** Can the prize still pay, by how the fight went (or goes) so far. */
function stillPays(
	entry: CommunityGoalEntry,
	reward: CommunityReward,
	now: number
) {
	const { definition, state } = entry;
	const end = Date.parse(definition.endsAt);
	if (state.status === "escaped") {
		return (
			reward.when === "always" ||
			(reward.when === "close" &&
				state.hp <= (reward.closeShare ?? 0) * state.maxHp)
		);
	}
	if (state.status === "defeated") {
		const downAt = state.defeatedAt ? Date.parse(state.defeatedAt) : end;
		switch (reward.when) {
			case "close":
				return false;
			case "early":
				return end - downAt >= (reward.earlyHours ?? 0) * HOUR;
			case "overkill":
				return state.overkill >= (reward.overkill ?? 0);
			default:
				return true;
		}
	}
	if (reward.when === "close") {
		return false;
	}
	if (reward.when === "early") {
		return end - now >= (reward.earlyHours ?? 0) * HOUR;
	}
	return true;
}

/** The prizes that hang on the fight's end: what it pays when the boss
 * falls, and once it is over, only what still pays. */
export function fightPrizes(
	entry: CommunityGoalEntry,
	now: number,
	zone: string
): Prize[] {
	const { definition, me, state } = entry;
	const first = firstHit(definition);
	const standing = communityRewards(
		definition,
		state,
		me ? { damage: me.damage, rank: me.rank } : null
	);
	const prizes: Prize[] = [];
	for (const { reward, status } of standing) {
		if (reward === first || !stillPays(entry, reward, now)) {
			continue;
		}
		const title = prizeTitle(definition, reward);
		const lines = [prizeNeed(definition, reward, zone)];
		if (reward.xp && !title.endsWith(" XP")) {
			lines.push(`+${fmt(reward.xp)} XP`);
		}
		const sure = reward.when === "always" || reward.when === "defeat";
		prizes.push({
			...(reward.kind === "trophy" ? { head: true } : {}),
			icon: PRIZE_ICON[reward.kind],
			id: reward.id,
			lines,
			met: status === "earned" || (status === "pending" && sure),
			...(reward.when === "early" ? { timed: true as const } : {}),
			title,
		});
	}
	return prizes;
}

/** The heading over the prizes. */
export function prizesHeading(entry: CommunityGoalEntry) {
	if (entry.state.status === "defeated") {
		return "It fell";
	}
	if (entry.state.status === "escaped") {
		return "It got away";
	}
	return "When it falls";
}
