"use client";

// The Loadout's small marks: the four tier pips under a slot, a class tile's
// mastery rank, a weapon box's Renown token line, and the note under the merc
// that says whose loadout it wears.

import type { CSSProperties } from "react";

import type { TokenInventory } from "./items-view";
import { agoText, type WeaponBox } from "./loadout-parts";
import { bestTier, type TierCount, tokenCounts } from "./loadout-view-data";
import { formatNumber } from "./shared";
import { usePressWord } from "./use-press-word";
import type { TfLoadoutState } from "./use-tf-loadout";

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
	if (!box.token) {
		return (
			<span
				className="ld-tokens"
				title={`Renown has no tokens for the ${box.label}. Its building upgrades are bought at the Upgrade Station as usual.`}
			>
				<span className="ld-tokens__tag">Renown</span>
				<small>No tokens for this slot</small>
			</span>
		);
	}
	const counts = tokenCounts(inventory, "weapon", box.token);
	const best = bestTier(counts);
	const moved = box.token !== box.tf;
	return (
		<span
			className="ld-tokens"
			title={`${
				moved
					? `In game the ${itemName} sits in ${classLabel}'s ${box.token} weapon slot, so ${box.token} weapon tokens count for it. `
					: ""
			}Robots drop ${box.token} weapon tokens. 20 Freelance make a Mercenary, 10 Mercenary a Commando, 5 Commando an Elite. Each tier raises this weapon's Upgrade Station limits in game. Best held: ${best ? best.label : "none yet"}.`}
		>
			<span className="ld-tokens__tag">Renown</span>
			<small>{box.token} tokens</small>
			<TierPips counts={counts} />
		</span>
	);
}

/** Under the merc: whose loadout it wears, and when Steam was last read. */
export function TfLoadoutNote({
	onRefresh,
	state,
}: {
	onRefresh: () => void;
	state: TfLoadoutState;
}) {
	if (state.kind === "ready") {
		return (
			<p className="ld-stage__note">
				<span>
					{state.source === "game" ? "Seen in game" : "From Steam"},{" "}
					{agoText(state.loadout.fetchedAt)}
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
	if (state.kind === "loading") {
		return <p className="ld-stage__note">Reading your TF2 loadout...</p>;
	}
	return <StageHint />;
}

/** How to move the merc, in the words of the pointer in use. */
function StageHint() {
	const press = usePressWord();
	return <p className="ld-stage__hint">Drag to turn · {press} to spin</p>;
}
