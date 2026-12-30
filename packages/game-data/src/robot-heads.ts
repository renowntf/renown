// Robot heads: a robot sometimes pops its head when it is destroyed, the way
// TF2's robots already throw a head gib. A merc picks it up by walking over
// it, like credits, and every merc gets their own copy, so nobody steals a
// head from a squadmate (HEAD_PICKUP_SECONDS). Heads ride in the merc's sack
// for the run and are counted on the debrief; when the run ends with the merc
// still in it, the sack goes into the backpack. Each kind of head
// has a cap: heads past it are melted down for Australium bars, so no
// pick-up is wasted.
// A merc who leaves a run early banks the sack as they go.
//
// A head kind is one robot in the Collector's Book (its robot log id): a
// Giant Rapid Fire Soldier's head is not a Giant Soldier's, and a Crit
// Soldier's is not a Soldier's. A Workshop robot not in the Book is its own
// kind by name and size. A robot only Attack on Teufort has is in the Book
// too, but keeps an id by name and size. Tanks have no head.
//
// A charged robot (Overcharged, Australium, Cursed) drops its head more
// often: it gets a second roll, by its charge class (headDropChance).
//
// The game server rolls the drops and counts the sack; the API keeps the
// heads in the backpack.
// Heads are earned in play only and are never sold (money rule).

import { AOT_ONLY_ROBOTS } from "./aot-robots";
import {
	MVM_ROBOTS,
	type MvmRobotDefinition,
	type MvmRobotKind,
	robotById,
} from "./mvm-robots";
import { ROBOT_CHARGE_CLASSES, type RobotChargeClass } from "./robot-charge";
import { ROBOT_ICON_STAND_INS, robotHeadStill } from "./robot-head-stills";
import { currentRobotId } from "./robot-log";

export const HEAD_SIZES = ["robot", "giant", "boss", "buster"] as const;
export type HeadSize = (typeof HEAD_SIZES)[number];

export interface HeadSizeRule {
	/** How many of one head kind the backpack holds. */
	cap: number;
	/** The chance, 0 to 1, that a destroyed robot of this size drops its head. */
	dropChance: number;
	label: string;
	/** Australium bars a head past the cap melts down for. */
	meltBars: number;
}

export const HEAD_SIZE_RULES: Readonly<Record<HeadSize, HeadSizeRule>> = {
	boss: { cap: 5, dropChance: 1, label: "Boss", meltBars: 9 },
	buster: { cap: 10, dropChance: 0.25, label: "Sentry Buster", meltBars: 2 },
	giant: { cap: 15, dropChance: 0.4, label: "Giant", meltBars: 3 },
	robot: { cap: 40, dropChance: 0.06, label: "Robot", meltBars: 1 },
};

/**
 * The chance, 0 to 1, that a destroyed robot drops its head. A charged robot
 * (robot-charge.ts) gets a second roll on top of its size's: an Overcharged
 * robot drops its head about 1 time in 4, an Australium one about 7 in 10,
 * a Cursed one always. The head is still the robot's own kind. In whole
 * thousandths, as the plugin rolls it.
 */
export function headDropChance(
	size: HeadSize,
	charge: RobotChargeClass = "stock"
): number {
	const first = HEAD_SIZE_RULES[size].dropChance;
	const second =
		(ROBOT_CHARGE_CLASSES.find((entry) => entry.id === charge)?.headChance ??
			0) / 100;
	return Math.round((first + (1 - first) * second) * 1000) / 1000;
}

/**
 * Seconds a dropped head lies on the ground before it fades. Every merc gets
 * their own copy of a dropped head: once a merc picks it up it is gone for
 * them only, and it stays for the others until each has theirs or this time
 * runs out.
 */
export const HEAD_PICKUP_SECONDS = 60;

/** Contract event the plugin sends when a merc picks up a head. */
export const HEAD_PICKUP_EVENT = "renown_head_collected";

export interface RobotHeadKind {
	/** The robot's class, to sort heads in the backpack. Null for none. */
	className: string | null;
	/** The robot's wave bar icon. */
	icon: string;
	/** The stock roster's robot id (`giant-rapid-fire-soldier`), or
	 * `<robot log id>:<size>` for any other robot: a Workshop one, or one
	 * only Attack on Teufort has (`chrysus:boss`). */
	id: string;
	/** The robot's name, as in the Book. */
	label: string;
	size: HeadSize;
}

/** The size of head a robot drops, or null for one with no head (a Tank). */
export function headSizeOf(kind: MvmRobotKind, icon: string): HeadSize | null {
	if (kind === "tank" || icon === "tank") {
		return null;
	}
	if (icon === "sentry_buster") {
		return "buster";
	}
	if (kind === "boss" || kind === "giant") {
		return kind;
	}
	return "robot";
}

const ROBOT_ID = "[a-z0-9][a-z0-9-]{0,46}";
const WORKSHOP_HEAD_PATTERN = new RegExp(
	`^(${ROBOT_ID}):(robot|giant|boss|buster)$`
);
const BOOK_ID_PATTERN = new RegExp(`^${ROBOT_ID}$`);

/**
 * The head id of a robot the game server saw: its robot log id
 * (robotGameId) and the size it dropped at. A head is one robot in the
 * Collector's Book: a giant the popfile left unnamed ("soldier" at giant
 * size) is the Book's `giant-soldier`. A robot not in the stock roster (a
 * Workshop robot, or one only Attack on Teufort has) is `<robot>:<size>`, so
 * its cap still follows its size.
 */
export function robotHeadId(logId: string, size: HeadSize): string {
	const robot = currentRobotId(logId);
	if (size !== "robot") {
		const giant = robotById(`giant-${robot}`);
		if (giant && headSizeOf(giant.kind, giant.icon)) {
			return giant.id;
		}
	}
	const book = robotById(robot);
	if (book && headSizeOf(book.kind, book.icon)) {
		return book.id;
	}
	return `${robot}:${size}`;
}

/**
 * The id a stored head goes by now. The plain Heavy's head was once kept as
 * `heavyweapons:<size>` (currentRobotId): that is the Heavy's head of that
 * size. Every other id is itself. Backpacks, sacks and trades read ids
 * through this, so an old stack and a new one are one stack.
 */
export function currentHeadId(id: string): string {
	const match = WORKSHOP_HEAD_PATTERN.exec(id);
	const robot = match?.[1] as string;
	return match && currentRobotId(robot) !== robot
		? robotHeadId(robot, match[2] as HeadSize)
		: id;
}

/** A head id's robot and size, or null for a malformed id or a Tank. */
export function parseRobotHeadId(
	value: unknown
): { robot: string; size: HeadSize } | null {
	if (typeof value !== "string") {
		return null;
	}
	const workshop = WORKSHOP_HEAD_PATTERN.exec(value);
	if (workshop) {
		return { robot: workshop[1] as string, size: workshop[2] as HeadSize };
	}
	if (!BOOK_ID_PATTERN.test(value)) {
		return null;
	}
	const book = robotById(value);
	const size = book ? headSizeOf(book.kind, book.icon) : null;
	return size ? { robot: value, size } : null;
}

const AOT_ONLY_BY_ID = new Map(
	AOT_ONLY_ROBOTS.map((robot) => [robot.id, robot])
);

/** The robot only Attack on Teufort has whose head this is (`chrysus:boss`),
 * by the Book. Undefined for any other head. */
function aotOnlyRobotOf(headId: string): MvmRobotDefinition | undefined {
	return AOT_ONLY_BY_ID.get(WORKSHOP_HEAD_PATTERN.exec(headId)?.[1] ?? "");
}

/**
 * The art of a head: a still of the robot's own head in its own cosmetics
 * (robot-head-stills.ts). The Book knows what each of its robots wears. A
 * Workshop robot's head is its id and size only, so it keeps TF2's icon of
 * its class rather than a head that is not its own.
 */
export function robotHeadArt(kind: Pick<RobotHeadKind, "icon" | "id">): string {
	const robot = robotById(kind.id) ?? aotOnlyRobotOf(kind.id);
	return robot
		? robotHeadStill(robot)
		: `/assets/renown/robots/${kind.icon}.png`;
}

const CLASS_ORDER = [
	"Scout",
	"Soldier",
	"Pyro",
	"Demoman",
	"Heavy",
	"Engineer",
	"Medic",
	"Sniper",
	"Spy",
];

/** Icons of the plain robots, for a Workshop head's art by its class. */
const CLASS_ICONS: Readonly<Record<string, string>> = {
	demo: "demo",
	demoman: "demo",
	engineer: "engineer",
	engy: "engineer",
	heavy: "heavy",
	medic: "medic",
	pyro: "pyro",
	scout: "scout",
	sniper: "sniper",
	soldier: "soldier",
	spy: "spy",
};

function buildHeadKinds(): readonly RobotHeadKind[] {
	const kinds: RobotHeadKind[] = [];
	for (const robot of MVM_ROBOTS) {
		const size = headSizeOf(robot.kind, robot.icon);
		if (!size) {
			continue;
		}
		kinds.push({
			// A Sentry Buster sorts on its own, whatever class the popfile says.
			className: size === "buster" ? null : robot.className,
			icon: robot.icon,
			id: robot.id,
			label: robot.name,
			size,
		});
	}
	const sizeOrder = (size: HeadSize) => HEAD_SIZES.indexOf(size);
	const classOrder = (name: string | null) => {
		const at = CLASS_ORDER.indexOf(name ?? "");
		return at === -1 ? CLASS_ORDER.length : at;
	};
	return kinds.sort(
		(a, b) =>
			classOrder(a.className) - classOrder(b.className) ||
			sizeOrder(a.size) - sizeOrder(b.size) ||
			a.label.localeCompare(b.label)
	);
}

/** Every head there is, one per Collector's Book robot but the Tank: by
 * class, then size, then name. */
export const ROBOT_HEAD_KINDS: readonly RobotHeadKind[] = buildHeadKinds();

const HEAD_KINDS_BY_ID = new Map(
	ROBOT_HEAD_KINDS.map((kind) => [kind.id, kind])
);

/** A head kind by id, an old id too. A robot only Attack on Teufort has goes
 * by its entry in the Book, at the size of the id. A Workshop robot not in
 * the Book gets a plain entry from its id, so the backpack and the debrief
 * still show it. */
export function robotHeadKind(headId: string): RobotHeadKind | null {
	const id = currentHeadId(headId);
	const known = HEAD_KINDS_BY_ID.get(id);
	if (known) {
		return known;
	}
	const match = WORKSHOP_HEAD_PATTERN.exec(id);
	if (!match) {
		return null;
	}
	const robot = match[1] as string;
	const size = match[2] as HeadSize;
	const aotOnly = aotOnlyRobotOf(id);
	if (aotOnly) {
		return {
			className: aotOnly.className,
			icon: ROBOT_ICON_STAND_INS[aotOnly.icon] ?? aotOnly.icon,
			id,
			label: aotOnly.name,
			size,
		};
	}
	const words = robot.split("-").filter(Boolean);
	const label = words
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
	const classIcon = words.map((word) => CLASS_ICONS[word]).find(Boolean);
	return {
		className: null,
		icon: size === "buster" ? "sentry_buster" : (classIcon ?? "teleporter"),
		id,
		label: label || "Robot",
		size,
	};
}

export function headCap(id: string): number {
	const kind = robotHeadKind(id);
	return kind ? HEAD_SIZE_RULES[kind.size].cap : 0;
}

/** What one kind of head in the sack came to when the sack was banked. */
export interface HeadBanked {
	/** Heads of this kind picked up in the run. */
	count: number;
	headId: string;
	/** Put in the backpack. */
	kept: number;
	/** Past the cap, melted down for bars. */
	melted: number;
}

export interface HeadBankResult {
	/** The backpack after banking. */
	backpack: Readonly<Record<string, number>>;
	/** Australium bars from the melted heads. */
	bars: number;
	heads: readonly HeadBanked[];
}

/**
 * Banks a run's sack into the backpack: each kind fills up to its cap, the rest
 * melts down for Australium bars. Unknown ids are dropped.
 */
export function bankHeads(
	backpack: Readonly<Record<string, number>>,
	sack: Readonly<Record<string, number>>
): HeadBankResult {
	const next: Record<string, number> = { ...backpack };
	const heads: HeadBanked[] = [];
	let bars = 0;
	for (const [headId, raw] of Object.entries(sack)) {
		const kind = robotHeadKind(headId);
		const count = Math.max(0, Math.trunc(raw));
		if (!kind || count === 0) {
			continue;
		}
		const rule = HEAD_SIZE_RULES[kind.size];
		// A trade can leave more than the cap; those heads stay.
		const have = Math.max(0, next[headId] ?? 0);
		const kept = Math.min(count, Math.max(0, rule.cap - have));
		const melted = count - kept;
		next[headId] = have + kept;
		bars += melted * rule.meltBars;
		heads.push({ count, headId, kept, melted });
	}
	return { backpack: next, bars, heads: sortBanked(heads) };
}

/** Bosses first, then giants, so the best heads lead the tally. */
function sortBanked(heads: HeadBanked[]): HeadBanked[] {
	const rank = (id: string) => {
		const size = robotHeadKind(id)?.size ?? "robot";
		return ["boss", "giant", "buster", "robot"].indexOf(size);
	};
	return heads.sort(
		(a, b) => rank(a.headId) - rank(b.headId) || b.count - a.count
	);
}

export function headsTotal(
	heads: readonly Pick<HeadBanked, "count">[]
): number {
	return heads.reduce((sum, head) => sum + head.count, 0);
}

/** One kind of head in the backpack. */
export interface HeadStack {
	count: number;
	headId: string;
}

/** GET /api/renown/heads: the signed-in merc's backpack. */
export interface HeadBackpack {
	/** Heads picked up over all runs, kept or melted. */
	collected: number;
	/** Australium bars made from heads past the cap, over all runs. */
	meltedBars: number;
	stacks: readonly HeadStack[];
}

export const HEAD_LIMITS = { sack: 64 } as const;

type Loose = Record<string, unknown>;

function isRecord(value: unknown): value is Loose {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function count(value: unknown, max: number): number {
	return typeof value === "number" && Number.isFinite(value)
		? Math.min(max, Math.max(0, Math.trunc(value)))
		: 0;
}

/** Reads one banked head of a debrief. Null when it makes no sense. */
export function parseHeadBanked(value: unknown): HeadBanked | null {
	if (!(isRecord(value) && parseRobotHeadId(value.headId))) {
		return null;
	}
	const headId = currentHeadId(value.headId as string);
	const total = count(value.count, 9999);
	if (total === 0) {
		return null;
	}
	const kept = Math.min(total, count(value.kept, 9999));
	return { count: total, headId, kept, melted: total - kept };
}

/** Reads a debrief merc's `heads`. Older servers send none: an empty list.
 * Two entries of one head (an old id and its new one) are one. */
export function parseHeadSack(value: unknown): readonly HeadBanked[] {
	if (!Array.isArray(value)) {
		return [];
	}
	const heads = new Map<string, HeadBanked>();
	for (const entry of value) {
		const head = parseHeadBanked(entry);
		if (!head) {
			continue;
		}
		const before = heads.get(head.headId);
		heads.set(head.headId, {
			count: (before?.count ?? 0) + head.count,
			headId: head.headId,
			kept: (before?.kept ?? 0) + head.kept,
			melted: (before?.melted ?? 0) + head.melted,
		});
	}
	return sortBanked([...heads.values()].slice(0, HEAD_LIMITS.sack));
}

/** Reads GET /api/renown/heads. A stack past its kind's cap is shown whole:
 * the cap only stops new heads, it never takes one away. */
export function parseHeadBackpack(value: unknown): HeadBackpack | null {
	if (!isRecord(value)) {
		return null;
	}
	const stacks = new Map<string, number>();
	for (const entry of Array.isArray(value.stacks) ? value.stacks : []) {
		if (!(isRecord(entry) && parseRobotHeadId(entry.headId))) {
			continue;
		}
		const headId = currentHeadId(entry.headId as string);
		const have = count(entry.count, 9999);
		if (have > 0) {
			stacks.set(headId, (stacks.get(headId) ?? 0) + have);
		}
	}
	return {
		collected: count(value.collected, 10_000_000),
		meltedBars: count(value.meltedBars, 100_000_000),
		stacks: [...stacks].map(([headId, have]) => ({ count: have, headId })),
	};
}

/** How full the backpack is: kinds with a head, kinds full, heads in it. */
export function headBackpackTotals(backpack: Pick<HeadBackpack, "stacks">) {
	let heads = 0;
	let full = 0;
	for (const stack of backpack.stacks) {
		heads += stack.count;
		if (stack.count >= headCap(stack.headId)) {
			full += 1;
		}
	}
	const known = new Set(ROBOT_HEAD_KINDS.map((kind) => kind.id));
	return {
		full,
		heads,
		kinds: backpack.stacks.filter((stack) => known.has(stack.headId)).length,
		total: ROBOT_HEAD_KINDS.length,
	};
}
