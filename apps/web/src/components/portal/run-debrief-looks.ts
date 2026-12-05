// What the debrief shows for a run and its drops: difficulty and mission
// names, and what each drop is called, looks like and sounds like.

import type { DebriefDrop, RunSession } from "@renown/game-data";
import { MVM_MISSIONS, parseTradeItemId, TOKEN_TIERS } from "@renown/game-data";
import type { CSSProperties } from "react";

import { playerFacing } from "../playlist-data";
import type { SoundId } from "../sound";
import { sentenceCase } from "@/lib/sentence-case";
import {
	DUCK_JOURNAL_IMAGE_URL,
	SPELL_SHARD_IMAGE_URL,
	spellArt,
	tokenArt,
} from "./shared";

export const DIFFICULTY_NAMES: Readonly<Record<string, string>> = {
	advanced: "Advanced",
	expert: "Expert",
	intermediate: "Intermediate",
	nightmare: "Nightmare",
	normal: "Normal",
};

interface DropLook {
	image: string;
	label: string;
	rare: boolean;
	sound: SoundId;
	tone: string;
}

/** What a drop is called, looks like and sounds like when its crate opens. */
export function lookOf(drop: DebriefDrop): DropLook {
	if (drop.kind === "token" && drop.itemId) {
		const item = parseTradeItemId(drop.itemId);
		const tier = TOKEN_TIERS.find((entry) => entry.id === item?.tier);
		const rare = item?.tier === "commando" || item?.tier === "elite";
		return {
			image: tokenArt(item?.tokenKey ?? ""),
			label: item
				? `${sentenceCase(item.identity)} ${tier?.label ?? ""} token`
				: "Token",
			rare,
			sound: rare ? "item-medal" : "item-token",
			tone: tier?.color ?? "var(--q-normal)",
		};
	}
	if (drop.kind === "spell" && drop.itemId) {
		return {
			image: spellArt(drop.itemId),
			label: `${drop.itemId.split("_").map(sentenceCase).join(" ")} spell`,
			rare: true,
			sound: "item-medal",
			tone: "var(--q-unusual)",
		};
	}
	if (drop.kind === "shards") {
		return {
			image: SPELL_SHARD_IMAGE_URL,
			label: "Spell Shards",
			rare: false,
			sound: "item-pick",
			tone: "var(--q-genuine)",
		};
	}
	return {
		image: DUCK_JOURNAL_IMAGE_URL,
		label: drop.count === 1 ? "Duck" : "Ducks",
		rare: false,
		sound: "quack",
		tone: "var(--q-unique)",
	};
}

/** What a drop's crate plays as it pops: a rare drop gets the rare unbox
 * sound (a spell, the Unusual one), a common drop its own item sound. */
export function dropCue(drop: DebriefDrop): readonly SoundId[] {
	const look = lookOf(drop);
	if (!look.rare) {
		return [look.sound];
	}
	return [drop.kind === "spell" ? "unbox-unusual" : "unbox-rare"];
}

/** How rare a drop is on the loot screen, in TF2's three steps of "loot
 * rarity": a spell is ultra rare, a Commando or Elite token rare. */
export type LootRarity = 0 | 1 | 2;

export function rarityOf(drop: DebriefDrop): LootRarity {
	if (drop.kind === "spell") {
		return 2;
	}
	return lookOf(drop).rare ? 1 : 0;
}

/** When a crate bursts after its turn starts, in milliseconds, as in TF2's
 * tf_hud_mann_vs_machine_victory.cpp. */
export const OPEN_AT: Readonly<Record<LootRarity, number>> = {
	0: 300,
	1: 2000,
	2: 3300,
};

/** How long a drop's turn lasts before the next crate. The game gives a
 * common 0.3 s and a rare 3 s; an ultra rare 17 s there, shorter here. */
export function lootHold(drop: DebriefDrop): number {
	return [450, 3000, 5200][rarityOf(drop)] ?? 450;
}

/** The loot panel's groups, in order: what the run dropped, the squad
 * surplus from objectives, the completion bonus. */
export const LOOT_SOURCES: readonly DebriefDrop["source"][] = [
	"run",
	"goal",
	"completion",
];

/** A merc's drop indices in the order the loot panel shows them. */
export function lootOrder(drops: readonly DebriefDrop[]): number[] {
	return LOOT_SOURCES.flatMap((source) =>
		drops.flatMap((drop, index) => (drop.source === source ? [index] : []))
	);
}

export function quality(tone: string): CSSProperties {
	return { "--quality": tone } as CSSProperties;
}

/** The mission's name; for a route we do not know, the map's name. */
export function missionName(run: RunSession, mapLabel: string): string {
	const known = MVM_MISSIONS.find(
		(mission) => mission.id === run.mission || mission.popfile === run.mission
	);
	if (known) {
		return known.name;
	}
	return /^mvm_/i.test(run.mission) ? mapLabel : playerFacing(run.mission);
}
