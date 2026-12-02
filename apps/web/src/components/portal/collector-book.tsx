"use client";

// The Collector's Book: every item there is to earn in Renown, printed as an
// album. An item you have earned sits in its mount in colour. One you still
// miss is a shadow with its number, and pointing at it says how to get it.
// The book only reads what the portal already knows: season contracts,
// season level, spells and tokens.

import type {
	CollectorLevelState,
	MvmRobotKind,
	PortalSnapshot,
} from "@renown/game-data";
import {
	COLLECTOR_MAX_LEVEL,
	COLLECTOR_POINTS,
	collectorLevel,
	findMapById,
	getSeasonLevelBadge,
	MVM_MISSIONS,
	MVM_ROBOTS,
	WORKSHOP_MAPS,
	WORKSHOP_MISSIONS,
} from "@renown/game-data";
import { type CSSProperties, type ReactNode, useState } from "react";
import { createPortal } from "react-dom";

import {
	mapHeroImage,
	objectiveLine,
	playerFacing,
	progressLine,
} from "../playlist-data";
import type { SoundId } from "../sound";
import type { RobotLogMap } from "../use-robot-log";
import { Medal } from "./medal";
import {
	ROBOT_KIND_LABELS,
	RobotDossier,
	type RobotFile,
	robotIcon,
} from "./robot-dossier";
import {
	CLASS_ICON_URLS,
	formatNumber,
	localBadgeAsset,
	Meter,
	SLOT_ICON_URLS,
	spellArt,
	tokenArt,
} from "./shared";
import { tipStyle, useSlotTip } from "./slot-tip";

type TokenInventory = Record<string, number>;

interface BookItem {
	/** The medal of a badge, drawn by its name. Otherwise `image`. */
	badge?: string;
	/** How many the player holds, for items that stack. */
	count?: number;
	/** What the item is or does. */
	detail: string;
	/** How to get it. */
	how: string;
	id: string;
	image?: string;
	/** What kind of item: the grey line under the name. */
	kind: string;
	label: string;
	/** The item's number in its chapter. */
	number: number;
	owned: boolean;
	/** Collector points it is worth once collected. */
	points: number;
	progress?: { goal: number; value: number };
	/** The progress in words, such as "105 of 250 robots". */
	progressText?: string;
	/** A robot: drawn as its wave bar icon, and opens its file. */
	robot?: RobotFile;
	sound: SoundId;
	/** A map stamp: drawn as a postage stamp instead of a picture. */
	stamp?: StampFace;
	/** The colour of the name, as a TF2 quality or a token tier. */
	tone: string;
}

/** What a map stamp shows: its picture, its missions as perforations. */
interface StampFace {
	/** Missions cleared on the map. */
	cleared: number;
	/** A Steam Workshop map: Community quality, and its maker's mark. */
	community: boolean;
	image: string;
	/** The map's makers, for the cancellation mark. */
	maker: string | null;
	mapLabel: string;
	/** Missions the map has. */
	missions: number;
}

/** A column of the token page: one class or weapon slot, its four tiers. */
interface TokenColumn {
	icon: string;
	items: readonly BookItem[];
	label: string;
}

interface BookSet {
	columns?: readonly TokenColumn[];
	id: string;
	items: readonly BookItem[];
	title: string;
}

/** A line of the key on the token page: a tier and where it comes from. */
interface TierKey {
	color: string;
	from: string;
	label: string;
}

interface BookChapter {
	blurb: string;
	id: string;
	/** The key to the tiers, on the token page. */
	key?: readonly TierKey[];
	label: string;
	/** A line under the key. */
	note?: string;
	sets: readonly BookSet[];
}

/** A chapter that waits for items that are not in the game yet. */
interface ComingChapter {
	blurb: string;
	id: string;
	label: string;
}

export interface CollectorBookData {
	chapters: readonly BookChapter[];
	collected: number;
	/** Collector points from everything collected, and the level they make. */
	level: CollectorLevelState;
	/** Collector points the whole Book is worth. */
	pointsTotal: number;
	total: number;
}

const COMING: readonly ComingChapter[] = [
	{
		blurb:
			"Real TF2 hats for your avatar and your merc, bought with the metal you earn.",
		id: "hats",
		label: "Hats",
	},
	{
		blurb: "TF2's own paint cans, for your name and for your hats.",
		id: "paints",
		label: "Paints",
	},
	{
		blurb: "Never sold. Each effect is the mark of one hard feat.",
		id: "unusuals",
		label: "Unusuals",
	},
];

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
] as const;
const SLOT_ORDER = ["primary", "secondary", "melee"] as const;
const GRADE_LEVELS = [1, 26, 51, 76] as const;
const BLANK_MOUNTS = 15;
const NEXT_UP = 3;

function sentenceCase(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

function countOwned(items: readonly BookItem[]): number {
	return items.filter((item) => item.owned).length;
}

function chapterItems(chapter: BookChapter): readonly BookItem[] {
	return chapter.sets.flatMap((set) => set.items);
}

function medalsChapter(
	snapshot: PortalSnapshot,
	authenticated: boolean
): BookChapter {
	let number = 0;
	const medals: BookItem[] = snapshot.seasonContracts.map((contract) => {
		number += 1;
		const value = authenticated
			? Math.min(contract.progress, contract.goal)
			: 0;
		return {
			badge: contract.badge,
			detail: `Paid by the season contract "${contract.title}".`,
			how: `${objectiveLine(contract)} this season.`,
			id: `medal-${contract.id}`,
			kind: `${snapshot.season.label.split(" · ")[0]} medal`,
			label: contract.badge,
			number,
			owned: authenticated && contract.progress >= contract.goal,
			progress: { goal: contract.goal, value },
			points: COLLECTOR_POINTS.medal,
			progressText: progressLine(contract),
			sound: "item-medal",
			tone: "var(--q-unique)",
		};
	});
	const level = authenticated ? snapshot.progression.seasonLevel : 0;
	const grades: BookItem[] = GRADE_LEVELS.map((start) => {
		number += 1;
		const badge = getSeasonLevelBadge(start);
		return {
			detail: `The badge shell of season levels ${start} to ${start + 24}.`,
			how: `Reach season level ${start}.`,
			id: `grade-${start}`,
			image: localBadgeAsset(badge.imageUrl),
			kind: "Season grade",
			label: badge.grade,
			number,
			owned: level >= start,
			points: COLLECTOR_POINTS.grade,
			progress: { goal: start, value: Math.min(level, start) },
			progressText: `Season level ${Math.min(level, start)} of ${start}`,
			sound: "item-medal",
			tone: "var(--q-unique)",
		};
	});
	return {
		blurb:
			"Every season contract pays a medal, and every 25 season levels raise your grade. Earn one and it is pinned here.",
		id: "medals",
		label: "Medals",
		sets: [
			{ id: "season-medals", items: medals, title: "Season medals" },
			{ id: "season-grades", items: grades, title: "Season grades" },
		],
	};
}

function spellsChapter(snapshot: PortalSnapshot): BookChapter {
	let number = 0;
	const found = new Set<string>(snapshot.profile.spellTokens);
	const bought = new Set(snapshot.profile.ownedSpellItems);
	const tokens: BookItem[] = snapshot.spells.map((spell) => {
		number += 1;
		return {
			detail: `${spell.effect}.`,
			how: "Pick up its spell book during a run.",
			id: `spell-${spell.id}`,
			image: spellArt(spell.id),
			kind: "Spell token",
			label: spell.label,
			number,
			owned: found.has(spell.id),
			points: COLLECTOR_POINTS.spell,
			sound: "item-bottle",
			tone: "var(--q-unusual)",
		};
	});
	const imprints: BookItem[] = snapshot.spellShop.map((item) => {
		number += 1;
		const spell = snapshot.spells.find((entry) => entry.id === item.spellId);
		return {
			detail: spell
				? `Puts ${spell.label} on one of your weapons.`
				: playerFacing(item.description),
			how: `${formatNumber(item.costSpellShards)} Spell Shards at the spell shop.`,
			id: `imprint-${item.id}`,
			image: spellArt(item.spellId),
			kind: "Weapon imprint",
			label: item.label,
			number,
			owned: bought.has(item.id),
			points: COLLECTOR_POINTS.imprint,
			sound: "item-weapon",
			tone: "var(--q-strange)",
		};
	});
	return {
		blurb:
			"Eight spells hide in the spell books on every map. Pick one up and its token is yours. Spell Shards buy the imprint that puts a spell on a weapon.",
		id: "spells",
		label: "Spells",
		sets: [
			{ id: "spell-tokens", items: tokens, title: "Spell tokens" },
			{ id: "spell-imprints", items: imprints, title: "Weapon imprints" },
		],
	};
}

function tokensChapter(
	snapshot: PortalSnapshot,
	inventory: TokenInventory
): BookChapter {
	let number = 0;
	function token(
		kind: "class" | "weapon",
		identity: string,
		name: string,
		effect: (tier: string) => string
	): BookItem[] {
		return snapshot.tokenTiers.map((tier, tierIndex) => {
			number += 1;
			const key = `${kind}:${tier.id}:${identity}`;
			const count = inventory[key] ?? 0;
			const source = snapshot.tokenTiers.find(
				(entry) => entry.id === tier.inputTier
			);
			return {
				count,
				detail: `${effect(tier.label)}.`,
				how: source
					? `Dropped by tougher robots, or made from ${tier.inputCount} ${source.label} tokens.`
					: "Dropped by robots in any run.",
				id: `token-${key}`,
				image: tokenArt(key),
				kind: `${sentenceCase(kind)} token`,
				label: `${name} ${tier.label} token`,
				number,
				owned: count > 0,
				points: COLLECTOR_POINTS.token[tierIndex] ?? 2,
				sound: "item-token",
				tone: tier.color,
			};
		});
	}
	const classes: TokenColumn[] = CLASS_ORDER.map((className) => ({
		icon: CLASS_ICON_URLS[className.toLowerCase()] ?? "",
		items: token(
			"class",
			className.toLowerCase(),
			className,
			(tier) => `${tier} class upgrade tier for ${className}`
		),
		label: className,
	}));
	const weapons: TokenColumn[] = SLOT_ORDER.map((slot) => ({
		icon: SLOT_ICON_URLS[slot],
		items: token(
			"weapon",
			slot,
			sentenceCase(slot),
			(tier) => `${tier} upgrade tier for ${slot} weapons`
		),
		label: sentenceCase(slot),
	}));
	const [, second, third, fourth] = snapshot.tokenTiers;
	return {
		blurb: `Robots drop tokens, and tokens stretch your upgrades at the Upgrade Station. ${second?.inputCount ?? 20} ${snapshot.tokenTiers[0]?.label ?? "Freelance"} make a ${second?.label ?? "Mercenary"}, ${third?.inputCount ?? 10} ${second?.label ?? "Mercenary"} make a ${third?.label ?? "Commando"}, ${fourth?.inputCount ?? 5} ${third?.label ?? "Commando"} make an ${fourth?.label ?? "Elite"}.`,
		id: "tokens",
		key: snapshot.tokenTiers.map((tier) => {
			const source = snapshot.tokenTiers.find(
				(entry) => entry.id === tier.inputTier
			);
			return {
				color: tier.color,
				from: source
					? `Tougher robots, or ${tier.inputCount} ${source.label} tokens`
					: "Dropped by robots in any run",
				label: tier.label,
			};
		}),
		label: "Tokens",
		note: "This page shows the tokens you hold right now. A token you spend leaves its mount.",
		sets: [
			{
				columns: classes,
				id: "class-tokens",
				items: classes.flatMap((column) => column.items),
				title: "Class tokens",
			},
			{
				columns: weapons,
				id: "weapon-tokens",
				items: weapons.flatMap((column) => column.items),
				title: "Weapon tokens",
			},
		],
	};
}

/** TF2's Community quality, the green of items made by the community. */
const COMMUNITY_GREEN = "#70b04a";

/** The id of a mission's clear contract, for stock and Workshop missions alike. */
function clearContractId(missionId: string): string {
	return `mission-${missionId.replaceAll(/[^a-z0-9]+/g, "-")}-complete`;
}

function stampsChapter(
	snapshot: PortalSnapshot,
	authenticated: boolean
): BookChapter {
	const contracts = new Map(
		snapshot.missionContracts.map((contract) => [contract.id, contract])
	);
	const isCleared = (missionId: string) => {
		const contract = contracts.get(clearContractId(missionId));
		return Boolean(
			authenticated && contract && contract.progress >= contract.goal
		);
	};
	let number = 0;

	const stockMaps = [...new Set(MVM_MISSIONS.map((mission) => mission.mapId))];
	const stock: BookItem[] = stockMaps.map((mapId) => {
		number += 1;
		const missions = MVM_MISSIONS.filter((mission) => mission.mapId === mapId);
		const cleared = missions.filter((mission) => isCleared(mission.id)).length;
		const mapLabel = findMapById(mapId)?.label ?? playerFacing(mapId);
		const full = cleared === missions.length;
		return {
			detail: full
				? `Every mission on ${mapLabel} cleared: the stamp has its gold edge.`
				: `${missions.length} missions on this map. Each one you clear punches a hole along the edge.`,
			how: `Clear any mission on ${mapLabel}.`,
			id: `stamp-${mapId}`,
			kind: full ? "Map stamp · complete" : "Map stamp",
			label: mapLabel,
			number,
			owned: cleared > 0,
			points:
				COLLECTOR_POINTS.stamp + (full ? COLLECTOR_POINTS.stampComplete : 0),
			progress: { goal: missions.length, value: cleared },
			progressText: `${cleared} of ${missions.length} missions cleared`,
			sound: "item-paper",
			stamp: {
				cleared,
				community: false,
				image: mapHeroImage(mapId),
				maker: null,
				mapLabel,
				missions: missions.length,
			},
			tone: full ? "var(--q-unique)" : "var(--q-normal)",
		};
	});

	const community: BookItem[] = WORKSHOP_MAPS.map((map) => {
		number += 1;
		const missions = WORKSHOP_MISSIONS.filter(
			(mission) => mission.mapId === map.id
		);
		const inRotation = missions.some((mission) =>
			contracts.has(clearContractId(mission.popfile))
		);
		const cleared = missions.filter((mission) =>
			isCleared(mission.popfile)
		).length;
		const maker = map.authors.length > 0 ? map.authors.join(", ") : null;
		const full = missions.length > 0 && cleared === missions.length;
		return {
			detail: `${maker ? `Made by ${maker} on the Steam Workshop. ` : "From the Steam Workshop. "}A community map's stamp is Community quality.`,
			how: inRotation
				? `Clear any mission on ${map.label}.`
				: `${map.label} joins the rotation later in the season.`,
			id: `stamp-${map.id}`,
			image: map.image ?? undefined,
			kind: full ? "Community map stamp · complete" : "Community map stamp",
			label: map.label,
			number,
			owned: cleared > 0,
			points:
				COLLECTOR_POINTS.stamp + (full ? COLLECTOR_POINTS.stampComplete : 0),
			progress: { goal: Math.max(1, missions.length), value: cleared },
			progressText: inRotation
				? `${cleared} of ${missions.length} missions cleared`
				: "Not in the rotation yet",
			sound: "item-paper",
			stamp: {
				cleared,
				community: true,
				image: map.image ?? mapHeroImage(map.id),
				maker,
				mapLabel: map.label,
				missions: missions.length,
			},
			tone: COMMUNITY_GREEN,
		};
	});

	return {
		blurb:
			"Clear a mission on a map and its stamp goes in here. Every mission you clear there punches one hole along the edge; clear them all and the stamp gets its gold edge. Community maps from the Workshop have stamps of their own, in Community quality, with the maker's mark.",
		id: "stamps",
		label: "Map stamps",
		sets: [
			{ id: "stamps-stock", items: stock, title: "Mann Co. maps" },
			{ id: "stamps-community", items: community, title: "Community maps" },
		],
	};
}

const ROBOT_TONES: Record<MvmRobotKind, string> = {
	boss: "var(--q-unusual)",
	giant: "var(--q-strange)",
	robot: "var(--rn-blu)",
	support: "var(--q-normal)",
	tank: "var(--q-normal)",
};

const ROBOT_SETS: readonly {
	id: string;
	kinds: readonly MvmRobotKind[];
	title: string;
}[] = [
	{ id: "robots-bosses", kinds: ["boss"], title: "Bosses" },
	{ id: "robots-giants", kinds: ["giant"], title: "Giants" },
	{ id: "robots-ranks", kinds: ["robot"], title: "The ranks" },
	{
		id: "robots-support",
		kinds: ["support", "tank"],
		title: "Support and Tank",
	},
];

/** Every robot Gray Mann sends, by name, read from TF2's own population
 * files. Clearing a mission logs every robot it sends. */
function robotsChapter(
	snapshot: PortalSnapshot,
	authenticated: boolean,
	log: RobotLogMap | null
): BookChapter {
	const contracts = new Map(
		snapshot.missionContracts.map((contract) => [contract.id, contract])
	);
	const cleared = new Set(
		MVM_MISSIONS.filter((mission) => {
			const contract = contracts.get(clearContractId(mission.id));
			return Boolean(
				authenticated && contract && contract.progress >= contract.goal
			);
		}).map((mission) => mission.id)
	);
	const missionName = (id: string) =>
		MVM_MISSIONS.find((mission) => mission.id === id)?.name ?? id;
	let number = 0;
	const sets: BookSet[] = ROBOT_SETS.map((set) => ({
		id: set.id,
		items: MVM_ROBOTS.filter((robot) => set.kinds.includes(robot.kind)).map(
			(robot): BookItem => {
				number += 1;
				const seenIn = robot.missions.filter((m) =>
					cleared.has(m.missionId)
				).length;
				// The game's own log first; cleared missions fill in what the
				// log has not reported yet.
				const line = authenticated ? log?.get(robot.id) : undefined;
				const seen = Boolean(line) || seenIn > 0;
				const first = robot.missions[0];
				const others = robot.missions.length - 1;
				const health =
					robot.health > 0
						? `${robot.className} with ${formatNumber(robot.health)} health`
						: "The bomb tank";
				return {
					detail: `${health}. Walks in on ${robot.missions.length} ${robot.missions.length === 1 ? "mission" : "missions"}.`,
					how: first
						? `Clear ${missionName(first.missionId)}${others > 0 ? ` or ${others} other ${others === 1 ? "mission" : "missions"}` : ""}.`
						: "Not in any mission yet.",
					id: `robot-${robot.id}`,
					image: robotIcon(robot),
					kind: ROBOT_KIND_LABELS[robot.kind],
					label: robot.name,
					number,
					owned: seen,
					progress: { goal: 1, value: seen ? 1 : 0 },
					count: line?.destroyed,
					progressText: line
						? `Destroyed ${formatNumber(line.destroyed)} · seen ${formatNumber(line.seen)}`
						: `Logged in ${seenIn} of ${robot.missions.length} missions`,
					points: COLLECTOR_POINTS.robot[robot.kind],
					robot: { log: line, number, robot, seen, seenIn },
					sound: "item-weapon",
					tone: ROBOT_TONES[robot.kind],
				};
			}
		),
		title: set.title,
	}));
	return {
		blurb:
			"Every robot Gray Mann sends, by the name it walks in under, read straight from TF2's own mission files. Clear a mission and every robot it sends is logged here. Open one to turn its model and see where it walks in.",
		id: "robots",
		label: "Robots",
		sets,
	};
}

/** The Collector level badge: a book-plate seal in Collector's red with the
 * level on it. At level 50 it turns Australium. */
export function CollectorLevelSeal({
	level,
	size = 72,
}: {
	level: number;
	size?: number;
}) {
	return (
		<span
			className="cl-seal"
			data-top={level >= COLLECTOR_MAX_LEVEL}
			style={{ "--size": `${size}px` } as CSSProperties}
		>
			<b>{level}</b>
		</span>
	);
}

/** The Collector level, its bar to the next level, and the next title. */
export function CollectorLevelCard({
	collected,
	compact = false,
	level,
	total,
}: {
	collected: number;
	compact?: boolean;
	level: CollectorLevelState;
	total: number;
}) {
	const top = level.need === 0;
	return (
		<div className="cl-card" data-compact={compact}>
			<CollectorLevelSeal level={level.level} size={compact ? 56 : 72} />
			<div className="cl-card__text">
				<p className="cl-card__title">
					Collector level <b>{level.level}</b>
					{level.title ? <em>{level.title}</em> : null}
				</p>
				<Meter max={top ? 1 : level.need} value={top ? 1 : level.into} />
				<p className="cl-card__line">
					{top
						? `${formatNumber(level.points)} Collector points. The Book has nothing left to give.`
						: `${formatNumber(level.into)} / ${formatNumber(level.need)} points to level ${level.level + 1}`}
				</p>
				{compact ? null : (
					<p className="cl-card__line">
						{collected} of {total} collected
						{level.milestone
							? ` · Level ${level.milestone.level}: ${level.milestone.reward}`
							: ""}
					</p>
				)}
			</div>
		</div>
	);
}

/** The whole book of one player, read from what the portal already holds. */
export function buildCollectorBook(
	snapshot: PortalSnapshot,
	inventory: TokenInventory,
	authenticated: boolean,
	/** The game's robot log, when the API has one. */
	robotLog: RobotLogMap | null = null
): CollectorBookData {
	const empty: TokenInventory = {};
	const chapters = [
		medalsChapter(snapshot, authenticated),
		spellsChapter(
			authenticated
				? snapshot
				: {
						...snapshot,
						profile: {
							...snapshot.profile,
							ownedSpellItems: [],
							spellTokens: [],
						},
					}
		),
		tokensChapter(snapshot, authenticated ? inventory : empty),
		stampsChapter(snapshot, authenticated),
		robotsChapter(snapshot, authenticated, robotLog),
	];
	const all = chapters.flatMap(chapterItems);
	const points = all
		.filter((item) => item.owned)
		.reduce((sum, item) => sum + item.points, 0);
	return {
		chapters,
		collected: countOwned(all),
		level: collectorLevel(points),
		pointsTotal: all.reduce((sum, item) => sum + item.points, 0),
		total: all.length,
	};
}

/** The items of a chapter that are closest to being collected. */
function nextUp(chapter: BookChapter): readonly BookItem[] {
	const missing = chapterItems(chapter).filter((item) => !item.owned);
	const ratio = (item: BookItem) =>
		item.progress && item.progress.goal > 0
			? item.progress.value / item.progress.goal
			: 0;
	return missing
		.map((item, index) => ({ index, item }))
		.sort((a, b) => ratio(b.item) - ratio(a.item) || a.index - b.index)
		.slice(0, NEXT_UP)
		.map((entry) => entry.item);
}

function tone(color: string): CSSProperties {
	return { "--tone": color } as CSSProperties;
}

/** A map stamp: the map's picture in a perforated frame, the missions as
 * holes along the foot, the maker's cancellation mark on community stamps. */
function StampArt({ stamp }: { stamp: StampFace }) {
	const full = stamp.missions > 0 && stamp.cleared === stamp.missions;
	return (
		<span
			className="cb-stamp"
			data-community={stamp.community}
			data-full={full}
		>
			<span className="cb-stamp__pic">
				{/* biome-ignore lint/performance/noImgElement: small local picture */}
				<img alt="" decoding="async" height={72} src={stamp.image} width={96} />
				{stamp.community ? (
					<span aria-hidden="true" className="cb-stamp__mark">
						{stamp.maker ? `by ${stamp.maker.split(",")[0]}` : "Workshop"}
					</span>
				) : null}
			</span>
			<span aria-hidden="true" className="cb-stamp__holes">
				{Array.from({ length: Math.min(stamp.missions, 8) }, (_, hole) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: fixed holes
					<i data-punched={hole < stamp.cleared} key={hole} />
				))}
			</span>
		</span>
	);
}

function ItemArt({ item }: { item: BookItem }) {
	if (item.stamp) {
		return <StampArt stamp={item.stamp} />;
	}
	if (item.badge) {
		return <Medal badge={item.badge} />;
	}
	if (item.robot) {
		// The wave bar tile: TF2's icon on its plate. Giants and bosses get
		// the red plate the wave bar gives them.
		return (
			<span className="cb-robot" data-kind={item.robot.robot.kind}>
				{/* biome-ignore lint/performance/noImgElement: small local icon */}
				<img alt="" decoding="async" height={64} src={item.image} width={64} />
			</span>
		);
	}
	return (
		// biome-ignore lint/performance/noImgElement: small local painting
		<img alt="" decoding="async" height={96} src={item.image} width={96} />
	);
}

function Mount({
	caption = false,
	item,
	onHide,
	onOpen,
	onShow,
	tipId,
}: {
	/** Print the item's name under its mount. */
	caption?: boolean;
	item: BookItem;
	onHide: () => void;
	/** Open the item's own page, for items that have one (robots). */
	onOpen?: (item: BookItem) => void;
	onShow: (id: string, cell: HTMLElement) => void;
	tipId: string | null;
}) {
	return (
		<button
			aria-describedby={tipId === item.id ? "cb-tip" : undefined}
			aria-label={`${item.label}, ${item.kind}, ${item.owned ? "collected" : "not collected"}`}
			className={`cb-mount ${item.owned ? "is-got" : "is-missing"}`}
			data-sound={item.owned ? item.sound : undefined}
			onBlur={onHide}
			onClick={(event) => {
				if (item.robot && onOpen) {
					onHide();
					onOpen(item);
					return;
				}
				// A tap opens the box and a second tap puts it away. The mouse
				// has it open already from pointing, and keeps it.
				const pointer = (event.nativeEvent as PointerEvent).pointerType;
				if (pointer !== "mouse" && tipId === item.id) {
					onHide();
				} else {
					onShow(item.id, event.currentTarget);
				}
			}}
			onFocus={(event) => {
				if (event.currentTarget.matches(":focus-visible")) {
					onShow(item.id, event.currentTarget);
				}
			}}
			onPointerEnter={(event) => {
				if (event.pointerType !== "touch") {
					onShow(item.id, event.currentTarget);
				}
			}}
			onPointerLeave={(event) => {
				if (event.pointerType !== "touch") {
					onHide();
				}
			}}
			style={tone(item.tone)}
			type="button"
		>
			<span className="cb-mount__card">
				<ItemArt item={item} />
				{item.owned ? null : (
					<i aria-hidden="true">{String(item.number).padStart(2, "0")}</i>
				)}
				{item.owned && item.count && item.count > 1 ? (
					<em aria-hidden="true">x{formatNumber(item.count)}</em>
				) : null}
			</span>
			{caption ? <span className="cb-mount__name">{item.label}</span> : null}
		</button>
	);
}

function SetBlock({ children, set }: { children: ReactNode; set: BookSet }) {
	return (
		<section className="cb-set">
			<header className="cb-set__head">
				<h4>{set.title}</h4>
				<span>
					{countOwned(set.items)} of {set.items.length}
				</span>
			</header>
			{children}
		</section>
	);
}

export function CollectorBook({
	authenticated,
	book,
	owner,
	seasonName,
}: {
	authenticated: boolean;
	book: CollectorBookData;
	owner: string;
	/** The short name of the season, such as "Season 0". */
	seasonName: string;
}) {
	const tabs = [
		...book.chapters.map((chapter) => chapter.id),
		...COMING.map((chapter) => chapter.id),
	];
	const [chapterId, setChapterId] = useState(tabs[0] ?? "medals");
	const [turn, setTurn] = useState<"back" | "next">("next");
	const { hide, show, tip } = useSlotTip(250);
	const [file, setFile] = useState<RobotFile | null>(null);

	const chapter = book.chapters.find((entry) => entry.id === chapterId);
	const coming = COMING.find((entry) => entry.id === chapterId);
	const index = tabs.indexOf(chapterId);

	function open(id: string) {
		if (id === chapterId) {
			return;
		}
		setTurn(tabs.indexOf(id) > index ? "next" : "back");
		setChapterId(id);
		hide();
	}

	const items = chapter ? chapterItems(chapter) : [];
	const next = chapter ? nextUp(chapter) : [];
	let nextTitle = "Start here";
	if (authenticated) {
		nextTitle = next.some((item) => item.progress)
			? "Closest to done"
			: "Next to find";
	}
	const got = countOwned(items);
	const full = items.length > 0 && got === items.length;
	const tipped = tip ? items.find((item) => item.id === tip.id) : undefined;
	const mounts = (list: readonly BookItem[], caption = false) =>
		list.map((item) => (
			<Mount
				caption={caption}
				item={item}
				key={item.id}
				onHide={hide}
				onOpen={(entry) => entry.robot && setFile(entry.robot)}
				onShow={show}
				tipId={tip?.id ?? null}
			/>
		));

	return (
		<section aria-label="Collector's Book" className="cb">
			<header className="cb-top">
				<div>
					<p className="rn-eyebrow">Mann Co. Collector's Book</p>
					<h2>Everything there is to earn</h2>
				</div>
				<CollectorLevelCard
					collected={book.collected}
					level={book.level}
					total={book.total}
				/>
			</header>

			<div className="cb-book">
				<div aria-label="Chapters" className="cb-tabs" role="tablist">
					{book.chapters.map((entry) => {
						const all = chapterItems(entry);
						return (
							<button
								aria-selected={entry.id === chapterId}
								className={entry.id === chapterId ? "is-on" : ""}
								data-sound="item-paper"
								key={entry.id}
								onClick={() => open(entry.id)}
								role="tab"
								type="button"
							>
								{entry.label}
								<i>
									{countOwned(all)}/{all.length}
								</i>
							</button>
						);
					})}
					{COMING.map((entry) => (
						<button
							aria-selected={entry.id === chapterId}
							className={`is-coming ${entry.id === chapterId ? "is-on" : ""}`}
							data-sound="item-paper"
							key={entry.id}
							onClick={() => open(entry.id)}
							role="tab"
							type="button"
						>
							{entry.label}
						</button>
					))}
				</div>

				<div className="cb-spread" data-turn={turn} key={chapterId}>
					<div className="cb-page cb-page--title">
						<p className="rn-eyebrow">
							{chapter
								? `Chapter ${index + 1} of ${book.chapters.length}`
								: "Not printed yet"}
						</p>
						<h3 className="cb-title">{chapter?.label ?? coming?.label}</h3>
						<p className="cb-blurb">{chapter?.blurb ?? coming?.blurb}</p>

						{chapter ? (
							<>
								<div className="cb-count">
									<b>{got}</b>
									<span>of {items.length} collected</span>
								</div>
								<Meter max={items.length} value={got} />
								<ul className="cb-contents">
									{chapter.sets.map((set) => (
										<li key={set.id}>
											<span>{set.title}</span>
											<b>
												{countOwned(set.items)}/{set.items.length}
											</b>
										</li>
									))}
								</ul>
								{full ? null : (
									<div className="cb-next">
										<h4>{nextTitle}</h4>
										<ul>
											{next.map((item) => (
												<li key={item.id}>
													<span className="cb-next__art">
														<ItemArt item={item} />
													</span>
													<span className="cb-next__text">
														<b>{item.label}</b>
														<small>{item.how}</small>
														{authenticated && item.progress ? (
															<Meter
																max={item.progress.goal}
																value={item.progress.value}
															/>
														) : null}
													</span>
												</li>
											))}
										</ul>
									</div>
								)}
							</>
						) : (
							<p className="cb-blurb">
								This chapter is printed when its items reach the game. Coming
								later in Season 0.
							</p>
						)}

						<div className="cb-foot">
							{full ? (
								<span className="rn-stamp cb-seal">Chapter complete</span>
							) : (
								<span className="cb-seal cb-seal--empty">
									{chapter ? "Chapter seal" : "At the printer"}
								</span>
							)}
							<p className="cb-owner">
								{authenticated
									? `This book belongs to ${owner}`
									: "Sign in with Steam to put your name in this book"}
							</p>
						</div>
					</div>

					<div className="cb-page cb-page--mounts">
						{chapter ? (
							<>
								{chapter.sets.map((set) => (
									<SetBlock key={set.id} set={set}>
										{set.columns ? (
											<div className="cb-columns">
												{set.columns.map((column) => (
													<div className="cb-column" key={column.label}>
														<span className="cb-column__head">
															{/* biome-ignore lint/performance/noImgElement: small local emblem */}
															<img
																alt=""
																height={40}
																src={column.icon}
																width={40}
															/>
															<b>{column.label}</b>
														</span>
														{mounts(column.items)}
													</div>
												))}
												{set === chapter.sets.at(-1) && chapter.key ? (
													<aside className="cb-key">
														<h4>The four tiers</h4>
														<ul>
															{chapter.key.map((tier) => (
																<li key={tier.label} style={tone(tier.color)}>
																	<b>{tier.label}</b>
																	<span>{tier.from}</span>
																</li>
															))}
														</ul>
														{chapter.note ? <p>{chapter.note}</p> : null}
													</aside>
												) : null}
											</div>
										) : (
											<div className="cb-grid">{mounts(set.items, true)}</div>
										)}
									</SetBlock>
								))}
							</>
						) : (
							<div className="cb-set cb-blank">
								<div aria-hidden="true" className="cb-grid">
									{Array.from({ length: BLANK_MOUNTS }).map((_, slot) => (
										<span className="cb-mount is-blank" key={`blank-${slot}`}>
											<span className="cb-mount__card" />
										</span>
									))}
								</div>
								<span className="rn-stamp cb-blank__stamp">
									Coming later in Season 0
								</span>
							</div>
						)}
						<span aria-hidden="true" className="cb-folio">
							{index + 1}
						</span>
					</div>

					<span aria-hidden="true" className="cb-emboss">
						Mann Co. · {seasonName}
					</span>
					<span aria-hidden="true" className="cb-rings">
						<i />
						<i />
						<i />
					</span>
				</div>
			</div>

			{file ? <RobotDossier file={file} onClose={() => setFile(null)} /> : null}

			{tip && tipped
				? createPortal(
						<div
							className={`bp-tip cb-tip ${tipped.owned ? "" : "is-missing"}`}
							id="cb-tip"
							key={tipped.id}
							role="tooltip"
							style={{ ...tipStyle(tip), ...tone(tipped.tone) }}
						>
							<b>{tipped.label}</b>
							<span>{tipped.kind}</span>
							<p>{tipped.detail}</p>
							{tipped.owned ? (
								<em className="cb-tip__state">
									Collected
									{tipped.count && tipped.count > 1
										? ` · ${tipped.robot ? "destroyed" : "you hold"} ${formatNumber(tipped.count)}`
										: ""}
								</em>
							) : (
								<>
									<em className="cb-tip__state">
										No. {String(tipped.number).padStart(2, "0")} · not collected
									</em>
									<p className="cb-tip__how">{tipped.how}</p>
									{authenticated && tipped.progress ? (
										<span className="cb-tip__meter">
											<Meter
												max={tipped.progress.goal}
												value={tipped.progress.value}
											/>
											<small>
												{tipped.progressText ??
													`${formatNumber(tipped.progress.value)} of ${formatNumber(tipped.progress.goal)}`}
											</small>
										</span>
									) : null}
								</>
							)}
						</div>,
						document.body
					)
				: null}
		</section>
	);
}
