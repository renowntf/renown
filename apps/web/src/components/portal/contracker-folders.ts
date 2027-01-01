// The ConTracker's folders (contracker-nest.tsx). TF2's contract map is not
// one screen: ".\root" holds folders, a folder opens a map of contracts, and
// folders on that map open deeper ones (".\root\mercenary_park\offense").
// Here the same tree is built from what Renown really posts: today's orders,
// the season's contracts filed by what they count, the event's contracts
// while it runs, the nine classes with their five ranks, and every mission
// filed by where its map comes from and by map. Where the folders and nodes
// of one screen sit: contracker-nest-layout.ts. No markup.

import {
	CLASS_MASTERY,
	type ClassMasteryDefinition,
	type ClassMasteryProgress,
	findMapById,
	isSmissmasContract,
	MASTERY_RANKS,
	masteryContractId,
	masteryOpenIndex,
	masteryStepsOf,
	type PortalSnapshot,
} from "@renown/game-data";

import {
	DIFFICULTY_LABELS,
	objectiveLine,
	playerFacing,
	rewardLine,
} from "../playlist-data";
import { artIcon, contractIcon } from "./contracker-map";
import {
	type ContractPrize,
	contractPrizes,
	xpPrizes,
} from "./contract-prizes";
import {
	clearObjective,
	DIFFICULTY_ORDER,
	missionContractOf,
} from "./contracts-view-model";

/** A contract inside a folder: what its node and its card show. */
export interface NestContract {
	done: boolean;
	goal: number;
	icon: string;
	id: string;
	/** What kind of contract it is, on the card's first band. */
	kind: string;
	/** Under its node: the title, without the map its folder is named after. */
	label: string;
	/** A later rank: it opens when the one before it is done. */
	locked: boolean;
	/** What it pays, in words. Empty when nothing is known to pay for it. */
	pay: string;
	/** What it pays, thing by thing, for the card's item tiles. */
	prizes: readonly ContractPrize[];
	/** Never above the goal. */
	progress: number;
	task: string;
	title: string;
	where: string | null;
}

export interface Folder {
	contracts: readonly NestContract[];
	folders: readonly Folder[];
	/** As the game writes it in the path: lower case, no spaces. */
	name: string;
	/** Today's orders: their own map is the screen (contracker-screen.tsx),
	 * so the folder only carries how many are posted and done. */
	posted?: { done: number; total: number };
}

const ORDERS = "orders";

/** The folder the device opens on: ".\root", every folder at a glance. */
export const HOME_PATH: readonly string[] = [];

/** Today's orders: their own map, one folder under the root. */
export const ORDERS_PATH: readonly string[] = [ORDERS];

/** The most contracts one screen holds before they are filed deeper, and
 * the most folders. */
const SCREEN_MAX = 12;
const SHELF_MAX = 9;

/** A name as the game writes a folder's: "Area 52" is "area_52". */
export function folderName(label: string): string {
	return label
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "_")
		.replace(/^_+|_+$/g, "");
}

/** The path the game writes over its map: ".\root\season_1\offense". */
export function pathText(path: readonly string[]): string {
	return [".", "root", ...path].join("\\");
}

/** The path where there is no room for all of it (a phone): its last two
 * folders, under ".." for the ones above. */
export function shortPath(path: readonly string[]): string {
	return path.length > 2
		? ["..", ...path.slice(-2)].join("\\")
		: pathText(path);
}

/** The folder a path leads to, or null when the tree has no such folder. */
export function folderAt(root: Folder, path: readonly string[]): Folder | null {
	let here: Folder | undefined = root;
	for (const name of path) {
		here = here.folders.find((folder) => folder.name === name);
		if (!here) {
			return null;
		}
	}
	return here;
}

export interface FolderCount {
	/** Everything inside still to finish, later ranks that are not open yet
	 * included: a class folder of five ranks with none done holds 5. */
	available: number;
	completed: number;
	/** Of the available ones, the later ranks that open one after another. */
	locked: number;
	total: number;
}

/** What a folder holds, with everything filed under it. */
export function folderCount(folder: Folder): FolderCount {
	const count: FolderCount = folder.posted
		? {
				available: folder.posted.total - folder.posted.done,
				completed: folder.posted.done,
				locked: 0,
				total: folder.posted.total,
			}
		: { available: 0, completed: 0, locked: 0, total: 0 };
	for (const contract of folder.contracts) {
		count.total += 1;
		if (contract.done) {
			count.completed += 1;
		} else {
			count.available += 1;
			if (contract.locked) {
				count.locked += 1;
			}
		}
	}
	for (const inner of folder.folders) {
		const more = folderCount(inner);
		count.available += more.available;
		count.completed += more.completed;
		count.locked += more.locked;
		count.total += more.total;
	}
	return count;
}

/** The contract a folder's screen shows as picked: the one picked, else the
 * first still open, else the first. Null on a screen of folders only. */
export function nestPick(
	folder: Folder,
	pickedId: string | null
): NestContract | null {
	return (
		folder.contracts.find((contract) => contract.id === pickedId) ??
		folder.contracts.find((contract) => !(contract.done || contract.locked)) ??
		folder.contracts[0] ??
		null
	);
}

type SeasonContract = PortalSnapshot["seasonContracts"][number];
type Mission = PortalSnapshot["missionCatalog"][number];

function seasonNode(
	contract: SeasonContract,
	authenticated: boolean,
	kind: string
): NestContract {
	const map = findMapById(contract.mapId);
	return {
		done: authenticated && contract.progress >= contract.goal,
		goal: contract.goal,
		icon: contractIcon(contract.statKey),
		id: contract.id,
		kind,
		label: contract.title,
		locked: false,
		pay: rewardLine(contract),
		prizes: contractPrizes(contract),
		progress: authenticated ? Math.min(contract.progress, contract.goal) : 0,
		task: objectiveLine(contract),
		title: contract.title,
		where: map ? map.label : null,
	};
}

/** The season's folders, by what a contract counts. A contract that counts
 * the run itself (waves, missions) stays on the season's own map. */
const SEASON_FILES: readonly { keys: readonly string[]; name: string }[] = [
	{
		keys: [
			"backstabs",
			"bossDamage",
			"buildingsDestroyed",
			"damage",
			"giantsKilled",
			"headshots",
			"kills",
			"robotsKilled",
			"tanksDestroyed",
		],
		name: "offense",
	},
	{
		keys: ["assists", "creditsCollected", "healing", "revives"],
		name: "support",
	},
	{
		keys: [
			"bombResets",
			"buildingsBuilt",
			"damageTaken",
			"sentryBustersDestroyed",
		],
		name: "defense",
	},
];

function seasonFolder(
	snapshot: PortalSnapshot,
	authenticated: boolean
): Folder {
	const contracts = snapshot.seasonContracts.filter(
		(contract) => !isSmissmasContract(contract)
	);
	const filed = new Set(SEASON_FILES.flatMap((file) => file.keys));
	const node = (contract: SeasonContract) =>
		seasonNode(contract, authenticated, "Season contract");
	return {
		contracts: contracts
			.filter((contract) => !filed.has(contract.statKey))
			.map(node),
		folders: SEASON_FILES.map((file) => ({
			contracts: contracts
				.filter((contract) => file.keys.includes(contract.statKey))
				.map(node),
			folders: [],
			name: file.name,
		})).filter((folder) => folder.contracts.length > 0),
		name: folderName(snapshot.season.id) || "season",
	};
}

/** The game's ConTracker icon each class's ranks wear: its emblem where the
 * game's files have one, else what it brings to the fight. */
const CLASS_ICONS: Readonly<Record<string, string>> = {
	demoman: "icon-sticky-launcher",
	engineer: "icon-engineer",
	heavy: "icon-heavy",
	medic: "icon-medic",
	pyro: "icon-flamethrower",
	scout: "icon-scout",
	sniper: "icon-sniperscope",
	soldier: "icon-rocket",
	spy: "icon-sentry",
};

function classFolder(
	definition: ClassMasteryDefinition,
	standing: ClassMasteryProgress
): Folder {
	// Ranks go in order: a rank above the lowest one not done waits behind
	// a padlock until the rank before it is done.
	const states = masteryStepsOf(definition, standing);
	const open = masteryOpenIndex(states);
	return {
		contracts: definition.steps.map((step, index): NestContract => {
			const rank = MASTERY_RANKS[index];
			const done = states[index]?.done ?? false;
			const title = rank
				? `${definition.label} ${rank.title}`
				: definition.label;
			const progress = done
				? step.goal
				: Math.min(states[index]?.progress ?? 0, step.goal);
			// Rank V pays the final reward on top of its XP.
			const reward =
				index === MASTERY_RANKS.length - 1
					? `, ${definition.label} Master title and nameplate`
					: "";
			return {
				done,
				goal: step.goal,
				icon: artIcon(CLASS_ICONS[definition.id] ?? "icon-maps"),
				id: masteryContractId(definition.id, index + 1),
				kind: rank
					? `${definition.label} mastery ${rank.numeral}`
					: `${definition.label} mastery`,
				label: title,
				locked: !done && open >= 0 && index > open,
				pay: rank ? `+${rank.xp.toLocaleString("en-US")} XP${reward}` : "",
				prizes: xpPrizes(rank?.xp ?? 0),
				progress,
				task: step.task,
				title,
				where: null,
			};
		}),
		folders: [],
		name: definition.id,
	};
}

/** Easiest first; a difficulty the list does not know goes last. */
function difficultyRank(difficulty: string): number {
	const rank = (DIFFICULTY_ORDER as readonly string[]).indexOf(difficulty);
	return rank < 0 ? DIFFICULTY_ORDER.length : rank;
}

function missionNode(
	mission: Mission,
	snapshot: PortalSnapshot,
	authenticated: boolean,
	mapLabel: string
): NestContract {
	// The same contract the mission list under the device counts
	// (contracts-view-missions.tsx).
	const contract = missionContractOf(snapshot.missionContracts, mission.id);
	const goal = contract?.goal ?? mission.waves;
	const progress = authenticated ? Math.min(contract?.progress ?? 0, goal) : 0;
	return {
		done: authenticated && progress >= goal,
		goal,
		icon: contractIcon(contract?.statKey ?? "missionsCompleted"),
		id: mission.id,
		kind: `${DIFFICULTY_LABELS[mission.difficulty] ?? mission.difficulty} mission`,
		// "Area 52 Advanced 2" in the folder area_52 is "Advanced 2".
		label: mission.name.startsWith(`${mapLabel} `)
			? mission.name.slice(mapLabel.length + 1)
			: mission.name,
		locked: false,
		pay: contract ? rewardLine(contract) : "",
		prizes: contract ? contractPrizes(contract) : [],
		progress,
		// A plain clear says what to do, not the mission's name again, as the
		// mission's own sheet does (contracts-view-mission-sheet.tsx).
		task:
			contract && contract.statKey !== "missionsCompleted"
				? playerFacing(contract.description)
				: clearObjective(mission.waves),
		title: mission.name,
		where: `${mapLabel}, ${mission.waves} waves`,
	};
}

/** One map's missions, easiest first. A map with more than a screen of them
 * files them by difficulty. */
function mapFolder(
	mapId: string,
	missions: readonly Mission[],
	snapshot: PortalSnapshot,
	authenticated: boolean
): Folder {
	const map = findMapById(mapId);
	const label = map ? map.label : mapId;
	const sorted = [...missions].sort(
		(a, b) => difficultyRank(a.difficulty) - difficultyRank(b.difficulty)
	);
	const node = (mission: Mission) =>
		missionNode(mission, snapshot, authenticated, label);
	const name = folderName(label);
	if (sorted.length <= SCREEN_MAX) {
		return { contracts: sorted.map(node), folders: [], name };
	}
	const levels = [...new Set(sorted.map((mission) => mission.difficulty))];
	return {
		contracts: [],
		folders: levels.map((level) => ({
			contracts: sorted
				.filter((mission) => mission.difficulty === level)
				.map(node),
			folders: [],
			name: folderName(level),
		})),
		name,
	};
}

/** A shelf of folders. More than a screen of them are filed by name, nine
 * to a folder named for its first and last letters ("a_d"). */
function shelf(name: string, folders: readonly Folder[]): Folder {
	if (folders.length <= SHELF_MAX) {
		return { contracts: [], folders, name };
	}
	const sorted = [...folders].sort((a, b) => a.name.localeCompare(b.name));
	const files: Folder[] = [];
	for (let at = 0; at < sorted.length; at += SHELF_MAX) {
		const held = sorted.slice(at, at + SHELF_MAX);
		const letters = `${held[0]?.name[0]}_${held.at(-1)?.name[0]}`;
		const taken = files.some((file) => file.name === letters);
		files.push({
			contracts: [],
			folders: held,
			name: taken ? `${letters}_${files.length + 1}` : letters,
		});
	}
	return { contracts: [], folders: files, name };
}

function missionsFolder(
	snapshot: PortalSnapshot,
	authenticated: boolean
): Folder {
	const byMap = new Map<string, Mission[]>();
	for (const mission of snapshot.missionCatalog) {
		byMap.set(mission.mapId, [...(byMap.get(mission.mapId) ?? []), mission]);
	}
	const maps = [...byMap].map(([mapId, missions]) => ({
		folder: mapFolder(mapId, missions, snapshot, authenticated),
		workshop: findMapById(mapId)?.source === "workshop",
	}));
	const from = (name: string, workshop: boolean): Folder =>
		shelf(
			name,
			maps
				.filter((entry) => entry.workshop === workshop)
				.map((entry) => entry.folder)
		);
	return {
		contracts: [],
		folders: [from("official", false), from("workshop", true)].filter(
			(folder) => folder.folders.length > 0
		),
		name: "missions",
	};
}

/** Everything the ConTracker files, from the root down. A folder with
 * nothing in it is left out, as the game leaves out an event that is over. */
export function folderTree(
	snapshot: PortalSnapshot,
	authenticated: boolean,
	posted: { done: number; total: number }
): Folder {
	const standing = (definition: ClassMasteryDefinition) =>
		(authenticated ? snapshot.classMastery?.[definition.id] : null) ?? {
			progress: 0,
			rank: 0,
		};
	const folders: Folder[] = [
		{ contracts: [], folders: [], name: ORDERS, posted },
		seasonFolder(snapshot, authenticated),
		{
			contracts: snapshot.seasonContracts
				.filter(isSmissmasContract)
				.map((contract) =>
					seasonNode(contract, authenticated, "Smissmas contract")
				),
			folders: [],
			name: "smissmas",
		},
		{
			contracts: [],
			folders: CLASS_MASTERY.map((definition) =>
				classFolder(definition, standing(definition))
			),
			name: "classes",
		},
		missionsFolder(snapshot, authenticated),
	];
	return {
		contracts: [],
		folders: folders.filter(
			(folder) => folder.posted || folderCount(folder).total > 0
		),
		name: "root",
	};
}
