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
