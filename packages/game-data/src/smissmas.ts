// Smissmas: the winter dress of a season. While a season wears the "winter"
// theme (SeasonConfig.theme, see index.ts: the December "Smissmas" season of
// the monthly schedule, and 1 December to 7 January on TF2's calendar), the
// site snows, the robots wear the B.M.O.C. and carry Festive weapons, and
// these contracts join the season board.
//
// The money rule holds here as everywhere: a Smissmas reward is earned by
// playing and only by playing. Nothing on this page is sold and nothing
// changes how a merc fights: titles, a name paint, a banner, a profile frame,
// medals and stamps for the Collector's Book, and the season's hat. The hat
// is TF2's own B.M.O.C., so it above all is earned and never sold.
//
// The contracts count stats the game already reports (robots, credits,
// healing...), so the plugin tracks them like any season contract.
//
// This file imports only types, so index.ts can build on it.

import type {
	ContractReward,
	SeasonContractDefinition,
} from "./contract-types";
import type { StatKey } from "./player-stats";
import type { SeasonalThemeId } from "./seasonal-themes";

/**
 * The event's name, as the monthly season schedule names December's season
 * ("Season 4 · Smissmas 2026"). A season not named for it shows "Season N ·
 * Smissmas" while the theme is on (seasonDisplayLabel).
 */
export const SMISSMAS_SEASON_NAME = "Smissmas";

export const SMISSMAS_TAGLINE =
	"Gray Mann has the Foundry working through Smissmas, and every robot on the line got a hat.";

/** TF2's Santa hat, the one the robots wear on the site while it snows. */
export const SMISSMAS_ROBOT_HAT = "B.M.O.C.";

/**
 * The year this Smissmas is dated with. The season's hat carries it, so next
 * December's hat is a new item ("Santa Hat 2027") and this one cannot be
 * earned again. Next Smissmas: change this one number.
 */
export const SMISSMAS_YEAR = 2026;

/**
 * The season's hat: the same Santa hat the robots got, as an item a merc
 * owns and wears. One catalog item (kind "hat", every class, Genuine like
 * every event reward), paid once by the "Stocking stuffers" contract or by
 * season level 10 of the Smissmas pass, whichever comes first.
 *
 * For the API and the plugin: `defindex` and `model` are TF2's own B.M.O.C.
 * (item 666; %s in the model is the class name), so the server equips the
 * real wearable on a merc who has this item in the hat slot.
 */
export const SANTA_HAT = {
	classes: [] as readonly string[],
	defindex: 666,
	id: `smissmas-hat-santa-${SMISSMAS_YEAR}`,
	image: "/assets/renown/cosmetics/festive/bmoc.webp",
	label: `Santa Hat ${SMISSMAS_YEAR}`,
	model: "models/player/items/all_class/xms_santa_hat_%s.mdl",
	passLevel: 10,
	tf2Name: SMISSMAS_ROBOT_HAT,
	year: SMISSMAS_YEAR,
} as const;

/**
 * The Festive weapon a robot of each class carries on the site while it
 * snows: TF2's string-light version of the class's stock weapon. Decoration
 * only; the robots fight with what their mission gives them.
 */
export const SMISSMAS_FESTIVE_WEAPONS: Readonly<Record<string, string>> = {
	demoman: "Festive Grenade Launcher",
	engineer: "Festive Wrench",
	heavy: "Festive Minigun",
	medic: "Festive Medi Gun",
	pyro: "Festive Flame Thrower",
	scout: "Festive Scattergun",
	sniper: "Festive Sniper Rifle",
	soldier: "Festive Rocket Launcher",
	spy: "Festive Knife",
};

/** The Festive weapon for a robot's class, or null (the Tank, unknown). */
export function festiveWeaponOf(className: string | null): string | null {
	return className
		? (SMISSMAS_FESTIVE_WEAPONS[className.toLowerCase()] ?? null)
		: null;
}

/** The theme that brings the Smissmas contracts and rewards. */
export const SMISSMAS_THEME: SeasonalThemeId = "winter";

/** Every Smissmas contract id starts with this. */
export const SMISSMAS_CONTRACT_PREFIX = "smissmas-";

/** The picture on a Smissmas medal and its stamp. */
export type SmissmasEmblem =
	| "bell"
	| "candy-cane"
	| "coal"
	| "fire"
	| "hat"
	| "present"
	| "snowflake"
	| "star"
	| "stocking"
	| "tree";

export type SmissmasRewardKind =
	| "banner"
	| "frame"
	| "hat"
	| "paint"
	| "stamp"
	| "title";

export interface SmissmasReward {
	/** For a paint: the colours in the can, first one on top. */
	colors?: readonly string[];
	/** The contract that pays it. */
	contractId: string;
	/** What it is, one line. */
	detail: string;
	id: string;
	/** For a hat: its picture in public/ (TF2's backpack icon). */
	image?: string;
	kind: SmissmasRewardKind;
	label: string;
}

interface SmissmasContractSpec {
	badge: string;
	emblem: SmissmasEmblem;
	/** A line in the voice of the event. */
	flavor: string;
	goal: number;
	id: string;
	/** Besides its medal and stamp. */
	pays?: Omit<SmissmasReward, "contractId">;
	statKey: StatKey;
	title: string;
}

const SPECS: readonly SmissmasContractSpec[] = [
	{
		badge: "Naughty list",
		emblem: "coal",
		flavor:
			"Every robot on the line is on the Naughty List. Deliver the coal personally.",
		goal: 1225,
		id: "smissmas-naughty-list",
		pays: {
			detail: "A title for your name plate. Proof you did the delivering.",
			id: "smissmas-title-naughty-list",
			kind: "title",
			label: "Naughty List",
		},
		statKey: "robotsKilled",
		title: "Making a list",
	},
	{
		badge: "Nice list",
		emblem: "stocking",
		flavor:
			"Somebody has to be on the other list. Pick your teammates up off the snow.",
		goal: 24,
		id: "smissmas-nice-list",
		pays: {
			detail:
				"A title for your name plate, for the merc who never left anyone behind.",
			id: "smissmas-title-nice-list",
			kind: "title",
			label: "Nice List",
		},
		statKey: "revives",
		title: "Checking it twice",
	},
	{
		badge: "Gift wrapper",
		emblem: "present",
		flavor:
			"Gray Mann's money, wrapped in Mann Co. paper. It is the thought that counts.",
		goal: 2512,
		id: "smissmas-gift-wrapped",
		pays: {
			colors: ["#b8383b", "#4c6b22"],
			detail: "A RED and green name paint for your profile and the live board.",
			id: "smissmas-paint-spirit",
			kind: "paint",
			label: "Smissmas Spirit",
		},
		statKey: "creditsCollected",
		title: "Gift-wrapped",
	},
	{
		badge: "Fireside medic",
		emblem: "fire",
		flavor: "Keep the team warm. The robots brought the cold.",
		goal: 25_000,
		id: "smissmas-fireside",
		statKey: "healing",
		title: "By the fire",
	},
	{
		badge: "Stocking stuffer",
		emblem: "hat",
		flavor: "The giants wear the biggest hats. They also fall the hardest.",
		goal: 25,
		id: "smissmas-stocking-stuffers",
		pays: {
			detail: `The same Santa hat the robots got, dated ${SMISSMAS_YEAR}. Yours to wear on your avatar.`,
			id: SANTA_HAT.id,
			image: SANTA_HAT.image,
			kind: "hat",
			label: SANTA_HAT.label,
		},
		statKey: "giantsKilled",
		title: "Stocking stuffers",
	},
	{
		badge: "Sleigh wrecker",
		emblem: "bell",
		flavor: "Gray Mann's sleigh has treads and a bomb in the back. Stop it.",
		goal: 3,
		id: "smissmas-sleigh-wreck",
		statKey: "tanksDestroyed",
		title: "Sleigh wreck",
	},
	{
		badge: "Silent night",
		emblem: "star",
		flavor:
			"A Sentry Buster that never goes off makes for a very silent night.",
		goal: 12,
		id: "smissmas-silent-night",
		statKey: "sentryBustersDestroyed",
		title: "Silent night",
	},
	{
		badge: "Return to sender",
		emblem: "candy-cane",
		flavor: "One package nobody ordered. Send it back to the robot spawn.",
		goal: 12,
		id: "smissmas-return-to-sender",
		statKey: "bombResets",
		title: "Return to sender",
	},
	{
		badge: "Twelve waves",
		emblem: "tree",
		flavor:
			"On the twelfth wave of Smissmas, the robots gave to me: scrap metal.",
		goal: 12,
		id: "smissmas-twelve-waves",
		pays: {
			detail:
				"A profile banner: the Foundry under a foot of snow, lights on the gantry.",
			id: "smissmas-banner-snowed-in",
			kind: "banner",
			label: "Snowed-in Foundry",
		},
		statKey: "wavesCleared",
		title: "Twelve waves of Smissmas",
	},
	{
		badge: "Home for Smissmas",
		emblem: "snowflake",
		flavor: "Finish the job and get home before the snow closes the roads.",
		goal: 5,
		id: "smissmas-home-for-smissmas",
		pays: {
			detail: "A profile frame strung with RED, green and gold lights.",
			id: "smissmas-frame-string-lights",
			kind: "frame",
			label: "String Lights",
		},
		statKey: "missionsCompleted",
		title: "Home for Smissmas",
	},
];

function rewardOf(spec: SmissmasContractSpec): ContractReward {
	return {
		badge: spec.badge,
		// Never XP or tokens: a holiday contract does not make anyone stronger.
		bonusXp: 0,
		cosmetic: spec.pays && spec.pays.kind !== "title" ? spec.pays.id : "",
		title: spec.pays?.kind === "title" ? spec.pays.label : "",
	};
}

/** The Smissmas season contracts, in board order. */
export const SMISSMAS_CONTRACTS: readonly SeasonContractDefinition[] =
	SPECS.map((spec, index) => ({
		badge: spec.badge,
		cadence: "season" as const,
		description: spec.flavor,
		goal: spec.goal,
		holiday: "smissmas" as const,
		id: spec.id,
		mapId: "any",
		mode: index % 2 === 0 ? ("rift" as const) : ("expedition" as const),
		progress: 0,
		reward: rewardOf(spec),
		season: "season-0",
		statKey: spec.statKey,
		title: spec.title,
	}));

/** The picture of each Smissmas contract's medal and stamp, by contract id. */
export const SMISSMAS_EMBLEMS: Readonly<Record<string, SmissmasEmblem>> =
	Object.fromEntries(SPECS.map((spec) => [spec.id, spec.emblem]));

/** The badges the Smissmas contracts pay, lower case, for the medal art. */
export const SMISSMAS_BADGES: Readonly<Record<string, SmissmasEmblem>> =
	Object.fromEntries(
		SPECS.map((spec) => [spec.badge.toLowerCase(), spec.emblem])
	);

/**
 * Everything Smissmas pays. Each contract pays its medal and a Smissmas
 * stamp for the Collector's Book; six of them pay something more.
 */
export const SMISSMAS_REWARDS: readonly SmissmasReward[] = [
	...SPECS.flatMap((spec) =>
		spec.pays ? [{ ...spec.pays, contractId: spec.id }] : []
	),
	...SPECS.map((spec) => ({
		contractId: spec.id,
		detail: `A Smissmas stamp for the Collector's Book, cancelled the day "${spec.title}" is done.`,
		id: `smissmas-stamp-${spec.id.slice(SMISSMAS_CONTRACT_PREFIX.length)}`,
		kind: "stamp" as const,
		label: `${spec.badge} stamp`,
	})),
];

/** True for a contract that belongs to Smissmas. */
export function isSmissmasContract(
	contract: Pick<SeasonContractDefinition, "id"> & { holiday?: string }
): boolean {
	return (
		contract.holiday === "smissmas" ||
		contract.id.startsWith(SMISSMAS_CONTRACT_PREFIX)
	);
}

/**
 * The season board with the holiday's contracts added while its theme is on.
 * A contract Admin already lists under the same id keeps Admin's version.
 */
export function withHolidayContracts(
	contracts: readonly SeasonContractDefinition[],
	theme: SeasonalThemeId,
	seasonId: string
): readonly SeasonContractDefinition[] {
	if (theme !== SMISSMAS_THEME) {
		return contracts;
	}
	const listed = new Set(contracts.map((contract) => contract.id));
	return [
		...contracts,
		...SMISSMAS_CONTRACTS.filter((contract) => !listed.has(contract.id)).map(
			(contract) => ({ ...contract, season: seasonId })
		),
	];
}
