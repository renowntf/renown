"use client";

// The ConTracker: TF2's contract PDA from Jungle Inferno, in the game's own
// art (public/assets/tf2/contracker/, read from the game's files). Its screen
// is the game's world map with every posted contract as a node: the daily
// orders in one chain, the weekly operations in a second, and the community
// boss on top while a fight runs. Picking a node prints what it is beside
// the map (under the device on a phone): the contract sheet, or the boss's
// card with the way into the fight (contracker-sheet.tsx). Under the screen
// the two keys jump to each chain, the meter's needle shows how far along
// the picked node is, and the lamp burns while you are signed in. Where the
// nodes sit and which icon each wears: contracker-map.ts. How it powers on,
// hisses, flashes and pings, with the game's sounds: contracker-power.ts.
// Styles: styles/rotation/contracker-pda.css and contracker-power.css.

import { type CSSProperties, useRef } from "react";

import { bossArt } from "../community/boss-art";
import { goalCardFacts } from "../community/goal-card-pick";
import type { CommunityGoalEntry } from "../community/use-community-goals";
import type { ContractRotation, RotationContract } from "../contract-rotation";
import {
	BOSS_PICK,
	chainPoints,
	contractIcon,
	type MapSpot,
	mapLayout,
	shownPick,
} from "./contracker-map";
import { flashStatic, listenForPings, powerOn } from "./contracker-power";
import { BossSheet, ContractSheet } from "./contracker-sheet";
import { progressPercent } from "./shared";

const ART = "/assets/tf2/contracker";

/** Joins the class names that apply. Kept out of template strings so the
 * formatter can't eat the space in front of a state class. */
function classes(...names: (string | false)[]): string {
	return names.filter(Boolean).join(" ");
}

function at(spot: MapSpot | undefined): CSSProperties {
	return spot ? { left: `${spot.x}%`, top: `${spot.y}%` } : {};
}

function Node({
	done,
	icon,
	label,
	onPick,
	picked,
	spot,
	variant,
}: {
	done: boolean;
	icon: string;
	label: string;
	onPick: () => void;
	picked: boolean;
	spot: MapSpot | undefined;
	variant: "boss" | "daily" | "weekly";
}) {
	return (
		<button
			aria-label={done ? `${label}, complete` : label}
			aria-pressed={picked}
			className={classes(
				"ct-node",
				`ct-node--${variant}`,
				done && "is-done",
				picked && "is-on"
			)}
			data-sound="node"
			// The game's map: a node you are working on (or have done) pings
			// low, one you could start pings bright.
			data-sound-hover={
				done || variant === "boss" ? "ping-progress" : "ping-available"
			}
			onClick={onPick}
			style={at(spot)}
			type="button"
		>
			<span className="ct-node__tile">
				{/* biome-ignore lint/performance/noImgElement: the game's icon art */}
				<img
					alt=""
					className="ct-node__icon"
					height={64}
					src={icon}
					width={64}
				/>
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
			</span>
			<span aria-hidden="true" className="ct-node__name">
				{label}
			</span>
		</button>
	);
}

function Key({
	label,
	lit,
	onPress,
	slot,
}: {
	label: string;
	lit: boolean;
	onPress: () => void;
	slot: 1 | 2;
}) {
	return (
		<button
			aria-pressed={lit}
			className={classes("ct-key", `ct-key--${slot}`, lit && "is-lit")}
			data-sound="map-open"
			onClick={onPress}
			type="button"
		>
			{label}
		</button>
	);
}

/** How far along the picked node is, 0 to 100: a contract's points (signed
 * in), or how much of the boss is already gone. Null leaves the needle out. */
function needleOf(
	authenticated: boolean,
	shown: RotationContract | typeof BOSS_PICK | null,
	boss: CommunityGoalEntry | null,
	now: number | null
): number | null {
	if (shown === BOSS_PICK) {
		return boss && now !== null
			? 100 - goalCardFacts(boss, now).health * 100
			: null;
	}
	if (shown && authenticated) {
		return progressPercent(shown.progress, shown.goal);
	}
	return null;
}

export function ConTracker({
	authenticated,
	boss,
	now,
	onOpenBoss,
	onPick,
	pickedId,
	rotation,
}: {
	authenticated: boolean;
	/** The community goal running now, or null. */
	boss: CommunityGoalEntry | null;
	now: number | null;
	onOpenBoss: () => void;
	onPick: (id: string) => void;
	pickedId: string | null;
	rotation: ContractRotation | null;
}) {
	const tv = useRef<HTMLDivElement>(null);
	const daily = rotation?.daily.contracts ?? [];
	const weekly = rotation?.weekly.contracts ?? [];
	const all = [...daily, ...weekly];
	const shown = shownPick(pickedId, all, boss !== null);
	if (shown === null) {
		return null;
	}
	const layout = mapLayout(daily.length, weekly.length, boss !== null);
	const needle = needleOf(authenticated, shown, boss, now);
	const inDaily = shown !== BOSS_PICK && daily.includes(shown);
	const inWeekly = shown !== BOSS_PICK && weekly.includes(shown);
	const jump = (chain: readonly RotationContract[]) => {
		const first = chain.find((contract) => !contract.done) ?? chain[0];
		if (first) {
			flashStatic(tv.current);
			onPick(first.id);
		}
	};
	const node = (
		contract: RotationContract,
		spot: MapSpot | undefined,
		variant: "daily" | "weekly"
	) => (
		<Node
			done={authenticated && contract.done}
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
		<section
			aria-label="ConTracker"
			className="ct-dev"
			id="contracker"
			ref={powerOn}
		>
			<div className="ct-dev__body">
				<div className="ct-dev__screen" ref={listenForPings}>
					<div className="ct-map">
						<svg
							aria-hidden="true"
							className="ct-map__chains"
							preserveAspectRatio="none"
							viewBox="0 0 100 100"
						>
							<polyline points={chainPoints(layout.daily)} />
							<polyline points={chainPoints(layout.weekly)} />
						</svg>
						{boss ? (
							<Node
								done={false}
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
					<div aria-hidden="true" className="ct-tv" ref={tv}>
						<i className="ct-tv__static" />
						<i className="ct-tv__bar" />
						<i className="ct-tv__bar ct-tv__bar--slow" />
						<i className="ct-tv__black" />
					</div>
				</div>
				{/* biome-ignore lint/performance/noImgElement: the game's PDA frame */}
				<img
					alt=""
					className="ct-dev__frame"
					height={606}
					src={`${ART}/pda.webp`}
					width={956}
				/>
				{daily.length > 0 ? (
					<Key
						label="Daily"
						lit={inDaily}
						onPress={() => jump(daily)}
						slot={1}
					/>
				) : null}
				{weekly.length > 0 ? (
					<Key
						label="Weekly"
						lit={inWeekly}
						onPress={() => jump(weekly)}
						slot={daily.length > 0 ? 2 : 1}
					/>
				) : null}
				{needle === null ? null : (
					<span
						aria-label={`${Math.round(needle)}% done`}
						className="ct-dev__meter"
						role="img"
					>
						<i style={{ left: `${needle}%` }} />
					</span>
				)}
				<span
					aria-hidden="true"
					className={classes("ct-dev__lamp", authenticated && "is-lit")}
				/>
			</div>
			{shown === BOSS_PICK && boss && now !== null ? (
				<BossSheet entry={boss} now={now} onOpen={onOpenBoss} />
			) : null}
			{shown !== BOSS_PICK && rotation ? (
				<ContractSheet
					authenticated={authenticated}
					contract={shown}
					rotation={rotation}
				/>
			) : null}
		</section>
	);
}
