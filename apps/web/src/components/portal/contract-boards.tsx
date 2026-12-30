"use client";

// Daily orders and weekly operations: the rotating contracts of Contracts,
// in the manner of TF2's ConTracker. Three orders a day, fresh at 00:00 UTC,
// each with one free reroll a day; five to seven operations a week, fresh on
// Tuesday 00:00 UTC, and a weekly star for finishing them all. The API
// decides what is posted and what it pays (use-contract-rotation.ts); these
// screens only show it. Two tabs of Contracts hold them (contracts-view.tsx):
//   ConTracker   the device (contracker-pda.tsx), whose map holds every
//                order and shows the one picked, and files everything else
//                Renown posts in folders beside them (contracker-folders.ts)
//   Drawer       TF2's contracts drawer (contract-drawer.tsx), the cards
//                (contract-rotation-cards.tsx) packed in it with their
//                rerolls and the clock
// The community goal stands apart, over the device. The tally on the Contracts
// tab, which every page shows, is contract-rotation-board.tsx.

import type { PortalSnapshot } from "@renown/game-data";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useTimeZone } from "@/lib/time-zone/store";
import type { RotationContract } from "../contract-rotation";
import { useClock } from "../playlist-data";
import { siteTime } from "../site-clock";
import { SkelBar, SkelFrame } from "../skeleton-bars";
import { playSound } from "../sound";
import {
	type RotationStatus,
	useContractRotation,
} from "../use-contract-rotation";
import { HOLD_MS, mapSettled } from "./contracker-map";
import { ConTracker } from "./contracker-pda";
import { ClothTag, DrawerFrame, DrawerLedger } from "./contract-drawer";
import { DailyCard, WeeklyCard, WeeklyStar } from "./contract-rotation-cards";
import { rerollBlock, weeklyRerollBlock } from "./contract-rotation-rules";
import { NothingTracked, TrackedFilter } from "./contract-track";
import { EmptyState } from "./shared";
import { useContractsDone } from "./use-contracts-done";
import { useNow } from "./use-now";
import { useTrackedOnly } from "./use-tracked-only";

import "../../styles/contracker.css";

/** The countdowns show minutes: a tick every 15 seconds is plenty. */
const CLOCK_TICK = 15_000;

/** The three daily orders on their way: each card's shape, no words. */
export function OrdersWait({ what }: { what: string }) {
	return (
		<SkelFrame className="rot-daily rot-daily--wait" label={`Posting ${what}`}>
			{[0, 1, 2].map((slot) => (
				<div className="rot-card rot-card--wait" key={slot}>
					<div className="rot-card__head">
						<SkelBar width="34%" />
					</div>
					<div className="rot-card__body">
						<SkelBar height={22} width="72%" />
						<SkelBar />
						<SkelBar width="58%" />
					</div>
				</div>
			))}
		</SkelFrame>
	);
}

function Status({
	onRetry,
	status,
	what,
}: {
	onRetry: () => void;
	status: "loading" | "missing" | "error" | "offline";
	what: string;
}) {
	if (status === "loading") {
		return <OrdersWait what={what} />;
	}
	if (status === "missing") {
		return <EmptyState title="Daily orders are not posted yet" />;
	}
	return (
		<EmptyState
			title={status === "offline" ? "No connection" : `Could not load ${what}`}
		>
			<button className="rn-btn rn-btn--sm" onClick={onRetry} type="button">
				Try again
			</button>
		</EmptyState>
	);
}

/** What the ConTracker's dark glass says when it has no orders to light: they
 * are late, not posted, or did not load. */
function GlassNotice({
	onRetry,
	status,
}: {
	onRetry: () => void;
	status: RotationStatus;
}) {
	if (status === "loading") {
		return <p>Loading today's orders</p>;
	}
	if (status === "ready" || status === "missing") {
		return <p>Daily orders are not posted yet</p>;
	}
	return (
		<>
			<p role="alert">
				{status === "offline"
					? "No connection"
					: "Could not load today's orders"}
			</p>
			<button className="rn-btn rn-btn--sm" onClick={onRetry} type="button">
				Try again
			</button>
		</>
	);
}

/** The ConTracker on its own: the map lights once the orders answer. */
export function ConTrackerDesk({
	authenticated,
	counted,
	snapshot,
}: {
	authenticated: boolean;
	/** The snapshot holds the merc's own progress. */
	counted: boolean;
	/** What the ConTracker files in its folders beside today's orders. */
	snapshot: PortalSnapshot;
}) {
	const { refresh, rotation, status } = useContractRotation(authenticated);
	// An order finished while the device is up still slams its stamp down.
	useContractsDone(rotation, authenticated);
	const [pickedId, setPickedId] = useState<string | null>(null);
	const clock = useClock();
	// The device powers on once the orders have answered, so its screen
	// lights on the page it keeps; until then it waits in its place with a
	// dark glass, HOLD_MS at most. Once on it stays on: signing in or out
	// reloads the orders under a lit screen.
	const settled = mapSettled(status);
	const [powered, setPowered] = useState(false);
	useEffect(() => {
		const late = window.setTimeout(
			() => setPowered(true),
			settled ? 0 : HOLD_MS
		);
		return () => window.clearTimeout(late);
	}, [settled]);
	const on = powered || settled;
	const shown = status === "ready" ? rotation : null;
	return (
		<div className="ct-desk">
			<ConTracker
				authenticated={authenticated}
				counted={counted}
				finished={on && shown ? shown.finished : null}
				notice={
					on ? <GlassNotice onRetry={refresh} status={status} /> : undefined
				}
				now={clock === null ? null : siteTime(clock)}
				onPick={setPickedId}
				pickedId={pickedId}
				rotation={on ? shown : null}
				snapshot={snapshot}
			/>
		</div>
	);
}

/** The contracts drawer on its own tab: today's orders and the week's
 * operations, the rerolls and the clocks. */
export function ContractDrawerBoard({
	authenticated,
}: {
	authenticated: boolean;
}) {
	const zone = useTimeZone();
	const { refresh, reroll, rerolling, rotation, status, track, tracking } =
		useContractRotation(authenticated);
	const [filterOn, setFilterOn] = useTrackedOnly();
	const now = useNow(CLOCK_TICK);
	const fresh = useContractsDone(rotation, authenticated);
	const [rerolled, setRerolled] = useState<ReadonlySet<string>>(
		() => new Set()
	);
	// A link to /contracts#weekly-operations lands on the week's pocket once
	// the orders are drawn; #daily-orders is the top of the drawer already.
	const ready = status === "ready";
	useEffect(() => {
		if (ready && window.location.hash === "#weekly-operations") {
			document
				.getElementById("weekly-operations")
				?.scrollIntoView({ behavior: "smooth", block: "start" });
		}
	}, [ready]);

	async function swap(contract: RotationContract) {
		const result = await reroll(contract.id);
		if (result.ok) {
			playSound("item-paper");
			setRerolled(new Set([result.contract.id]));
			const isWeekly = rotation?.weekly.contracts.includes(contract);
			toast.success(
				`New ${isWeekly ? "operation" : "order"}: ${result.contract.title}`
			);
		} else {
			playSound("error");
			toast.error(result.reason);
		}
	}

	async function pin(contract: RotationContract) {
		const result = await track(contract.id, !contract.tracked);
		if (result.ok) {
			playSound("item-paper");
		} else {
			playSound("error");
			toast.error(result.reason);
		}
	}

	if (!(rotation && ready)) {
		return (
			<div className="ct-drawer-tab">
				<DrawerFrame>
					<section
						aria-label="Daily orders"
						className="rot ct-pocket"
						id="daily-orders"
					>
						<ClothTag note="3 a day">Daily orders</ClothTag>
						<Status
							onRetry={refresh}
							status={status === "ready" ? "error" : status}
							what="today's orders"
						/>
					</section>
				</DrawerFrame>
			</div>
		);
	}

	const { daily, weekly } = rotation;
	const block = rerollBlock(authenticated, rotation, zone);
	const weeklyBlock = weeklyRerollBlock(authenticated, rotation);
	const weeklyDone = weekly.contracts.filter(
		(contract) => contract.done
	).length;
	// The Tracked filter: signed out nothing is tracked, so it stays off.
	const trackedOnly = authenticated && filterOn;
	const shows = (contract: RotationContract) =>
		!trackedOnly || contract.tracked;
	const orders = daily.contracts.filter(shows);
	const operations = weekly.contracts.filter(shows);
	const trackedCount = [...daily.contracts, ...weekly.contracts].filter(
		(contract) => contract.tracked
	).length;
	const onTrack = authenticated ? pin : null;

	return (
		<div className="ct-drawer-tab">
			<DrawerFrame
				foot={
					<DrawerLedger
						authenticated={authenticated}
						now={now}
						rotation={rotation}
					/>
				}
				tools={
					authenticated ? (
						<TrackedFilter
							count={trackedCount}
							on={trackedOnly}
							onChange={setFilterOn}
						/>
					) : null
				}
			>
				{trackedOnly && trackedCount === 0 ? (
					<NothingTracked onShowAll={() => setFilterOn(false)} />
				) : null}
				{trackedOnly && orders.length === 0 ? null : (
					<section
						aria-label="Daily orders"
						className="rot ct-pocket ct-pocket--daily"
						id="daily-orders"
					>
						<ClothTag note={`${daily.contracts.length} a day`}>
							Daily orders
						</ClothTag>
						{daily.contracts.length === 0 ? (
							<EmptyState title="No orders today" />
						) : (
							<ul className="rot-daily">
								{orders.map((contract) => (
									<DailyCard
										authenticated={authenticated}
										block={block}
										busy={rerolling !== null}
										contract={contract}
										fresh={fresh.has(contract.id)}
										index={daily.contracts.indexOf(contract)}
										key={contract.id}
										onReroll={swap}
										onTrack={onTrack}
										picked={false}
										rerolled={rerolled.has(contract.id)}
										tracking={tracking !== null}
									/>
								))}
							</ul>
						)}
					</section>
				)}

				{operations.length > 0 ? (
					<section
						aria-label="Weekly operations"
						className="rot ct-pocket ct-pocket--weekly"
						id="weekly-operations"
					>
						<ClothTag
							note={
								authenticated
									? `${weeklyDone} of ${weekly.contracts.length} done`
									: `${weekly.contracts.length} this week`
							}
						>
							Weekly operations
						</ClothTag>
						<ul className="rot-weekly">
							{operations.map((contract) => (
								<WeeklyCard
									authenticated={authenticated}
									block={weeklyBlock}
									busy={rerolling !== null}
									contract={contract}
									fresh={fresh.has(contract.id)}
									key={contract.id}
									onReroll={swap}
									onTrack={onTrack}
									picked={false}
									rerolled={rerolled.has(contract.id)}
									tracking={tracking !== null}
								/>
							))}
						</ul>
						{trackedOnly ? null : (
							<WeeklyStar authenticated={authenticated} rotation={rotation} />
						)}
					</section>
				) : null}
			</DrawerFrame>
		</div>
	);
}
