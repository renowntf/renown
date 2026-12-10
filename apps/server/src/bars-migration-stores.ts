import { formatBars } from "@renown/game-data";
import type { Db, Document } from "mongodb";

import {
	addCounts,
	idsOf,
	moveNumberField,
	renameField,
	sameAs,
	type StepCount,
	type StoredDoc,
} from "./bars-migration-fields";
import { isRecord, whole } from "./lib/stored-values";

// Step 3 and 4 of the bars migration (bars-migration.ts): the stores that
// keep an amount next to the wallet, and the tunables that name one. The
// collection and field names below are the stored ones, old and new.
//
// renown_birthdays, renown_daily_duty, renown_levels and the
// renown_contract_rotation boards keep no amount of their own: what they pay
// is a reward grant or a rotation payout, both moved here.

const REWARD_GRANTS = "renown_reward_grants";
const SEASON_PASS_CLAIMS = "renown_season_pass_claims";
const CONTRACT_PAYOUTS = "renown_contract_payouts";
const HEAD_BACKPACKS = "renown_head_backpacks";
const HEAD_BANKS = "renown_head_banks";
const CONFIG = "renown_game_config";

/** The item id and kind a bar grant is stored with. */
const BAR_ITEM_ID = "australium-bars";
const BAR_KIND = "bars";
/** The kind every amount was stored with before bars. */
const OLD_KIND = "metal";
/** Bars in one unit of an old grant's `refined` field. */
const BARS_PER_OLD_GRANT_UNIT = 9;

/** Tunable keys by old name, "section.field" as stored and in the history. */
export const TUNABLE_RENAMES: readonly (readonly [string, string])[] = [
	["dailyDuty.punchScrap", "dailyDuty.punchBars"],
	["levels.starScrap", "levels.starBars"],
	["levels.weaponTopScrap", "levels.weaponTopBars"],
	["streakRewards.reclaimedDay", "streakRewards.barsDay"],
	["streakRewards.refinedDay", "streakRewards.bigBarsDay"],
];

/**
 * renown_reward_grants: a grant of kind "metal" stored its amount as
 * `refined` (9 each) plus `scrap` (1 each), the sum the old wallet credited.
 * It becomes kind "bars" with that sum in `bars`, the bar item id and label.
 * Item grants stored `refined: 0`; it becomes `bars: 0`. Each update filters on
 * the fields read, and the ledger key (grant:<id>) is unchanged, so a grant
 * already credited is not credited again.
 */
export async function migrateRewardGrants(
	db: Db,
	dryRun: boolean
): Promise<StepCount> {
	const grants = db.collection<StoredDoc>(REWARD_GRANTS);
	const ids = await idsOf(grants, {
		$or: [
			{ kind: OLD_KIND },
			{ refined: { $exists: true } },
			{ scrap: { $exists: true } },
		],
	});
	let changed = 0;
	if (dryRun) {
		return { changed, found: ids.length };
	}
	for (const id of ids) {
		const grant = await grants.findOne({ _id: id });
		if (!grant) {
			continue;
		}
		const paid = grant.kind === OLD_KIND;
		const bars = paid
			? whole(grant.refined) * BARS_PER_OLD_GRANT_UNIT + whole(grant.scrap)
			: whole(grant.bars);
		const set: Document = paid
			? { bars, itemId: BAR_ITEM_ID, kind: BAR_KIND, label: formatBars(bars) }
			: { bars };
		const updated = await grants.updateOne(
			{
				_id: id,
				bars: sameAs(grant.bars),
				kind: sameAs(grant.kind),
				refined: sameAs(grant.refined),
				scrap: sameAs(grant.scrap),
			},
			{ $set: set, $unset: { refined: "", scrap: "" } }
		);
		changed += updated.modifiedCount;
	}
	return { changed, found: ids.length };
}

/**
 * renown_season_pass_claims: a claim of kind "metal" becomes kind "bars". Its
 * `amount` keeps its number (it was counted in the unit a bar now is) and the
 * label becomes the bar wording.
 */
export async function migrateSeasonPassClaims(
	db: Db,
	dryRun: boolean
): Promise<StepCount> {
	const claims = db.collection<StoredDoc>(SEASON_PASS_CLAIMS);
	const ids = await idsOf(claims, { kind: OLD_KIND });
	let changed = 0;
	if (dryRun) {
		return { changed, found: ids.length };
	}
	for (const id of ids) {
		const claim = await claims.findOne({ _id: id, kind: OLD_KIND });
		if (!claim) {
			continue;
		}
		const updated = await claims.updateOne(
			{ _id: id, amount: sameAs(claim.amount), kind: OLD_KIND },
			{ $set: { kind: BAR_KIND, label: formatBars(whole(claim.amount)) } }
		);
		changed += updated.modifiedCount;
	}
	return { changed, found: ids.length };
}

/** renown_contract_payouts: rotation payout rows, `metalScrap` -> `bars`. */
export function migrateContractPayouts(
	db: Db,
	dryRun: boolean
): Promise<StepCount> {
	return renameField(db, CONTRACT_PAYOUTS, "metalScrap", "bars", dryRun);
}

/** renown_head_backpacks: the running count `meltedScrap` -> `meltedBars`. */
export function migrateHeadBackpacks(
	db: Db,
	dryRun: boolean
): Promise<StepCount> {
	return moveNumberField(
		db,
		HEAD_BACKPACKS,
		"meltedScrap",
		"meltedBars",
		dryRun
	);
}

/** renown_head_banks: receipts' `scrap` and `pending.scrap` -> `bars`. */
export async function migrateHeadBanks(
	db: Db,
	dryRun: boolean
): Promise<StepCount> {
	const receipts = await renameField(db, HEAD_BANKS, "scrap", "bars", dryRun);
	const pending = await renameField(
		db,
		HEAD_BANKS,
		"pending.scrap",
		"pending.bars",
		dryRun
	);
	return addCounts(receipts, pending);
}

/** The value at "section.field" in a stored tunables object, if any. */
function hasTunable(tunables: unknown, key: string): boolean {
	const [section, field] = key.split(".");
	const values = isRecord(tunables) ? tunables[section ?? ""] : undefined;
	return isRecord(values) && field !== undefined && field in values;
}

/**
 * renown_game_config `current`: each renamed tunable key under `tunables`
 * (same value) and in `tunablesHistory` entries' `key`. Both are single
 * writes per key, so an Admin save at the same time is never half renamed.
 */
export async function migrateTunables(
	db: Db,
	dryRun: boolean
): Promise<{ history: StepCount; tunables: StepCount }> {
	const config = db.collection<StoredDoc>(CONFIG);
	const tunables: StepCount = { changed: 0, found: 0 };
	const history: StepCount = { changed: 0, found: 0 };
	const stored = await config.findOne(
		{ _id: "current" },
		{ projection: { tunables: 1, tunablesHistory: 1 } }
	);
	if (!stored) {
		return { history, tunables };
	}
	const entries: unknown[] = Array.isArray(stored.tunablesHistory)
		? stored.tunablesHistory
		: [];
	for (const [from, to] of TUNABLE_RENAMES) {
		if (hasTunable(stored.tunables, from)) {
			tunables.found++;
			if (!dryRun) {
				const renamed = await config.updateOne(
					{ _id: "current", [`tunables.${from}`]: { $exists: true } },
					{ $rename: { [`tunables.${from}`]: `tunables.${to}` } }
				);
				tunables.changed += renamed.modifiedCount;
			}
		}
		const named = entries.filter(
			(entry) => isRecord(entry) && entry.key === from
		).length;
		if (named > 0) {
			history.found += named;
			if (!dryRun) {
				const renamed = await config.updateOne(
					{ _id: "current" },
					{ $set: { "tunablesHistory.$[entry].key": to } },
					{ arrayFilters: [{ "entry.key": from }] }
				);
				history.changed += renamed.modifiedCount === 1 ? named : 0;
			}
		}
	}
	return { history, tunables };
}
