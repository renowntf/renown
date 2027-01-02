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
	ensureWallet,
	grantBarCredits,
	type StoredWallet,
} from "./bar-store";
import { barsReady } from "./bars-ready";
import { contractBarCredits } from "./contract-payout-period";
import { isRecord, whole } from "./lib/stored-values";
import { mercCompletedRun, type RenownSyncPayload } from "./renown-sync-schema";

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
		if (mercCompletedRun(run) && run.stars >= 5) {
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
	const [hauls, grants] = await Promise.all([
		barsReady()
			? extractionCredits(db, steamId, serverId, sync.stats, now)
			: null,
		grantBarCredits(db, steamId),
	]);
	credits.push(...(hauls?.credits ?? []), ...grants);
	const added = await creditBarEntries(db, steamId, credits, now);
	// After the credits: a crash before this pays the same keys again, once.
	if (hauls) {
		await moveExtractionMark(db, steamId, serverId, hauls);
	}
	return added;
}

/** Most extractions paid in one sync, so a reset counter cannot flood it. */
const EXTRACTIONS_PER_SYNC = 20;

type MarkedWallet = StoredWallet & { extractionMarks?: ExtractionMarks };

/** The hauls to pay, and where the server's mark goes once they are paid. */
interface ExtractionHauls {
	credits: BarCredit[];
	/** The mark this server had, null for none. */
	from: number | null;
	to: number;
}

/**
 * Extraction hauls are counted per game server. The first count the API sees
 * from a server is its starting mark (hauls from before the wallet are not
 * paid); each haul past the mark pays once, keyed by server and count. Null
 * when there is nothing to pay.
 */
async function extractionCredits(
	db: Db,
	steamId: string,
	serverId: string,
	stats: Readonly<Record<string, number>>,
	now: Date
): Promise<ExtractionHauls | null> {
	const count = whole(stats.extractions);
	const wallet = await db
		.collection<MarkedWallet>(COSMETIC_WALLETS)
		.findOne({ _id: steamId });
	if (!wallet) {
		await ensureWallet(db, steamId, now);
	}
	const marks = isRecord(wallet?.extractionMarks) ? wallet.extractionMarks : {};
	// A renamed server (#222) goes on from the mark of its old id.
	const mark = [serverId, ...formerServerIds(serverId)]
		.map((id) => marks[id])
		.find((value) => typeof value === "number");
	const from = marks[serverId] ?? null;
	if (typeof mark !== "number") {
		await moveExtractionMark(db, steamId, serverId, { from, to: count });
		return null;
	}
	if (count <= mark) {
		return null;
	}
	const top = Math.min(count, mark + EXTRACTIONS_PER_SYNC);
	const credits: BarCredit[] = [];
	for (let haul = mark + 1; haul <= top; haul++) {
		credits.push({
			bars: BAR_EARNINGS.extraction,
			key: `extraction:${serverId}:${haul}`,
			reason: "Extraction haul banked",
		});
	}
	return { credits, from, to: top };
}

/**
 * Moves the mark only from where this sync read it, so of two syncs at once
 * the slower one cannot put it back. The mark a lost race leaves is lower at
 * most: the next sync goes over keys already paid and moves it on.
 */
async function moveExtractionMark(
	db: Db,
	steamId: string,
	serverId: string,
	{ from, to }: Pick<ExtractionHauls, "from" | "to">
): Promise<void> {
	const mark = `extractionMarks.${serverId}`;
	await db
		.collection<MarkedWallet>(COSMETIC_WALLETS)
		.updateOne({ _id: steamId, [mark]: from }, { $set: { [mark]: to } });
}
