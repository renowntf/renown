// Where you stand on Contracts: one of its tabs, like the Mann Co. Store's
// (store-place.ts). The tab is the address's hash, so every old link still
// lands where it pointed:
//
//   ConTracker   /contracts, #community-goal: the community goal's card
//                and its fight, and the ConTracker
//   Drawer       #drawer, #daily-orders, #weekly-operations: the contracts
//                drawer, today's orders and the week's operations
//   Daily duty   #daily-duty: the time card and its streak rewards
//   Missions     #missions: every mission's contract sheet
//   Mastery      #mastery: class and weapon mastery
//   Season       #season: the season's long contracts

export type ContractsTab =
	| "contracker"
	| "drawer"
	| "duty"
	| "missions"
	| "mastery"
	| "season";

/** The tabs, in the order they stand. */
export const CONTRACTS_TABS: readonly ContractsTab[] = [
	"contracker",
	"drawer",
	"duty",
	"missions",
	"mastery",
	"season",
];

export const CONTRACTS_TAB_LABELS: Readonly<Record<ContractsTab, string>> = {
	contracker: "ConTracker",
	drawer: "Drawer",
	duty: "Daily duty",
	mastery: "Mastery",
	missions: "Missions",
	season: "Season",
};

/** Each tab's own hash; the ConTracker is the bare address. */
const HASH_OF: Readonly<Record<ContractsTab, string>> = {
	contracker: "",
	drawer: "#drawer",
	duty: "#daily-duty",
	mastery: "#mastery",
	missions: "#missions",
	season: "#season",
};

/** Hashes that point inside a tab rather than at it. */
const ALIASES: Readonly<Record<string, ContractsTab>> = {
	"#community-goal": "contracker",
	"#contracker": "contracker",
	"#contracts-drawer": "drawer",
	"#daily-orders": "drawer",
	"#duty": "duty",
	"#weekly-operations": "drawer",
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
