"use client";

// The ConTracker: TF2's contract PDA from Jungle Inferno, in the game's own
// art (public/assets/tf2/contracker/, read from the game's files). Its screen
// is the game's contract map (contracker-screen.tsx): every posted contract a
// node, the daily orders in one chain, the weekly operations in a second, and
// the community boss on top while a fight runs. Picking a node opens what it
// is, the way the game opens a contract over its map: on the glass beside the
// map on a wide device, in a drawer that slides up on a phone (Credenza). It
// is the contract's card, or the boss's card with the way into the fight
// (contracker-sheet.tsx). The keys never open the drawer. Under the screen sit
// the game's own keys and switch (TF2's questmappanel.res, art from its
// cyoa_pda_button and cyoa_pda_switch textures): Map goes back to the whole
// map, the paw ticket opens the store where contract bars are spent, the
// meter's needle shows how far along the picked node is, the Power switch
// turns the device off and on, and the lamp burns while you are signed in. Where
// the nodes sit and which icon each wears: contracker-map.ts. How it powers
// on, hisses, flashes and pings, with the game's sounds: contracker-power.ts.
// Styles: styles/rotation/contracker-pda.css, contracker-screen.css,
// contracker-power.css and contracker-drawer.css.

import {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaTitle,
} from "@renown/ui/components/credenza";
import Link from "next/link";
import {
	type Dispatch,
	type MouseEvent,
	type ReactNode,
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
import { TAB_ROUTES } from "./portal-routes";
import { progressPercent } from "./shared";

const ART = "/assets/tf2/contracker";

/** The game's PDA frame, laid over the screen. */
const FRAME = (
	// biome-ignore lint/performance/noImgElement: the game's PDA frame
	<img
		alt=""
		className="ct-dev__frame"
		height={606}
		src={`${ART}/pda.webp`}
		width={956}
	/>
);

/** The device before it knows its page: the frame with a dark glass, so the
 * page under it holds its place. Called, not mounted, from ConTracker: the
 * same section and frame carry on when the screen comes on. */
function offDevice() {
	return (
		<section aria-hidden="true" className="ct-dev is-off" id="contracker">
			<div className="ct-dev__body">
				<div className="ct-dev__screen">
					<div className="ct-tv">
						<i className="ct-tv__black" />
					</div>
				</div>
				{FRAME}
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
	rotation,
	waiting = false,
}: {
	authenticated: boolean;
	/** The community goal running now, or null. */
	boss: CommunityGoalEntry | null;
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
	// The phone's drawer. A wide device shows the card on its glass anyway.
	const [open, setOpen] = useState(false);
	// A node on the map opens its card, as a contract opens over the game's.
	const pickNode = useCallback(
		(id: string) => {
			onPick(id);
			setOpen(true);
		},
		[onPick]
	);
	const daily = rotation?.daily.contracts ?? [];
	const weekly = rotation?.weekly.contracts ?? [];
	const shown = shownPick(pickedId, [...daily, ...weekly], boss !== null);
	if (shown === null) {
		return waiting ? offDevice() : null;
	}
	const layout = mapLayout(daily.length, weekly.length, boss !== null);
	const needle = on ? needleOf(authenticated, shown, boss, now) : null;
	const home = shownPick(null, [...daily, ...weekly], boss !== null);
	let homeId: string | null = null;
	if (home !== shown && home !== null) {
		homeId = home === BOSS_PICK ? BOSS_PICK : home.id;
	}

	return (
		<section
			aria-label="ConTracker"
			className="ct-dev"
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
						onPick={pickNode}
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
				{FRAME}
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
			{on ? (
				<PickedCard
					authenticated={authenticated}
					boss={boss}
					now={now}
					onOpenBoss={onOpenBoss}
					onOpenChange={setOpen}
					open={open}
					rotation={rotation}
					shown={shown}
				/>
			) : null}
		</section>
	);
}

/** The picked node's card: on the glass on a wide device, in a drawer on a
 * phone while `open`, with the game's button to put it away. */
function PickedCard({
	authenticated,
	boss,
	now,
	onOpenBoss,
	onOpenChange,
	open,
	rotation,
	shown,
}: {
	authenticated: boolean;
	boss: CommunityGoalEntry | null;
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
	if (shown === BOSS_PICK) {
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
			<CredenzaContent className="ct-pull">
				<CredenzaTitle className="sr-only">{title}</CredenzaTitle>
				{card}
				<CredenzaClose className="ct-pull__close">Close</CredenzaClose>
			</CredenzaContent>
		</Credenza>
	);
}
