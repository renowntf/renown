"use client";

// The Loadout's small marks: the four tier pips under a slot, a class tile's
// mastery rank, a weapon box's Renown token line, and the note under the merc
// that says whose loadout it wears.

import type { TfClassId } from "@renown/game-data";
import type { CSSProperties } from "react";

import { withThe } from "@/lib/with-the";

import type { TokenInventory } from "./items-view";
import { agoText, type WeaponBox } from "./loadout-parts";
import {
	bestTier,
	type TierCount,
	tfReadOf,
	tokenCounts,
} from "./loadout-view-data";
import { formatNumber } from "./shared";
import { useNow } from "./use-now";
import { usePressWord } from "./use-press-word";
import type { TfLoadoutCheck, TfLoadoutState } from "./use-tf-loadout";

import "../../styles/mastery.css";

export function TierPips({ counts }: { counts: readonly TierCount[] }) {
	return (
		<span className="ld-pips">
			{counts.map((entry) => (
				<span
					className="ld-pip"
					data-empty={entry.count === 0}
					key={entry.tier}
					style={{ "--tier": entry.color } as CSSProperties}
					title={`${entry.label}: ${entry.count}`}
				>
					{formatNumber(entry.count)}
				</span>
			))}
		</span>
	);
}

const RANK_NUMERALS = ["I", "II", "III", "IV", "V"] as const;

/** A class tile's mastery rank, in a corner tag; gold once mastered. */
export function MasteryMark({ rank }: { rank: number }) {
	if (rank <= 0) {
		return null;
	}
	return (
		<span aria-hidden="true" className="ld-class__rank" data-master={rank >= 5}>
			{RANK_NUMERALS[Math.min(rank, 5) - 1]}
		</span>
	);
}

/** A weapon box's Renown line: which weapon tokens raise its Upgrade Station
 * limits, the best tier held, and the four tier counts. */
export function TokenLine({
	box,
	classLabel,
	inventory,
	itemName,
}: {
	box: WeaponBox;
	classLabel: string;
	inventory: TokenInventory;
	itemName: string;
}) {
	// A slot Renown has no tokens for (the PDAs) is the plain tile, as in TF2.
	if (!box.token) {
		return null;
	}
	const counts = tokenCounts(inventory, "weapon", box.token);
	const best = bestTier(counts);
	const moved = box.token !== box.tf;
	return (
		<span
			className="ld-tokens"
			title={`${
				moved
					? `In game ${withThe(itemName)} sits in ${classLabel}'s ${box.token} weapon slot, so ${box.token} weapon tokens count for it. `
					: ""
			}Robots drop ${box.token} weapon tokens. 20 Freelance make a Mercenary, 10 Mercenary a Commando, 5 Commando an Elite. Each tier raises this weapon's Upgrade Station limits in game. Best held: ${best ? best.label : "none yet"}.`}
		>
			<small>{box.token} tokens</small>
			<TierPips counts={counts} />
		</span>
	);
}

const READING = <p className="ld-stage__note">Reading your TF2 loadout...</p>;

/** How old the loadout is, in minutes: looked at again every minute. */
const AGE_CLOCK_MS = 60_000;

/** "5 min ago", and older while the page stays open. */
function Ago({ at }: { at: string }) {
	const now = useNow(AGE_CLOCK_MS);
	return agoText(at, now);
}

/** Under the merc: whose loadout it wears, and where and when the gear of the
 * class shown was read. */
export function TfLoadoutNote({
	check,
	classId,
	onRefresh,
	state,
}: {
	check: TfLoadoutCheck;
	classId: TfClassId;
	onRefresh: () => void;
	state: TfLoadoutState;
}) {
	if (state.kind === "loading" || check === "reading") {
		return READING;
	}
	if (state.kind === "missing" || check === "failed") {
		return (
			<p className="ld-stage__note" data-tone="warn">
				<span>
					{state.kind === "missing"
						? "Your TF2 loadout could not be read, so this merc wears stock."
						: "Your TF2 loadout could not be read again. This is the one from before."}
				</span>
				<button className="ld-stage__refresh" onClick={onRefresh} type="button">
					Try again
				</button>
			</p>
		);
	}
	if (state.kind === "ready") {
		const read = tfReadOf(state, classId);
		return (
			<p className="ld-stage__note">
				<span>
					{read.from}, <Ago at={read.at} />
				</span>
				<button className="ld-stage__refresh" onClick={onRefresh} type="button">
					Refresh
				</button>
			</p>
		);
	}
	if (state.kind === "private") {
		return (
			<p className="ld-stage__note" data-tone="warn">
				<span>
					Your TF2 backpack is private, so this merc wears stock. Make your
					inventory public on Steam, or play one match and we pick it up in
					game.
				</span>
				<button className="ld-stage__refresh" onClick={onRefresh} type="button">
					Check again
				</button>
			</p>
		);
	}
	return <StageHint />;
}

/** How to move the merc, in the words of the pointer in use. */
function StageHint() {
	const press = usePressWord();
	return <p className="ld-stage__hint">Drag to turn · {press} to spin</p>;
}
