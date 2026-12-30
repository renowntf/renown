import {
	type AdminContractDefinition,
	ALWAYS_TRACKED_CONTRACTS,
	type BattlePassThemeId,
	battlePassThemeOf,
	effectiveTunables,
	MAX_SERVER_CONTRACTS,
	type RenownAdminConfig,
	type SeasonalThemeId,
	type SeasonContractDefinition,
	SMISSMAS_CONTRACTS,
	SMISSMAS_REWARDS,
	SMISSMAS_YEAR,
	smissmasOn,
	statContractServerRow,
	statKeyEvent,
	withGameServerContracts,
	withHolidayContracts,
} from "@renown/game-data";
import type { Db } from "mongodb";

import {
	COSMETIC_WALLETS,
	ensureWallet,
	readWallet,
	type StoredWallet,
} from "./bar-store";
import { barsReady } from "./bars-ready";
import { insertOnce } from "./lib/mongo-once";
import { seasonInForce } from "./tunables-store";

// Smissmas on the API: the holiday's season contracts (game-data smissmas.ts)
// join the season board while the season in force wears the "winter" theme,
// and what they pay is paid once.
//
// - The theme is Admin's pinned one, else winter while Smissmas is on by its
//   dates (tunables smissmas: 1 December to 7 January), as the site's dress
//   and the plugin's smissmasOn go. The launch season, Season 1 · Smissmas,
//   runs to mid January: its pass stays Smissmas, the contracts leave on
//   Smissmas' last day. Out of Smissmas a season named or started for another
//   event (Scream Fortress) wears that one.
// - Game servers get each contract as an event row the plugin can count, the
//   same way class mastery rows are built. They sit after the configured
//   list and before the always-tracked rows; when the total would pass
//   MAX_SERVER_CONTRACTS, the end of the configured list gives way, as it
//   does for class mastery. A row Admin already lists under the same id is
//   kept as Admin has it.
// - Rewards are never XP, tokens or bars: a title, a cosmetic (Santa hat,
//   paint, banner, frame), the contract's medal and a Collector's Book stamp.
//   `renown_smissmas_rewards` holds one document per merc, contract and
//   Smissmas year, keyed steamId:contractId:year and written with
//   $setOnInsert (as contract-payout-store.ts does), so a reward is struck
//   once. Its items go into the merc's wallet with $addToSet, so an item the
//   season pass already paid (the Santa hat at level 10) is never owned
//   twice. The medal and the stamp have no store of their own: the document
//   keeps them. The Collector level counts the stamps from here, and the
//   portal answer hands them to the site's Book (`readSmissmasStamps`), so
//   both still have them once the contracts have left the season board.

export const SMISSMAS_REWARD_LEDGER = "renown_smissmas_rewards";

export interface StoredSmissmasReward {
	/** steamId:contractId:year */
	_id: string;
	/** The medal: the contract's badge. */
	badge: string;
	contractId: string;
	/** Wallet item ids: the title or the cosmetic, if the contract pays one. */
	items: string[];
	seasonId: string;
	/** The Collector's Book stamp id. */
	stamp: string;
	steamId: string;
	struckAt: Date;
	year: number;
}

/** Most ledger documents read for one merc. */
const LEDGER_LIMIT = 500;

const THEME_OF_PASS: Readonly<Record<BattlePassThemeId, SeasonalThemeId>> = {
	foundry: "foundry",
	"scream-fortress": "halloween",
	smissmas: "winter",
	summer: "summer",
};

/** The season in force and the theme it wears. */
export function activeSeasonTheme(
	config: Pick<RenownAdminConfig, "season" | "tunables">,
	now: Date
): { seasonId: string; theme: SeasonalThemeId } {
	const season = seasonInForce(config, now);
	const pinned = season.theme && season.theme !== "auto" ? season.theme : null;
	const passTheme =
		THEME_OF_PASS[battlePassThemeOf(undefined, season.startDate, season.label)];
	// Winter goes by Smissmas' own dates, not by the season's name: the
	// launch season runs past them.
	const theme =
		pinned ??
		(smissmasOn(effectiveTunables(config), now)
			? "winter"
			: passTheme === "winter"
				? "foundry"
				: passTheme);
	return { seasonId: season.id, theme };
}

/** The portal's season board with the holiday's contracts while its theme is on. */
export function withSeasonHolidayContracts<
	Snapshot extends { seasonContracts: readonly SeasonContractDefinition[] },
>(
	snapshot: Snapshot,
	config: Pick<RenownAdminConfig, "season">,
	now: Date
): Snapshot {
	const { seasonId, theme } = activeSeasonTheme(config, now);
	return {
		...snapshot,
		seasonContracts: [
			...withHolidayContracts(snapshot.seasonContracts, theme, seasonId),
		],
	};
}

/**
 * One Smissmas contract as a row of the game server's contract list, counted
 * by the event of its stat key (game-data contract-stat-events.ts), or null
 * when no game event counts that stat.
 */
function smissmasServerRow(
	contract: SeasonContractDefinition,
	goal: number
): AdminContractDefinition | null {
	const counted = statKeyEvent(contract.statKey);
	return counted ? statContractServerRow(contract, counted, { goal }) : null;
}

/**
 * The Smissmas rows for game servers. `always` gives every Smissmas row
 * whatever the theme, for the sync check: a game server that has not yet
 * fetched the list after the season ends still reports them.
 */
function smissmasServerRows(
	config: Pick<RenownAdminConfig, "season" | "seasonContracts">,
	now: Date,
	always = false
): AdminContractDefinition[] {
	const { seasonId, theme } = activeSeasonTheme(config, now);
	const holiday = always
		? SMISSMAS_CONTRACTS.map((contract) => ({ ...contract, season: seasonId }))
		: withHolidayContracts([], theme, seasonId);
	// Admin's goal for a holiday contract on the season board, if set.
	const adminGoal = new Map<string, number>();
	for (const entry of config.seasonContracts) {
		const goal = entry.goal ?? entry.target;
		if (entry.id && typeof goal === "number" && goal > 0) {
			adminGoal.set(entry.id, Math.floor(goal));
		}
	}
	return holiday.flatMap((contract) => {
		const row = smissmasServerRow(
			contract,
			adminGoal.get(contract.id) ?? contract.goal
		);
		return row ? [row] : [];
	});
}

/**
 * The contract list a game server tracks: withGameServerContracts plus the
 * Smissmas contracts while the theme is winter. Safe to run on its own
 * result.
 */
export function gameServerContracts(
	config: Pick<RenownAdminConfig, "contracts" | "season" | "seasonContracts">,
	now: Date
): readonly AdminContractDefinition[] {
	const contracts = config.contracts;
	const known = new Set(contracts.map((contract) => contract.id));
	const holiday = smissmasServerRows(config, now).filter(
		(row) => !known.has(row.id)
	);
	if (holiday.length === 0) {
		return withGameServerContracts(contracts);
	}
	const always = ALWAYS_TRACKED_CONTRACTS.filter(
		(contract) => !known.has(contract.id)
	);
	const room = Math.max(
		0,
		MAX_SERVER_CONTRACTS - always.length - holiday.length
	);
	return [...contracts.slice(0, room), ...holiday, ...always];
}

/**
 * Every contract a sync may report: the game server list, and every
 * Smissmas contract also once the season is over.
 */
export function syncCheckContracts(
	config: Pick<RenownAdminConfig, "contracts" | "season" | "seasonContracts">,
	now: Date
): readonly AdminContractDefinition[] {
	const tracked = gameServerContracts(config, now);
	const known = new Set(tracked.map((contract) => contract.id));
	return [
		...tracked,
		...smissmasServerRows(config, now, true).filter(
			(row) => !known.has(row.id)
		),
	];
}

export const SMISSMAS_IDS: ReadonlySet<string> = new Set(
	SMISSMAS_CONTRACTS.map((contract) => contract.id)
);

/**
 * The Smissmas contracts whose stamp a merc has, from any year. A contract
 * done in two years is one stamp, as it is one mount in the Book.
 */
export async function readSmissmasStamps(
	db: Db,
	steamId: string
): Promise<string[]> {
	const paid = await db
		.collection<StoredSmissmasReward>(SMISSMAS_REWARD_LEDGER)
		.find({ steamId })
		.limit(LEDGER_LIMIT)
		.toArray();
	return [...new Set(paid.map((entry) => entry.contractId))].filter((id) =>
		SMISSMAS_IDS.has(id)
	);
}

/** What one Smissmas contract pays besides its medal. */
function rewardOf(contractId: string): { items: string[]; stamp: string } {
	const pays = SMISSMAS_REWARDS.filter(
		(reward) => reward.contractId === contractId
	);
	return {
		items: pays
			.filter((reward) => reward.kind !== "stamp")
			.map((reward) => reward.id),
		stamp: pays.find((reward) => reward.kind === "stamp")?.id ?? "",
	};
}

/**
 * Pays the Smissmas contracts a sync reports complete: one ledger document
 * per merc, contract and year, written once, and the items added to the
 * wallet. Returns the ids of the contracts struck by this call.
 */
export async function strikeSmissmasRewards(
	db: Db,
	steamId: string,
	reported: readonly { completed: boolean; id: string }[],
	seasonId: string,
	now: Date
): Promise<string[]> {
	if (!/^\d{17}$/.test(steamId)) {
		return [];
	}
	const done = [
		...new Set(
			reported
				.filter((entry) => entry.completed && SMISSMAS_IDS.has(entry.id))
				.map((entry) => entry.id)
		),
	];
	if (done.length === 0) {
		return [];
	}
	const ledger = db.collection<StoredSmissmasReward>(SMISSMAS_REWARD_LEDGER);
	const wallets = db.collection<StoredWallet>(COSMETIC_WALLETS);
	const owned = new Set((await readWallet(db, steamId))?.owned ?? []);
	const struck: string[] = [];
	for (const contractId of done) {
		const contract = SMISSMAS_CONTRACTS.find(
			(entry) => entry.id === contractId
		);
		const { items, stamp } = rewardOf(contractId);
		const written = await insertOnce(
			ledger,
			`${steamId}:${contractId}:${SMISSMAS_YEAR}`,
			{
				badge: contract?.badge ?? "",
				contractId,
				items,
				seasonId,
				stamp,
				steamId,
				struckAt: now,
				year: SMISSMAS_YEAR,
			}
		);
		if (written) {
			struck.push(contractId);
		}
		// Whenever an item is missing, not only when struck: a wallet write
		// that failed after the ledger write is made good by the next sync.
		// $addToSet never adds an item twice. While the wallets are held
		// (bars-ready.ts) the items wait for a sync after they are released.
		for (const id of items) {
			if (owned.has(id) || !barsReady()) {
				continue;
			}
			await ensureWallet(db, steamId, now);
			await wallets.updateOne(
				{ _id: steamId },
				{ $addToSet: { owned: id }, $set: { updatedAt: now } }
			);
			owned.add(id);
		}
	}
	return struck;
}
