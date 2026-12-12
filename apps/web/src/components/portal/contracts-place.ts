// Where you stand on Contracts: one of its tabs, like the Mann Co. Store's
// (store-place.ts). The tab is the address's hash, so every old link still
// lands where it pointed:
//
//   ConTracker   /contracts, #daily-orders, #weekly-operations,
//                #community-goal: the community goal's card and its fight,
//                the ConTracker and the contracts drawer
//   Daily duty   #daily-duty: the time card and its streak rewards
//   Missions     #missions: every mission's contract sheet
//   Mastery      #mastery: class and weapon mastery
//   Season       #season: the season's long contracts

export type ContractsTab =
	| "contracker"
	| "duty"
	| "missions"
	| "mastery"
	| "season";

/** The tabs, in the order they stand. */
export const CONTRACTS_TABS: readonly ContractsTab[] = [
	"contracker",
	"duty",
	"missions",
	"mastery",
	"season",
];

export const CONTRACTS_TAB_LABELS: Readonly<Record<ContractsTab, string>> = {
	contracker: "ConTracker",
	duty: "Daily duty",
	mastery: "Mastery",
	missions: "Missions",
	season: "Season",
};

/** Each tab's own hash; the ConTracker is the bare address. */
const HASH_OF: Readonly<Record<ContractsTab, string>> = {
	contracker: "",
	duty: "#daily-duty",
	mastery: "#mastery",
	missions: "#missions",
	season: "#season",
};

/** Hashes that point inside a tab rather than at it. */
const ALIASES: Readonly<Record<string, ContractsTab>> = {
	"#community-goal": "contracker",
	"#contracker": "contracker",
	"#daily-orders": "contracker",
	"#duty": "duty",
	"#weekly-operations": "contracker",
};

export function contractsTabOfHash(hash: string): ContractsTab {
	const key = hash.toLowerCase();
	const own = CONTRACTS_TABS.find(
		(tab) => tab !== "contracker" && HASH_OF[tab] === key
	);
	return own ?? ALIASES[key] ?? "contracker";
}

export function contractsHashOf(tab: ContractsTab): string {
	return HASH_OF[tab];
}
