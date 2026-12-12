"use client";

// The ConTracker: TF2's contract PDA from Jungle Inferno, in the game's own
// art (public/assets/tf2/contracker/, read from the game's files). Its screen
// is the game's contract map (contracker-screen.tsx): every posted contract a
// node, the daily orders in one chain, the weekly operations in a second, and
// the community boss on top while a fight runs. Picking a node opens what it
// is, the way the game opens a contract over its map: on the glass beside the
// map on a wide device, in a drawer that slides up on a phone (Credenza). It
// is the contract's card, or the boss's card with the way into the fight
// (contracker-sheet.tsx). The keys never open the drawer. The device opens on
// ".\root", a screen of folders; that map is one of them, ".\root\orders",
// and the others file everything else Renown posts in maps of their own, some with folders
// inside them, as the game nests its own (contracker-folders.ts, drawn by
// contracker-nest.tsx). Under the screen sit the game's own keys and switch
// (TF2's questmappanel.res, art from its cyoa_pda_button and cyoa_pda_switch
// textures): Map goes to the root, the paw ticket opens the store where
// contract bars are spent, the meter's needle shows how far along the picked
// node or the open folder is, the Power switch
// turns the device off and on, and the lamp burns while you are signed in. Where
// the nodes sit and which icon each wears: contracker-map.ts. The frame wears
// the game's plating for the contracts the merc has finished, Gravel to
// Australium, re-plated with a sweep of light when a new one is reached, and
// the plate under the device counts to the next (contracker-tier.ts,
// contracker-tier-plate.tsx). How it powers
// on, hisses, flashes and pings, with the game's sounds: contracker-power.ts.
// Styles: styles/rotation/contracker-pda.css, contracker-screen.css,
// contracker-power.css and contracker-drawer.css.

import type { PortalSnapshot } from "@renown/game-data";
import { Credenza } from "@renown/ui/components/credenza";
import Link from "next/link";
import {
	type Dispatch,
	type MouseEvent,
	type ReactNode,
	type SetStateAction,
	useCallback,
	useRef,
	useState,
} from "react";
import { goalCardFacts } from "../community/goal-card-pick";
import type { CommunityGoalEntry } from "../community/use-community-goals";
import type { ContractRotation } from "../contract-rotation";
import { CardHolder } from "./contracker-card-holder";
import type { Folder, NestContract } from "./contracker-folders";
import { BOSS_PICK, mapLayout, shownPick } from "./contracker-map";
import {
	NestScreen,
	NestSheet,
	nestNeedle,
	useFolders,
} from "./contracker-nest";
import { listenForPings, powerOn, switchPower } from "./contracker-power";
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
			fetchPriority={old ? undefined : "high"}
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
	atRoot,
	on,
	onMap,
	setOn,
}: {
	/** The glass already shows the root's folders. */
	atRoot: boolean;
	on: boolean;
	/** To the root's folders, where the whole map starts. */
	onMap: () => void;
	setOn: Dispatch<SetStateAction<boolean>>;
}) {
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
				aria-label="Map: all folders"
				className={classes("ct-key ct-key--map", on && atRoot && "is-lit")}
				data-sound="map-open"
				disabled={!on}
				onClick={onMap}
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
				// The game's own switch sound (ui/cyoa_switch.wav), not a button's.
				data-sound="tab"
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

/** The plating the device wears for the contracts finished, the one it wore
 * before while the level-up moment plays, and the plate under the device. */
function usePlating(authenticated: boolean, finished: number | null) {
	const standing = authenticated && finished !== null ? tierOf(finished) : null;
	const rise = useTierRise(standing ? standing.index : null);
	return {
		plate: (
			<TierPlate
				authenticated={authenticated}
				rise={rise}
				standing={standing}
			/>
		),
		rise,
		tier: standing ? standing.tier : FIRST_TIER,
	};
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
	snapshot,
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
	/** What the folders beside today's orders file. */
	snapshot: PortalSnapshot;
	/** The orders or the boss feed have not answered yet: the device waits
	 * dark instead of staying off the page. */
	waiting?: boolean;
}) {
	const tv = useRef<HTMLDivElement>(null);
	const [on, setOn] = useState(true);
	// The picked node's card: the phone's drawer, or on a wide device the card
	// on the glass. Shut until a node is picked, and the merc can put it away.
	const [open, setOpen] = useState(false);
	// A node on the map opens its card, as a contract opens over the game's.
	const pickNode = useCallback(
		(id: string) => {
			onPick(id);
			setOpen(true);
		},
		[onPick]
	);
	const folders = useFolders(snapshot, authenticated, rotation, tv);
	const { folder, pick } = folders;
	const pickNest = useCallback(
		(id: string) => {
			pick(id);
			setOpen(true);
		},
		[pick]
	);
	const { plate, rise, tier } = usePlating(authenticated, finished);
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
	const there = folder
		? nestNeedle(authenticated, folder, folders.picked)
		: needleOf(authenticated, shown, boss, now);
	const needle = on ? there : null;

	return (
		<>
			<section
				aria-label="ConTracker"
				className={classes("ct-dev", rise !== null && "is-rising")}
				data-card={open ? "open" : undefined}
				id="contracker"
				ref={powerOn}
			>
				<div className="ct-dev__body">
					<div className="ct-dev__screen" inert={!on} ref={listenForPings}>
						{folder ? (
							<NestScreen
								authenticated={authenticated}
								folder={folder}
								onBack={folders.back}
								onOpen={folders.open}
								onPick={pickNest}
								path={folders.path}
								shown={folders.picked}
							/>
						) : (
							<MapScreen
								authenticated={authenticated}
								boss={boss}
								layout={layout}
								now={now}
								onBack={folders.back}
								onPick={pickNode}
								rotation={rotation}
								shown={shown}
							/>
						)}
						<div aria-hidden="true" className="ct-tv" ref={tv}>
							<i className="ct-tv__black" />
							<i className="ct-tv__static" />
							<i className="ct-tv__bar" />
							<i className="ct-tv__bar ct-tv__bar--slow" />
						</div>
					</div>
					<Plating rise={rise} tier={tier} />
					<Bezel
						atRoot={folders.path.length === 0}
						on={on}
						onMap={folders.top}
						setOn={setOn}
					/>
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
				{on ? (
					<PickedCard
						authenticated={authenticated}
						boss={boss}
						folder={folder}
						nest={folders.picked}
						now={now}
						onOpenBoss={onOpenBoss}
						onOpenChange={setOpen}
						open={open}
						rotation={rotation}
						shown={shown}
					/>
				) : null}
			</section>
			{plate}
		</>
	);
}

/** The picked node's card while `open`: on the glass on a wide device, in a
 * drawer on a phone, with a button to put it away either way. A screen of
 * folders only has none. */
function PickedCard({
	authenticated,
	boss,
	folder,
	nest,
	now,
	onOpenBoss,
	onOpenChange,
	open,
	rotation,
	shown,
}: {
	authenticated: boolean;
	boss: CommunityGoalEntry | null;
	/** The folder on the glass, or null while it shows today's orders. */
	folder: Folder | null;
	/** The contract picked in that folder, if it holds any. */
	nest: NestContract | null;
	now: number | null;
	onOpenBoss: () => void;
	onOpenChange: (open: boolean) => void;
	open: boolean;
	rotation: ContractRotation | null;
	shown: MapPick;
}) {
	// Into the fight: the drawer steps aside for the boss's own window.
	const openBoss = useCallback(() => {
		onOpenChange(false);
		onOpenBoss();
	}, [onOpenBoss, onOpenChange]);
	let card: ReactNode = null;
	let title = "";
	if (folder) {
		if (nest) {
			({ title } = nest);
			card = <NestSheet authenticated={authenticated} contract={nest} />;
		}
	} else if (shown === BOSS_PICK) {
		if (boss && now !== null) {
			title = `Community goal: ${boss.definition.boss.name}`;
			card = <BossSheet entry={boss} now={now} onOpen={openBoss} />;
		}
	} else if (rotation) {
		({ title } = shown);
		card = (
			<ContractSheet
				authenticated={authenticated}
				contract={shown}
				rotation={rotation}
			/>
		);
	}
	if (card === null) {
		return null;
	}
	return (
		<Credenza desktop="inline" onOpenChange={onOpenChange} open={open}>
			<CardHolder onOpenChange={onOpenChange} open={open} title={title}>
				{card}
			</CardHolder>
		</Credenza>
	);
}
