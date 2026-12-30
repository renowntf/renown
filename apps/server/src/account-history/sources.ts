import {
	achievementStrike,
	cosmeticItem,
	type HistoryFilter,
	type HistoryKind,
	type HistoryLine,
	masteryStrike,
	normalizeAdminContract,
	parseTradeGoods,
	parseTradeStacks,
	type RenownAdminConfig,
	SMISSMAS_CONTRACTS,
	serviceBadgeName,
	TRADE_BARS_ID,
	tradeStackWords,
	withGameServerContracts,
} from "@renown/game-data";

import { ACHIEVEMENT_COINS } from "../achievement-store";
import { BAR_LEDGER } from "../bar-store";
import { REWARD_GRANTS, XP_GRANTS } from "../birthday-records";
import {
	CLASS_CLEARS,
	classClearTitle,
	type StoredClassClear,
} from "../class-clear-store";
import { CONTRACT_PAYOUTS } from "../contract-payout-store";
import { whole } from "../lib/stored-values";
import { CLASS_MASTERY_RANKS } from "../mastery-store";
import { RECRUIT_PAYOUTS } from "../recruit-drive-model";
import { ROTATION_CLEARS } from "../rotation-clear-store";
import { SERVICE_BADGES } from "../service-store";
import { SMISSMAS_REWARD_LEDGER } from "../smissmas-store";
import { TRADE_HISTORY } from "../trading/trade-model";
import { barLineWords, boughtName } from "./bar-lines";
import { ACCOUNT_LEDGER } from "./ledger";
import { grantSource } from "./source-words";

// Every record a merc's account history is read from (#210). A change is
// kept in one place only, so each has one line: most have a record already,
// and the account ledger keeps the rest (ledger.ts).
//
// A trade (#202) is two of them: its bars are in the bar ledger, its items
// and heads in the trade history, with the other merc as the reason. A new
// source goes at the end: the page cursor counts them from the start.

/** A document of any source, read defensively. */
export type SourceDoc = Record<string, unknown> & { _id: string };

type LineWords = Omit<HistoryLine, "at" | "id">;

export interface HistorySource {
	collection: string;
	/** The field with the time of the change. */
	date: "announcedAt" | "at" | "createdAt" | "struckAt";
	/** Only ever adds to the account. */
	gains: boolean;
	kinds: readonly HistoryKind[];
	/** A document is mostly one line; a contract can give two items. A source
	 * whose documents go both ways answers only the way that is asked for. */
	lines(
		doc: SourceDoc,
		titles: ReadonlyMap<string, string>,
		way: HistoryFilter["way"]
	): LineWords[];
	/** Which of the merc's documents count, for what the address picks. */
	where(filter: HistoryFilter): Record<string, unknown>;
}

const words = (value: unknown): string =>
	typeof value === "string" ? value : "";

/** The signed amounts a direction asks for. */
function amounts(way: HistoryFilter["way"]): Record<string, unknown> {
	if (way === null) {
		return { amount: { $ne: 0 } };
	}
	return { amount: way === "gained" ? { $gt: 0 } : { $lt: 0 } };
}

const paidXp = () => ({ xp: { $gt: 0 } });

/** XP a game server was told to pay, listed when it was told. */
function payout(
	collection: string,
	source: string,
	reason: (doc: SourceDoc, titles: ReadonlyMap<string, string>) => string
): HistorySource {
	return {
		collection,
		date: "announcedAt",
		gains: true,
		kinds: ["xp"],
		lines: (doc, titles) => [xpLine(doc, reason(doc, titles), source)],
		where: paidXp,
	};
}

function xpLine(doc: SourceDoc, reason: string, source: string): LineWords {
	return { amount: whole(doc.xp), kind: "xp", name: "XP", reason, source };
}

function itemLine(
	name: string,
	reason: string,
	source: string,
	amount = 1
): LineWords {
	return { amount, kind: "items", name, reason, source };
}

/** What one trade gave and took, a line for each thing but the bars. */
function tradeLines(
	doc: SourceDoc,
	_titles: ReadonlyMap<string, string>,
	way: HistoryFilter["way"]
): LineWords[] {
	const reason = `Trade with ${words(doc.partnerName)}${doc.reversal === true ? " taken back" : ""}`;
	const side = (stacks: unknown, sign: -1 | 1) =>
		parseTradeStacks(stacks)
			.filter((stack) => parseTradeGoods(stack.itemId)?.kind !== "bars")
			.map((stack) =>
				itemLine(
					// The amount says how many heads.
					tradeStackWords({ count: 1, itemId: stack.itemId }),
					reason,
					"Trades",
					sign * stack.count
				)
			);
	return [
		...(way === "spent" ? [] : side(doc.got, 1)),
		...(way === "gained" ? [] : side(doc.gave, -1)),
	];
}

/** A side of a trade that moved more than bars, which have no line here. */
const MOVED = { $elemMatch: { itemId: { $ne: TRADE_BARS_ID } } };

/** The trades with a line for the way asked for. One without a line would
 * still take a place on the page. */
function movedThings(way: HistoryFilter["way"]): Record<string, unknown> {
	if (way === null) {
		return { $or: [{ gave: MOVED }, { got: MOVED }] };
	}
	return { [way === "gained" ? "got" : "gave"]: MOVED };
}

export const HISTORY_SOURCES: readonly HistorySource[] = [
	{
		collection: ACCOUNT_LEDGER,
		date: "at",
		gains: false,
		kinds: ["xp", "items", "tokens"],
		lines: (doc) => [
			{
				amount: typeof doc.amount === "number" ? doc.amount : 0,
				kind: doc.kind === "items" || doc.kind === "tokens" ? doc.kind : "xp",
				name: words(doc.name),
				reason: words(doc.reason),
				source: words(doc.source),
			},
		],
		where: ({ kind, way }) => ({ ...amounts(way), ...(kind ? { kind } : {}) }),
	},
	{
		collection: BAR_LEDGER,
		date: "at",
		gains: false,
		kinds: ["bars"],
		lines: (doc) => {
			const amount = typeof doc.amount === "number" ? doc.amount : 0;
			return [
				{
					amount,
					kind: "bars",
					name: "Australium bars",
					...barLineWords(words(doc.key), words(doc.reason), amount),
				},
			];
		},
		where: ({ way }) => ({ ...amounts(way), applied: true }),
	},
	{
		// What the bars bought: the same entry, seen from the other side.
		collection: BAR_LEDGER,
		date: "at",
		gains: true,
		kinds: ["items"],
		lines: (doc) => [
			itemLine(boughtName(words(doc.key)), words(doc.reason), "Store"),
		],
		where: () => ({ applied: true, key: /^buy:/ }),
	},
	{
		// XP from the site counts in the level at once, before a game server
		// takes it (site-xp.ts).
		collection: XP_GRANTS,
		date: "createdAt",
		gains: true,
		kinds: ["xp"],
		lines: (doc) => {
			const source = grantSource(words(doc.source));
			return [xpLine(doc, words(doc.label) || source, source)];
		},
		where: paidXp,
	},
	{
		collection: RECRUIT_PAYOUTS,
		date: "struckAt",
		gains: true,
		kinds: ["xp"],
		lines: (doc) => [xpLine(doc, "Recruit Drive finished", "Recruit Drive")],
		where: paidXp,
	},
	payout(CONTRACT_PAYOUTS, "Contracts", (doc, titles) => {
		const title = words(doc.title) || titles.get(words(doc.contractId));
		return title ? `Contract: ${title}` : "Contract done";
	}),
	payout(
		ROTATION_CLEARS,
		"Contracts",
		(doc) => words(doc.title) || "Mission in rotation cleared"
	),
	payout(CLASS_CLEARS, "Class clears", (doc) =>
		classClearTitle([
			doc as unknown as Pick<
				StoredClassClear,
				"classId" | "kind" | "missionId"
			>,
		])
	),
	payout(ACHIEVEMENT_COINS, "Achievements", (doc) => {
		const coin = achievementStrike(words(doc.achievementId), Number(doc.tier));
		return coin ? `${coin.name}, ${coin.label} coin` : "Achievement coin";
	}),
	payout(
		CLASS_MASTERY_RANKS,
		"Class mastery",
		(doc) =>
			masteryStrike(`${words(doc.classId)}:${whole(doc.rank)}`)?.name ??
			"Class mastery rank"
	),
	payout(SERVICE_BADGES, "Service badges", (doc) =>
		serviceBadgeName(whole(doc.years))
	),
	{
		collection: REWARD_GRANTS,
		date: "at",
		gains: true,
		kinds: ["items"],
		lines: (doc) => {
			const label = words(doc.label);
			const name = cosmeticItem(words(doc.itemId))?.name ?? label;
			const source = grantSource(words(doc.source));
			return [
				itemLine(name || "Reward", source, source, whole(doc.amount) || 1),
			];
		},
		// Bars of a grant are in the bar ledger.
		where: () => ({ kind: { $ne: "bars" } }),
	},
	{
		collection: SMISSMAS_REWARD_LEDGER,
		date: "struckAt",
		gains: true,
		kinds: ["items"],
		lines: (doc, titles) => {
			const title = titles.get(words(doc.contractId));
			const items: unknown[] = Array.isArray(doc.items) ? doc.items : [];
			return items.map((id) =>
				itemLine(
					cosmeticItem(words(id))?.name ?? words(id),
					title ? `Contract: ${title}` : "Smissmas contract",
					"Contracts"
				)
			);
		},
		where: () => ({}),
	},
	{
		// What a trade moved. Its bars are in the bar ledger.
		collection: TRADE_HISTORY,
		date: "at",
		gains: false,
		kinds: ["items"],
		lines: tradeLines,
		where: ({ way }) => movedThings(way),
	},
];

/** The names of the contracts, for payouts that keep only the id. */
export function contractTitles(
	config: Pick<RenownAdminConfig, "contracts">
): Map<string, string> {
	const titles = new Map(
		SMISSMAS_CONTRACTS.map((contract) => [contract.id, contract.title])
	);
	for (const entry of withGameServerContracts(config.contracts)) {
		if (entry.id) {
			const contract = normalizeAdminContract(entry);
			titles.set(contract.id, contract.reward.title || contract.title);
		}
	}
	return titles;
}
