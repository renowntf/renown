"use client";

// The ConTracker: TF2's contract PDA from Jungle Inferno, in the game's own
// art (public/assets/tf2/contracker/, read from the game's files). Its screen
// is the game's contract map (contracker-screen.tsx): every posted contract a
// node, the daily orders in one chain, the weekly operations in a second, and
// the community boss on top while a fight runs. Picking a node opens what it
// is beside the map (under the device on a phone): the contract's card, or
// the boss's card with the way into the fight (contracker-sheet.tsx). Under
// the screen sit the game's own keys and switch (TF2's questmappanel.res, art
// from its cyoa_pda_button and cyoa_pda_switch textures): Map goes back to the
// whole map, the paw ticket opens the store where contract bars are spent,
// the meter's needle shows how far along the picked node is, the Power switch
// turns the device off and on, and the lamp burns while you are signed in. Where
// the nodes sit and which icon each wears: contracker-map.ts. The frame wears
// the game's plating for the contracts the merc has finished, Gravel to
// Australium, re-plated with a sweep of light when a new one is reached, and
// the plate under the device counts to the next (contracker-tier.ts,
// contracker-tier-plate.tsx). How it powers
// on, hisses, flashes and pings, with the game's sounds: contracker-power.ts.
// Styles: styles/rotation/contracker-pda.css, contracker-screen.css and
// contracker-power.css.

import Link from "next/link";
import {
	type Dispatch,
	type MouseEvent,
	type RefObject,
	type SetStateAction,
	useCallback,
	useRef,
	useState,
} from "react";

import { goalCardFacts } from "../community/goal-card-pick";
import type { CommunityGoalEntry } from "../community/use-community-goals";
import type { ContractRotation } from "../contract-rotation";
import { BOSS_PICK, mapLayout, shownPick } from "./contracker-map";
import {
	flashStatic,
	listenForPings,
	powerOn,
	switchPower,
} from "./contracker-power";
import { classes, type MapPick, MapScreen } from "./contracker-screen";
import { BossSheet, ContractSheet } from "./contracker-sheet";
import {
	FIRST_TIER,
	frameOf,
	type Tier,
	tierOf,
	useTierRise,
} from "./contracker-tier";
import { TierPlate } from "./contracker-tier-plate";
import { TAB_ROUTES } from "./portal-routes";
import { progressPercent } from "./shared";

/** The game's PDA frame in a plating, laid over the screen. */
function frame(tier: Tier, old = false) {
	return (
		// biome-ignore lint/performance/noImgElement: the game's PDA frame
		<img
			alt=""
			className={classes("ct-dev__frame", old && "ct-dev__frame--old")}
			height={606}
			key={tier.id}
			src={frameOf(tier)}
			width={956}
		/>
	);
}

/** The frame, and while a new plating comes in the old one fading off it
 * under a sweep of light. */
function Plating({ rise, tier }: { rise: Tier | null; tier: Tier }) {
	return (
		<>
			{frame(tier)}
			{rise ? (
				<>
					{frame(rise, true)}
					<i
						aria-hidden="true"
						className="ct-dev__shine"
						style={{
							maskImage: `url(${frameOf(tier)})`,
							WebkitMaskImage: `url(${frameOf(tier)})`,
						}}
					/>
				</>
			) : null}
		</>
	);
}

/** The device before it knows its page: the frame with a dark glass, so the
 * page under it holds its place. Called, not mounted, from ConTracker: the
 * same section and frame carry on when the screen comes on. */
function offDevice(tier: Tier) {
	return (
		<section aria-hidden="true" className="ct-dev is-off" id="contracker">
			<div className="ct-dev__body">
				<div className="ct-dev__screen">
					<div className="ct-tv">
						<i className="ct-tv__black" />
					</div>
				</div>
				{frame(tier)}
				<i className="ct-key ct-key--map" />
				<i className="ct-key ct-key--store" />
				<i className="ct-switch" />
				{LABELS}
			</div>
		</section>
	);
}

/** The words the game prints under its keys and switch. */
const LABELS = (
	<span aria-hidden="true">
		<span className="ct-dev__label ct-dev__label--map">Map</span>
		<span className="ct-dev__label ct-dev__label--store">Store</span>
		<span className="ct-dev__label ct-dev__label--power">Power</span>
	</span>
);

/** The bezel: the Map key, the store's paw ticket and the Power switch. */
function Bezel({
	homeId,
	on,
	onPick,
	setOn,
	tv,
}: {
	/** The map's home node, or null while the map already shows it. */
	homeId: string | null;
	on: boolean;
	onPick: (id: string) => void;
	setOn: Dispatch<SetStateAction<boolean>>;
	tv: RefObject<HTMLDivElement | null>;
}) {
	const goHome = useCallback(() => {
		if (homeId !== null) {
			flashStatic(tv.current);
			onPick(homeId);
		}
	}, [homeId, onPick, tv]);
	const power = useCallback(
		(event: MouseEvent<HTMLButtonElement>) => {
			switchPower(event.currentTarget, !on);
			setOn(!on);
		},
		[on, setOn]
	);
	return (
		<>
			<button
				aria-label="Map: back to the whole map"
				className={classes(
					"ct-key ct-key--map",
					on && homeId === null && "is-lit"
				)}
				disabled={!on}
				onClick={goHome}
				type="button"
			/>
			<Link
				aria-label="Store: spend your contract bars"
				className="ct-key ct-key--store"
				href={TAB_ROUTES.shop}
			/>
			<button
				aria-label="Power"
				aria-pressed={on}
				className={classes("ct-switch", !on && "is-down")}
				onClick={power}
				type="button"
			/>
			{LABELS}
		</>
	);
}

/** How far along the picked node is, 0 to 100: a contract's points (signed
 * in), or how much of the boss is already gone. Null leaves the needle out. */
function needleOf(
	authenticated: boolean,
	shown: MapPick,
	boss: CommunityGoalEntry | null,
	now: number | null
): number | null {
	if (shown === BOSS_PICK) {
		return boss && now !== null
			? 100 - goalCardFacts(boss, now).health * 100
			: null;
	}
	if (authenticated) {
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
	finished = null,
	rotation,
	waiting = false,
}: {
	authenticated: boolean;
	/** The community goal running now, or null. */
	boss: CommunityGoalEntry | null;
	/** Contracts the merc has finished, all time, or null while not known
	 * (signed out, or the count has not answered): the plating follows it. */
	finished?: number | null;
	now: number | null;
	onOpenBoss: () => void;
	onPick: (id: string) => void;
	pickedId: string | null;
	rotation: ContractRotation | null;
	/** The orders or the boss feed have not answered yet: the device waits
	 * dark instead of staying off the page. */
	waiting?: boolean;
}) {
	const tv = useRef<HTMLDivElement>(null);
	const [on, setOn] = useState(true);
	const standing =
		authenticated && finished !== null ? tierOf(finished) : null;
	const tier = standing?.tier ?? FIRST_TIER;
	const rise = useTierRise(standing ? standing.index : null);
	const plate = (
		<TierPlate authenticated={authenticated} rise={rise} standing={standing} />
	);
	const daily = rotation?.daily.contracts ?? [];
	const weekly = rotation?.weekly.contracts ?? [];
	const shown = shownPick(pickedId, [...daily, ...weekly], boss !== null);
	if (shown === null) {
		return waiting ? (
			<>
				{offDevice(tier)}
				{plate}
			</>
		) : null;
	}
	const layout = mapLayout(daily.length, weekly.length, boss !== null);
	const needle = on ? needleOf(authenticated, shown, boss, now) : null;
	const home = shownPick(null, [...daily, ...weekly], boss !== null);
	let homeId: string | null = null;
	if (home !== shown && home !== null) {
		homeId = home === BOSS_PICK ? BOSS_PICK : home.id;
	}

	return (
		<>
		<section
			aria-label="ConTracker"
			className={classes("ct-dev", rise !== null && "is-rising")}
			id="contracker"
			ref={powerOn}
		>
			<div className="ct-dev__body">
				<div className="ct-dev__screen" inert={!on} ref={listenForPings}>
					<MapScreen
						authenticated={authenticated}
						boss={boss}
						layout={layout}
						now={now}
						onPick={onPick}
						rotation={rotation}
						shown={shown}
					/>
					<div aria-hidden="true" className="ct-tv" ref={tv}>
						<i className="ct-tv__black" />
						<i className="ct-tv__static" />
						<i className="ct-tv__bar" />
						<i className="ct-tv__bar ct-tv__bar--slow" />
					</div>
				</div>
				<Plating rise={rise} tier={tier} />
				<Bezel homeId={homeId} on={on} onPick={onPick} setOn={setOn} tv={tv} />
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
					className={classes("ct-dev__lamp", authenticated && on && "is-lit")}
				/>
			</div>
			{on && shown === BOSS_PICK && boss && now !== null ? (
				<BossSheet entry={boss} now={now} onOpen={onOpenBoss} />
			) : null}
			{on && shown !== BOSS_PICK && rotation ? (
				<ContractSheet
					authenticated={authenticated}
					contract={shown}
					rotation={rotation}
				/>
			) : null}
		</section>
		{plate}
		</>
	);
}
