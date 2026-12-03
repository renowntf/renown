// The community goal page in words and numbers: counts, countdowns, how long
// ago, multipliers, what hit the boss, and the labels of tiers, rewards and
// feed entries. No markup, no requests.

import type {
	CommunityGoalDefinition,
	CommunityGoalEvent,
	CommunityMetal,
	CommunityRewardState,
} from "@renown/game-data";
import { communityHpAt } from "@renown/game-data";

import { sentenceCase } from "@/lib/sentence-case";

import type { CommunityGoalEntry } from "./use-community-goals";

/** A whole number with thousands commas: "12,400". */
export const fmt = (value: number) => Math.round(value).toLocaleString("en-US");

/** "2d 4h", "3h 12m", "4m 9s". */
export function formatCountdown(ms: number): string {
	const seconds = Math.max(0, Math.floor(ms / 1000));
	const days = Math.floor(seconds / 86_400);
	const hours = Math.floor((seconds % 86_400) / 3600);
	const minutes = Math.floor((seconds % 3600) / 60);
	if (days > 0) {
		return `${days}d ${hours}h`;
	}
	if (hours > 0) {
		return `${hours}h ${minutes}m`;
	}
	return `${minutes}m ${seconds % 60}s`;
}

/** "just now", "12m ago", "5h ago", "3d ago". */
export function ago(at: string, now: number): string {
	const minutes = Math.max(0, Math.floor((now - Date.parse(at)) / 60_000));
	if (minutes < 1) {
		return "just now";
	}
	if (minutes < 60) {
		return `${minutes}m ago`;
	}
	const hours = Math.floor(minutes / 60);
	return hours < 48 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

/** A multiplier: "x2", "x1.5", "x0.75". */
export function times(value: number): string {
	return `x${Number.isInteger(value) ? value : value.toFixed(2).replace(/0$/, "")}`;
}

/** HP now: the API's answer plus the repairs since. */
export function liveHp(entry: CommunityGoalEntry, now: number | null): number {
	return now === null
		? entry.state.hp
		: communityHpAt(entry.definition, entry.state, now);
}

/** True for an event that gives the boss health back. */
export function isHeal(event: CommunityGoalEvent): boolean {
	return event.kind === "repair" || event.kind === "objective-missed";
}

/** What dealt a hit, by its source id: a source, a class weak point, the Last
 * Stand. */
export function hitLabel(
	definition: CommunityGoalDefinition,
	id: string
): string {
	if (id.startsWith("class:")) {
		return `${sentenceCase(id.slice(6))} weak point`;
	}
	if (id === "last-stand") {
		return "Last Stand hits";
	}
	return definition.sources.find((source) => source.id === id)?.label ?? id;
}

export const METAL_LABEL: Record<CommunityMetal, string> = {
	australium: "Australium",
	bronze: "Bronze",
	gold: "Gold",
	silver: "Silver",
};

export const STATUS_LABEL: Record<CommunityRewardState["status"], string> = {
	earned: "Earned",
	locked: "Locked",
	missed: "Missed",
	pending: "On track",
};

/** The mark beside a feed entry, by event kind. */
export const KIND_MARK: Record<string, string> = {
	damage: "Hit",
	defeated: "Down",
	escaped: "Gone",
	"objective-done": "Order",
	"objective-missed": "Coal",
	phase: "Phase",
	"plates-broken": "Plates",
	repair: "Repair",
	sabotage: "Bulletin",
	start: "Start",
	vote: "Vote",
};
