import {
	type AdminContractDefinition,
	BAR_EARNINGS,
	BAR_WAVES_PER_RUN,
	type BarPayingContract,
	CONTRACTS,
	contractBars,
	formerServerIds,
	MASTERY_CONTRACTS,
	normalizeAdminContract,
	SEASON_CONTRACTS,
} from "@renown/game-data";
import type { Db } from "mongodb";
import {
	type BarCredit,
	COSMETIC_WALLETS,
	creditBarEntries,
	creditRewardGrantBars,
	ensureWallet,
	type StoredWallet,
} from "./bar-store";
import { barsReady } from "./bars-ready";
import { contractBarCredits } from "./contract-payout-period";
import { isRecord, whole } from "./lib/stored-values";
import type { RenownSyncPayload } from "./renown-sync-schema";

// Australium bars from a sync --------------------------------------------------

interface ContractRate {
	bars: number;
	title: string;
}

/** Bars per completed contract, by id, for the contracts a sync can report. */
export function contractBarRates(
	configured: readonly AdminContractDefinition[]
): Map<string, ContractRate & { cadence: string }> {
	const rates = new Map<string, ContractRate & { cadence: string }>();
	const add = (entry: BarPayingContract & { title: string }) => {
		const bars = contractBars(entry);
		if (bars > 0) {
			rates.set(entry.id, {
				bars,
				cadence: entry.cadence,
				title: entry.title,
			});
		}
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
 * Credits the bars one sync earns, each source event once:
 * cleared waves, completed contracts, a 5-star mission clear, every 10
 * season levels, banked extraction hauls, and the bar reward grants (the
 * daily duty punch). Returns the bars this sync added.
 *
 * While the wallets are held (bars-ready.ts) it adds nothing: the credits
 * are deferred and paid once they are released, the extraction marks do not
 * move (a later sync pays those hauls), and the grants wait.
 */
export async function creditSyncBars(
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
	const credits: BarCredit[] = [];
	const run = sync.run;
	if (run) {
		const cleared = Math.min(
			BAR_WAVES_PER_RUN,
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
				: run.wavesCompleted.filter((wave) => wave <= BAR_WAVES_PER_RUN);
		for (const wave of waves) {
			credits.push({
				bars: BAR_EARNINGS.wave,
				key: `wave:${serverId}:${run.runId}:${wave}`,
				reason: `Wave ${wave} cleared on ${run.missionId}`,
			});
		}
		if ((run.completedRun ?? run.completed) && run.stars >= 5) {
			credits.push({
				bars: BAR_EARNINGS.fiveStarClear,
				key: `five-star:${serverId}:${run.runId}`,
				reason: `${run.missionId} cleared at 5 stars`,
			});
		}
	}
	credits.push(...contractBarCredits(sync.contracts, rates, seasonNumber, now));
	const tens = Math.floor(whole(sync.xp.seasonPassLevel) / 10);
	for (let ten = 1; ten <= tens; ten++) {
		credits.push({
			bars: BAR_EARNINGS.tenSeasonLevels,
			key: `season-level:${seasonNumber}:${ten * 10}`,
			reason: `Season ${seasonNumber}, level ${ten * 10}`,
		});
	}
	if (barsReady()) {
		credits.push(
			...(await extractionCredits(db, steamId, serverId, sync.stats, now))
		);
	}
	const fromSync = await creditBarEntries(db, steamId, credits, now);
	const fromGrants = await creditRewardGrantBars(db, steamId, now);
	return fromSync + fromGrants;
}

/** Most extractions paid in one sync, so a reset counter cannot flood it. */
const EXTRACTIONS_PER_SYNC = 20;

/**
 * Extraction hauls are counted per game server. The first count the API sees
 * from a server is its starting mark (hauls from before the wallet are not
 * paid); each haul past the mark pays once, keyed by server and count.
 */
async function extractionCredits(
	db: Db,
	steamId: string,
	serverId: string,
	stats: Readonly<Record<string, number>>,
	now: Date
): Promise<BarCredit[]> {
	const count = whole(stats.extractions);
	await ensureWallet(db, steamId, now);
	const wallets = db.collection<
		StoredWallet & { extractionMarks?: ExtractionMarks }
	>(COSMETIC_WALLETS);
	const wallet = await wallets.findOne({ _id: steamId });
	const marks = isRecord(wallet?.extractionMarks) ? wallet.extractionMarks : {};
	// A renamed server (#222) goes on from the mark of its old id.
	const mark = [serverId, ...formerServerIds(serverId)]
		.map((id) => marks[id])
		.find((value) => typeof value === "number");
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
	const credits: BarCredit[] = [];
	for (let haul = mark + 1; haul <= top; haul++) {
		credits.push({
			bars: BAR_EARNINGS.extraction,
			key: `extraction:${serverId}:${haul}`,
			reason: "Extraction haul banked",
		});
	}
	return credits;
}
