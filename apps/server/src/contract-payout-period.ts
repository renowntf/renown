import { contractWeekNumbers, seasonContractPeriod } from "@renown/game-data";

import type { BarCredit } from "./bar-store";
import type { PayableContract } from "./contract-payout-store";

// The period a contract's XP payout and bars are keyed by, from what a game
// server's sync reports. Rules only, no database: contract-payout-store.ts
// strikes the XP payouts and cosmetics-bars.ts credits the bars, both by
// the keys built here, so the two can never disagree on a period.

/** A contract as a game server's sync reports it. */
export interface ReportedContract {
	completed: boolean;
	id: string;
	/** The plugin's own period number; an older plugin sends none. */
	period?: number | undefined;
}

/**
 * The period a reported completion is paid for, or null when it is not paid.
 * A season contract pays again in each new season.
 *
 * The game server names the period its progress belongs to (the UTC day or
 * the contract week, GetContractPeriod in the plugin). The payout is keyed by
 * that period, and only when it is the API's own or the one just before it
 * (a completion in the last seconds of a day or week, or a clock a little
 * behind). Any other number is not paid: the game server and the API do not
 * agree on the period, and paying by the API's own would pay a completion
 * the server carried over from an earlier period a second time.
 *
 * A sync without a period comes from a plugin built before weeks turned on
 * Tuesday. Its week is the Thursday one (contractWeekNumbers), so its weekly
 * payouts keep the key they always had. Season contracts are keyed by the
 * API's season: the plugin's season number is not the API's when seasons do
 * not reset contracts.
 */
export function reportedContractPeriod(
	cadence: string,
	reported: number | undefined,
	now: Date,
	seasonNumber = 0
): string | null {
	if (cadence === "daily") {
		const day = Math.floor(now.getTime() / 86_400_000);
		return reportedPeriodKey("day", reported, day, day);
	}
	if (cadence === "weekly") {
		const week = contractWeekNumbers(now.getTime());
		return reportedPeriodKey("week", reported, week.current, week.legacy);
	}
	return seasonContractPeriod(seasonNumber);
}

/**
 * Whether a count a game server reported is of the period that runs now: the
 * site shows no other. A merc's row keeps last week's count until their next
 * sync, also when the week is over. A period ahead of the API's clock counts:
 * the game server turned a moment earlier. So does a count that names none
 * (an older plugin). `seasonNumber` is null when a new season does not start
 * season contracts over.
 */
export function isRunningPeriod(
	cadence: string,
	reported: number | undefined,
	now: Date,
	seasonNumber: number | null
): boolean {
	if (reported === undefined) {
		return true;
	}
	if (cadence === "daily") {
		return reported >= Math.floor(now.getTime() / 86_400_000);
	}
	if (cadence === "weekly") {
		return reported >= contractWeekNumbers(now.getTime()).current;
	}
	return (
		cadence !== "season" || seasonNumber === null || reported === seasonNumber
	);
}

function reportedPeriodKey(
	prefix: string,
	reported: number | undefined,
	current: number,
	unreported: number
): string | null {
	if (reported === undefined) {
		return `${prefix}-${unreported}`;
	}
	return reported === current || reported === current - 1
		? `${prefix}-${reported}`
		: null;
}

/** The payouts a sync's reported contracts are due, with their keys. */
export function dueContractPayouts(
	steamId: string,
	reported: readonly ReportedContract[],
	payable: ReadonlyMap<string, PayableContract>,
	now: Date,
	seasonNumber = 0
): { contract: PayableContract; id: string; key: string; period: string }[] {
	return reported.flatMap((entry) => {
		const contract = entry.completed ? payable.get(entry.id) : undefined;
		const period = contract
			? reportedContractPeriod(
					contract.cadence,
					entry.period,
					now,
					seasonNumber
				)
			: null;
		if (!(contract && period)) {
			return [];
		}
		return [
			{
				contract,
				id: entry.id,
				key: `${steamId}:${entry.id}:${period}`,
				period,
			},
		];
	});
}

/**
 * The bars a sync's completed contracts pay, once per contract and period:
 * the same period the contract's XP payout has. A completion in a period the
 * API does not accept pays no bars.
 */
export function contractBarCredits(
	contracts: readonly ReportedContract[],
	rates: ReadonlyMap<string, { bars: number; cadence: string; title: string }>,
	seasonNumber: number,
	now: Date
): BarCredit[] {
	const credits: BarCredit[] = [];
	for (const contract of contracts) {
		const rate = contract.completed ? rates.get(contract.id) : undefined;
		const period = rate
			? reportedContractPeriod(rate.cadence, contract.period, now, seasonNumber)
			: null;
		if (!(rate && period)) {
			continue;
		}
		credits.push({
			bars: rate.bars,
			key: `contract:${contract.id}:${period}`,
			reason: `Contract: ${rate.title}`,
		});
	}
	return credits;
}
