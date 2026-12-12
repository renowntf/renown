"use client";

// What the ConTracker's glass shows (contracker-pda.tsx), drawn the way the
// game draws its contract map (tf_quest_map_node_panel.cpp,
// tf_quest_map_region_panel.cpp and the QuestMap colours in clientscheme.res):
// a dark gridded screen with the globe faint behind it, the way back and the
// path of where you are written over it, every contract a round black node
// inside a ring of three segments that fills orange with your points, solid
// orange lines with an arrowhead travelling each one, an orange wedge from
// the picked node to its card, and a strip of stars along the bottom. This
// file draws today's orders (".\root\orders"); every other folder is drawn
// by contracker-nest.tsx with the same parts.
// Where the nodes sit: contracker-map.ts. Styles:
// styles/rotation/contracker-screen.css.

import type { CSSProperties } from "react";

import { bossArt } from "../community/boss-art";
import { goalCardFacts } from "../community/goal-card-pick";
import type { CommunityGoalEntry } from "../community/use-community-goals";
import {
	type ContractRotation,
	type RotationContract,
	timeLeft,
} from "../contract-rotation";
import { ORDERS_PATH, pathText, shortPath } from "./contracker-folders";
import {
	BOSS_PICK,
	chainLinks,
	chainPoints,
	contractIcon,
	type MapChain,
	type MapLayout,
	type MapSpot,
	pickedSpot,
	wedgePoints,
} from "./contracker-map";
import { progressPercent } from "./shared";

const ART = "/assets/tf2/contracker";
/** The longest path, in letters, the head has room for beside "<< back": a
 * longer one is written the short way on every device. */
const PATH_ROOM = 40;

/** What the map can show as picked: a contract, or the community boss. */
export type MapPick = RotationContract | typeof BOSS_PICK;

/** Joins the class names that apply. Kept out of template strings so the
 * formatter can't eat the space in front of a state class. */
export function classes(...names: (string | false)[]): string {
	return names.filter(Boolean).join(" ");
}

/** Which part of the map the pick belongs to. */
export function chainOf(
	shown: MapPick,
	rotation: ContractRotation | null
): MapChain {
	if (shown === BOSS_PICK) {
		return "boss";
	}
	return rotation?.daily.contracts.includes(shown) ? "daily" : "weekly";
}

/** The clock beside the path: when the picked chain's orders change, or how
 * long the fight still runs. Null until the page has a clock and a date. */
function clockOf(
	chain: MapChain,
	rotation: ContractRotation | null,
	boss: CommunityGoalEntry | null,
	now: number | null
): string | null {
	if (now === null) {
		return null;
	}
	if (chain === "boss") {
		return boss ? goalCardFacts(boss, now).timeLeft : null;
	}
	const at = Date.parse(rotation?.[chain].resetsAt ?? "");
	return Number.isFinite(at)
		? `new in ${timeLeft(Math.max(0, at - now))}`
		: null;
}

/** The top row of the game's map: its way back to the folder above, where
 * you are as a path, and on today's orders the picked chain's clock. */
export function Head({
	clock = null,
	onBack,
	path,
}: {
	clock?: string | null;
	/** Up one folder. Null on the root, which has nothing above it. */
	onBack: (() => void) | null;
	path: readonly string[];
}) {
	const full = pathText(path);
	const short = shortPath(path);
	const wide = full.length > PATH_ROOM ? short : full;
	return (
		<p className="ct-head">
			{onBack ? (
				<button
					aria-label="Back to the folder above"
					className="ct-head__back"
					data-sound="map-open"
					onClick={onBack}
					type="button"
				>
					&lt;&lt; back
				</button>
			) : null}
			<span aria-label={full} className="ct-head__path" role="img">
				<span className="ct-head__full">{wide}</span>
				<span className="ct-head__short">{short}</span>
			</span>
			{clock ? <span className="ct-head__clock">{clock}</span> : null}
		</p>
	);
}

/** The game's padlock on a node that is not open yet. */
const LOCK = (
	<svg aria-hidden="true" className="ct-node__lock" viewBox="0 0 16 16">
		<path d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2h1v7h-9V7zm2 0h3V5a1.5 1.5 0 0 0-3 0z" />
	</svg>
);

/** What a screen reader hears for a node: its name and its state. */
function nodeLabel(label: string, done: boolean, locked: boolean): string {
	if (done) {
		return `${label}, complete`;
	}
	return locked ? `${label}, locked` : label;
}

export function Node({
	done,
	fill,
	icon,
	label,
	locked = false,
	onPick,
	picked,
	spot,
	variant,
}: {
	done: boolean;
	/** How much of the ring is orange, 0 to 100. */
	fill: number;
	icon: string;
	label: string;
	/** Not open yet: grey, under the game's padlock. */
	locked?: boolean;
	onPick: () => void;
	picked: boolean;
	spot: MapSpot | undefined;
	variant: MapChain | "nest";
}) {
	return (
		<button
			aria-label={nodeLabel(label, done, locked)}
			aria-pressed={picked}
			className={classes(
				"ct-node",
				`ct-node--${variant}`,
				spot?.name === "above" && "ct-node--up",
				done && "is-done",
				locked && "is-locked",
				picked && "is-on"
			)}
			data-sound="node"
			// The game's map: a node you are working on (or have done) pings
			// low, one you could start pings bright.
			data-sound-hover={
				done || variant === "boss" ? "ping-progress" : "ping-available"
			}
			onClick={onPick}
			style={spot ? { left: `${spot.x}%`, top: `${spot.y}%` } : undefined}
			type="button"
		>
			<span
				className="ct-node__disc"
				style={
					{ "--ct-fill": fill, "--ct-icon": `url("${icon}")` } as CSSProperties
				}
			>
				<i className="ct-node__ring" />
				<i className="ct-node__icon" />
				{done ? (
					// biome-ignore lint/performance/noImgElement: the game's check
					<img
						alt=""
						className="ct-node__check"
						height={32}
						src={`${ART}/check.webp`}
						width={32}
					/>
				) : null}
				{locked ? LOCK : null}
			</span>
			<span aria-hidden="true" className="ct-node__name">
				{label}
			</span>
		</button>
	);
}

/** The lines between each chain's nodes, the arrowhead on each, the dashed
 * lines out to the folders that hang off a chain, and the wedge from the
 * picked node to its card. */
export function Links({
	chains,
	dashes = [],
	picked,
}: {
	chains: readonly (readonly MapSpot[])[];
	dashes?: readonly { from: MapSpot; to: MapSpot }[];
	picked: MapSpot | null;
}) {
	const links = chains.flatMap(chainLinks);
	return (
		<>
			<svg
				aria-hidden="true"
				className="ct-map__chains"
				preserveAspectRatio="none"
				viewBox="0 0 100 100"
			>
				{dashes.map(({ from, to }) => (
					<line
						className="ct-map__dash"
						key={`${to.x},${to.y}`}
						x1={from.x}
						x2={to.x}
						y1={from.y}
						y2={to.y}
					/>
				))}
				{chains.map((chain) => (
					<polyline key={chainPoints(chain)} points={chainPoints(chain)} />
				))}
				{picked ? (
					<polygon
						className="ct-map__wedge"
						key={`${picked.x},${picked.y}`}
						points={wedgePoints(picked)}
					/>
				) : null}
			</svg>
			{links.map((link) => (
				<i
					aria-hidden="true"
					className="ct-arrow"
					key={`${link.x},${link.y},${link.dx},${link.dy}`}
					style={
						{
							"--ct-dx": link.dx,
							"--ct-dy": link.dy,
							left: `${link.x}%`,
							top: `${link.y}%`,
						} as CSSProperties
					}
				/>
			))}
		</>
	);
}

export function Star({ lit }: { lit: boolean }) {
	return (
		// biome-ignore lint/performance/noImgElement: the game's own star art
		<img
			alt=""
			height={22}
			src={`${ART}/${lit ? "star-on" : "star-off"}.webp`}
			width={22}
		/>
	);
}

/** The game's strip along the bottom of the map: what is posted, and with a
 * merc signed in how much of it is done. Only a wide device has the room;
 * on a phone the drawer's footer under the device says the same. */
function Strip({
	authenticated,
	daily,
	weekly,
}: {
	authenticated: boolean;
	daily: readonly RotationContract[];
	weekly: readonly RotationContract[];
}) {
	const count = (chain: readonly RotationContract[]) =>
		authenticated
			? `${chain.filter((contract) => contract.done).length}/${chain.length}`
			: `${chain.length}`;
	return (
		<p className="ct-strip">
			{daily.length > 0 ? (
				<span>
					<Star lit />: {count(daily)} daily
				</span>
			) : null}
			{weekly.length > 0 ? (
				<span>
					<Star lit />: {count(weekly)} weekly
				</span>
			) : null}
			{authenticated ? (
				<span className="ct-strip__all">
					<Star lit={false} />: {count([...daily, ...weekly])} done
				</span>
			) : null}
		</p>
	);
}

/** Everything on the glass under the static: the path, the map, the strip. */
export function MapScreen({
	authenticated,
	boss,
	layout,
	now,
	onBack,
	onPick,
	rotation,
	shown,
}: {
	authenticated: boolean;
	boss: CommunityGoalEntry | null;
	layout: MapLayout;
	now: number | null;
	/** Up to the root's folders. Null when the device has none to show. */
	onBack: (() => void) | null;
	onPick: (id: string) => void;
	rotation: ContractRotation | null;
	shown: MapPick;
}) {
	const daily = rotation?.daily.contracts ?? [];
	const weekly = rotation?.weekly.contracts ?? [];
	const chain = chainOf(shown, rotation);
	const node = (
		contract: RotationContract,
		spot: MapSpot | undefined,
		variant: "daily" | "weekly"
	) => (
		<Node
			done={authenticated && contract.done}
			fill={
				authenticated ? progressPercent(contract.progress, contract.goal) : 0
			}
			icon={contractIcon(contract.statKey)}
			key={contract.id}
			label={contract.title}
			onPick={() => onPick(contract.id)}
			picked={contract === shown}
			spot={spot}
			variant={variant}
		/>
	);
	return (
		<>
			<Head
				clock={clockOf(chain, rotation, boss, now)}
				onBack={onBack}
				path={ORDERS_PATH}
			/>
			<div className="ct-map">
				<Links
					chains={[layout.daily, layout.weekly]}
					picked={pickedSpot(shown, daily, weekly, layout)}
				/>
				{boss ? (
					<Node
						done={false}
						// The boss's ring: how much of it is already gone.
						fill={
							now === null ? 0 : 100 - goalCardFacts(boss, now).health * 100
						}
						icon={bossArt(boss.definition).icon}
						label={boss.definition.boss.name}
						onPick={() => onPick(BOSS_PICK)}
						picked={shown === BOSS_PICK}
						spot={layout.boss ?? undefined}
						variant="boss"
					/>
				) : null}
				{daily.map((contract, index) =>
					node(contract, layout.daily[index], "daily")
				)}
				{weekly.map((contract, index) =>
					node(contract, layout.weekly[index], "weekly")
				)}
			</div>
			<Strip authenticated={authenticated} daily={daily} weekly={weekly} />
		</>
	);
}
