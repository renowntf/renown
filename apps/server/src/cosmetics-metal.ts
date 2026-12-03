import {
	type AdminContractDefinition,
	CONTRACTS,
	MASTERY_CONTRACTS,
	METAL_EARNINGS,
	METAL_WAVES_PER_RUN,
	normalizeAdminContract,
	parseMasteryContractId,
	SEASON_CONTRACTS,
} from "@renown/game-data";
import type { Db } from "mongodb";
import { contractPeriod } from "./contract-payout-store";
import { isRecord, whole } from "./lib/stored-values";
import {
	COSMETIC_WALLETS,
	creditMetalEntries,
	creditRewardGrantMetal,
	ensureWallet,
	type MetalCredit,
	type StoredWallet,
} from "./metal-store";
import type { RenownSyncPayload } from "./renown-sync-schema";

// Metal from a sync ------------------------------------------------------------

interface ContractRate {
	scrap: number;
	title: string;
}

/** Metal per completed contract, by id, for the contracts a sync can report. */
export function contractMetalRates(
	configured: readonly AdminContractDefinition[]
): Map<string, ContractRate & { cadence: string }> {
	const rates = new Map<string, ContractRate & { cadence: string }>();
	const add = (entry: {
		cadence: string;
		id: string;
		mission?: string;
		parent?: string;
		title: string;
	}) => {
		if (
			entry.parent ||
			entry.cadence === "loop" ||
			parseMasteryContractId(entry.id)
		) {
			return;
		}
		const scrap =
			entry.cadence === "season"
				? METAL_EARNINGS.seasonContract
				: entry.cadence === "weekly"
					? METAL_EARNINGS.weeklyContract
					: entry.mission
						? METAL_EARNINGS.missionContract
						: METAL_EARNINGS.dailyContract;
		rates.set(entry.id, { cadence: entry.cadence, scrap, title: entry.title });
	};
	for (const entry of [
		...CONTRACTS,
		...SEASON_CONTRACTS,
		...MASTERY_CONTRACTS,
	]) {
		add(entry);
	}
	for (const entry of configured) {
		if (!entry.id) {
			continue;
		}
		try {
			add(normalizeAdminContract(entry));
		} catch {
			// A broken configured contract pays nothing.
		}
	}
	return rates;
}

/** Extraction counts the wallet has paid up to, per game server. */
type ExtractionMarks = Record<string, number>;

/**
 * Credits the metal one sync earns, each source event once:
 * cleared waves, completed contracts, a 5-star mission clear, every 10
 * season levels, banked extraction hauls, and the metal reward grants (the
 * daily duty punch). Returns the Scrap this sync added.
 */
export async function creditSyncMetal(
	db: Db,
	sync: Pick<
		RenownSyncPayload,
		"contracts" | "playlistId" | "run" | "serverId" | "stats" | "steamId" | "xp"
	>,
	rates: ReadonlyMap<string, ContractRate & { cadence: string }>,
	seasonNumber: number,
	now: Date
): Promise<number> {
	const { serverId, steamId } = sync;
	if (!/^\d{17}$/.test(steamId)) {
		return 0;
	}
	const credits: MetalCredit[] = [];
	const run = sync.run;
	if (run) {
		const cleared = Math.min(
			METAL_WAVES_PER_RUN,
			Math.max(
				run.waveStars.length,
				run.completed && sync.playlistId !== "blitz" ? run.wave : 0
			)
		);
		// Only the waves the merc was there for from start to clear, when the
		// plugin reports them; an older plugin's report pays as before.
		const waves =
			run.wavesCompleted === undefined
				? Array.from({ length: cleared }, (_, index) => index + 1)
				: run.wavesCompleted.filter((wave) => wave <= METAL_WAVES_PER_RUN);
		for (const wave of waves) {
			credits.push({
				key: `wave:${serverId}:${run.runId}:${wave}`,
				reason: `Wave ${wave} cleared on ${run.missionId}`,
				scrap: METAL_EARNINGS.wave,
			});
		}
		if ((run.completedRun ?? run.completed) && run.stars >= 5) {
			credits.push({
				key: `five-star:${serverId}:${run.runId}`,
				reason: `${run.missionId} cleared at 5 stars`,
				scrap: METAL_EARNINGS.fiveStarClear,
			});
		}
	}
	for (const contract of sync.contracts) {
		const rate = contract.completed ? rates.get(contract.id) : undefined;
		if (!rate) {
			continue;
		}
		const period = contractPeriod(rate.cadence, now, seasonNumber);
		credits.push({
			key: `contract:${contract.id}:${period}`,
			reason: `Contract: ${rate.title}`,
			scrap: rate.scrap,
		});
	}
	const tens = Math.floor(whole(sync.xp.seasonPassLevel) / 10);
	for (let ten = 1; ten <= tens; ten++) {
		credits.push({
			key: `season-level:${seasonNumber}:${ten * 10}`,
			reason: `Season ${seasonNumber}, level ${ten * 10}`,
			scrap: METAL_EARNINGS.tenSeasonLevels,
		});
	}
	credits.push(
		...(await extractionCredits(db, steamId, serverId, sync.stats, now))
	);
	const fromSync = await creditMetalEntries(db, steamId, credits, now);
	const fromGrants = await creditRewardGrantMetal(db, steamId, now);
	return fromSync + fromGrants;
}

/** Most extractions paid in one sync, so a reset counter cannot flood it. */
const EXTRACTIONS_PER_SYNC = 20;

/**
 * Extraction hauls are counted per game server. The first count the API sees
 * from a server is its starting mark (hauls from before metal are not paid);
 * each haul past the mark pays once, keyed by server and count.
 */
async function extractionCredits(
	db: Db,
	steamId: string,
	serverId: string,
	stats: Readonly<Record<string, number>>,
	now: Date
): Promise<MetalCredit[]> {
	const count = whole(stats.extractions);
	await ensureWallet(db, steamId, now);
	const wallets = db.collection<
		StoredWallet & { extractionMarks?: ExtractionMarks }
	>(COSMETIC_WALLETS);
	const wallet = await wallets.findOne({ _id: steamId });
	const marks = isRecord(wallet?.extractionMarks) ? wallet.extractionMarks : {};
	const mark = marks[serverId];
	if (typeof mark !== "number") {
		await wallets.updateOne(
			{ _id: steamId },
			{ $set: { [`extractionMarks.${serverId}`]: count } }
		);
		return [];
	}
	if (count <= mark) {
		return [];
	}
	const top = Math.min(count, mark + EXTRACTIONS_PER_SYNC);
	await wallets.updateOne(
		{ _id: steamId },
		{ $set: { [`extractionMarks.${serverId}`]: top } }
	);
	const credits: MetalCredit[] = [];
	for (let haul = mark + 1; haul <= top; haul++) {
		credits.push({
			key: `extraction:${serverId}:${haul}`,
			reason: "Extraction haul banked",
			scrap: METAL_EARNINGS.extraction,
		});
	}
	return credits;
}
