"use client";

// The ConTracker's plating, as in TF2: the Jungle Inferno ConTracker starts in
// Gravel and is re-plated Bronze, Silver and then Australium as its owner
// earns contract points (items_game.txt, item 5869: "style changes on strange
// level", ranks KillEater_ContractPointsEarnedRank at 2500, 5000 and 6840;
// tf_quest_map_panel.cpp picks the frame cyoa_pda_gravel, _bronze, _silver or
// _gold from that style). Nothing else on the device changes with it. Here
// the plating follows the contracts a merc has finished, all time: season
// contracts, daily orders and weekly operations, each counted once by the
// API (`finished` of GET /api/renown/contracts/rotation). The steps are the
// game's points, a contract for every hundred of them: 25, 50 and 68. The
// level-up moment plays once per tier, remembered in this browser.

import { useEffect, useState } from "react";

import { playSound } from "../sound";

export type TierId = "gravel" | "bronze" | "silver" | "australium";

export interface Tier {
	/** Contracts finished to reach it. */
	at: number;
	id: TierId;
	name: string;
}

export const TIERS: readonly Tier[] = [
	{ at: 0, id: "gravel", name: "Gravel" },
	{ at: 25, id: "bronze", name: "Bronze" },
	{ at: 50, id: "silver", name: "Silver" },
	{ at: 68, id: "australium", name: "Australium" },
];

export const FIRST_TIER = TIERS[0] as Tier;

export interface TierStanding {
	/** Contracts finished, as counted. */
	finished: number;
	index: number;
	/** The next plating, or null on the last. */
	next: Tier | null;
	/** How far from this plating to the next, 0 to 100 (100 on the last). */
	share: number;
	tier: Tier;
}

/** Where a count of finished contracts stands on the plating ladder. */
export function tierOf(finished: number): TierStanding {
	const count = Number.isFinite(finished)
		? Math.max(0, Math.floor(finished))
		: 0;
	let index = 0;
	for (const [i, tier] of TIERS.entries()) {
		if (count >= tier.at) {
			index = i;
		}
	}
	const tier = TIERS[index] ?? FIRST_TIER;
	const next = TIERS[index + 1] ?? null;
	const share = next ? ((count - tier.at) / (next.at - tier.at)) * 100 : 100;
	return { finished: count, index, next, share, tier };
}

export function frameOf(tier: Tier): string {
	return `/assets/tf2/contracker/pda-${tier.id}.webp`;
}

const SEEN_KEY = "renown.contracker.plating";
/** The device boots first (contracker-power.ts BOOT_MS), then re-plates. */
const RISE_AFTER_MS = 1900;
const RISE_FOR_MS = 4200;

function seenIndex(): number {
	try {
		const raw = window.localStorage.getItem(SEEN_KEY);
		const value = raw === null ? 0 : Number(raw);
		return Number.isInteger(value) && value >= 0 ? value : 0;
	} catch {
		return 0;
	}
}

function markSeen(index: number) {
	try {
		window.localStorage.setItem(SEEN_KEY, String(index));
	} catch {
		// Private mode: the moment may play again next time.
	}
}

/** The plating the device wore before a tier was reached in this browser,
 * while the level-up moment plays; null the rest of the time. Plays the
 * game's level-up sound as the new plating sweeps in. */
export function useTierRise(index: number | null): Tier | null {
	const [from, setFrom] = useState<Tier | null>(null);
	useEffect(() => {
		if (index === null) {
			return;
		}
		const before = seenIndex();
		if (index <= before) {
			// Another merc on this browser, or nothing new: no moment.
			markSeen(index);
			return;
		}
		setFrom(TIERS[Math.min(before, TIERS.length - 1)] ?? FIRST_TIER);
		const sound = window.setTimeout(() => playSound("level-up"), RISE_AFTER_MS);
		// Remembered once it has played, so leaving early shows it again.
		const done = window.setTimeout(() => {
			markSeen(index);
			setFrom(null);
		}, RISE_AFTER_MS + RISE_FOR_MS);
		return () => {
			window.clearTimeout(sound);
			window.clearTimeout(done);
		};
	}, [index]);
	return from;
}
