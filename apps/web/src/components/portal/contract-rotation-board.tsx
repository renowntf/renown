"use client";

// Daily orders and weekly operations: the rotating contracts at the top of
// Contracts, in the manner of TF2's ConTracker. Three orders a day, fresh at
// 00:00 UTC, each with one free reroll a day; five to seven operations a
// week, fresh on Tuesday 00:00 UTC, and a weekly star for finishing them all.
// The API decides what is posted and what it pays (use-contract-rotation.ts);
// this screen only shows it. The cards: contract-rotation-cards.tsx, pinned
// in a contracts drawer under the ConTracker (contracker-pda.tsx), whose map
// holds them all, with the live community boss on top, and shows the one
// picked. The device files everything else Renown posts in folders beside
// them (contracker-folders.ts).

import type { PortalSnapshot } from "@renown/game-data";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";

import type { GoalHandle } from "../community/community-goal-board";
import { headlineGoal } from "../community/goal-card-pick";
import { dailyDone, type RotationContract } from "../contract-rotation";
import { useClock } from "../playlist-data";
import { SkelBar, SkelFrame } from "../skeleton-bars";
import { playSound } from "../sound";
import { useContractRotation } from "../use-contract-rotation";
import { HOLD_MS, mapSettled } from "./contracker-map";
import { ConTracker } from "./contracker-pda";
import { ConTrackerTally } from "./contracker-sheet";
import { DailyCard, WeeklyCard, WeeklyStar } from "./contract-rotation-cards";
import { Countdown } from "./contract-rotation-parts";
import {
	REROLL_SOURCES,
	rerollBlock,
	rerollNote,
} from "./contract-rotation-rules";
import { EmptyState, Rule } from "./shared";
import { useContractsDone } from "./use-contracts-done";
import { useNow } from "./use-now";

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

export function ContractRotationBoard({
	authenticated,
	goal = null,
	snapshot,
}: {
	authenticated: boolean;
	/** The community goal feed: its running boss joins the ConTracker. */
	goal?: GoalHandle | null;
	/** What the ConTracker files in its folders beside today's orders. */
	snapshot: PortalSnapshot;
}) {
	const { refresh, reroll, rerolling, rotation, status } =
		useContractRotation(authenticated);
	const now = useNow(CLOCK_TICK);
	const fresh = useContractsDone(rotation, authenticated);
	const [rerolled, setRerolled] = useState<ReadonlySet<string>>(
		() => new Set()
	);
	const [pickedId, setPickedId] = useState<string | null>(null);
	const clock = useClock();
	const boss = goal && clock !== null ? headlineGoal(goal.feed, clock) : null;
	// The device powers on once the orders and the boss feed have both
	// answered, so its screen lights on the page it keeps; until then it
	// waits in its place with a dark glass, HOLD_MS at most. Once on it
	// stays on: signing in or out reloads the orders under a lit screen.
	const settled = mapSettled(status, goal ? goal.feed.load : null);
	const [powered, setPowered] = useState(false);
	useEffect(() => {
		const late = window.setTimeout(
			() => setPowered(true),
			settled ? 0 : HOLD_MS
		);
		return () => window.clearTimeout(late);
	}, [settled]);
	const on = powered || settled;
	// A link to /contracts#daily-orders lands here once the orders are drawn.
	const ready = status === "ready";
	useEffect(() => {
		if (ready && window.location.hash === "#daily-orders") {
			document
				.getElementById("daily-orders")
				?.scrollIntoView({ behavior: "smooth", block: "start" });
		}
	}, [ready]);

	async function swap(contract: RotationContract) {
		const result = await reroll(contract.id);
		if (result.ok) {
			playSound("item-paper");
			setRerolled(new Set([result.contract.id]));
			toast.success(`New order: ${result.contract.title}`);
		} else {
			playSound("error");
			toast.error(result.reason);
		}
	}

	const device = (shown: typeof rotation) => (
		<ConTracker
			authenticated={authenticated}
			boss={on ? boss : null}
			finished={on && shown ? shown.finished : null}
			now={clock}
			onOpenBoss={goal?.open ?? noop}
			onPick={setPickedId}
			pickedId={pickedId}
			rotation={on ? shown : null}
			snapshot={snapshot}
			waiting={!on}
		/>
	);

	if (!(rotation && status === "ready")) {
		return (
			<Desk device={device(null)}>
				<section aria-label="Daily orders" className="rot" id="daily-orders">
					<Rule note="3 a day">Daily orders</Rule>
					<Status
						onRetry={refresh}
						status={status === "ready" ? "error" : status}
						what="today's orders"
					/>
				</section>
			</Desk>
		);
	}

	const { daily, weekly } = rotation;
	const block = rerollBlock(authenticated, rotation);
	const done = dailyDone(rotation);
	const weeklyDone = weekly.contracts.filter(
		(contract) => contract.done
	).length;

	return (
		<Desk device={device(rotation)}>
			<div className="ct-drawer">
				<section aria-label="Daily orders" className="rot" id="daily-orders">
					<Rule note={`${daily.contracts.length} a day`}>Daily orders</Rule>
					<div className="rot-bar">
						<Countdown at={daily.resetsAt} lead="New orders in" now={now} />
						{authenticated ? (
							<p className="rot-plate" title={REROLL_SOURCES}>
								<small>Rerolls</small>
								<b>{rerollNote(daily)}</b>
							</p>
						) : (
							<p className="rot-plate rot-plate--note">
								<b>Sign in to track progress and reroll</b>
							</p>
						)}
					</div>
					{daily.contracts.length === 0 ? (
						<EmptyState title="No orders today" />
					) : (
						<ul className="rot-daily">
							{daily.contracts.map((contract, index) => (
								<DailyCard
									authenticated={authenticated}
									block={block}
									busy={rerolling !== null}
									contract={contract}
									fresh={fresh.has(contract.id)}
									index={index}
									key={contract.id}
									onReroll={swap}
									picked={contract.id === pickedId}
									rerolled={rerolled.has(contract.id)}
								/>
							))}
						</ul>
					)}
				</section>

				{weekly.contracts.length > 0 ? (
					<section
						aria-label="Weekly operations"
						className="rot"
						id="weekly-operations"
					>
						<Rule
							note={
								authenticated
									? `${weeklyDone} of ${weekly.contracts.length} done`
									: `${weekly.contracts.length} this week`
							}
						>
							Weekly operations
						</Rule>
						<div className="rot-bar">
							<Countdown
								at={weekly.resetsAt}
								lead="New operations in"
								now={now}
								weekly
							/>
						</div>
						<ul className="rot-weekly">
							{weekly.contracts.map((contract) => (
								<WeeklyCard
									authenticated={authenticated}
									contract={contract}
									fresh={fresh.has(contract.id)}
									key={contract.id}
									picked={contract.id === pickedId}
								/>
							))}
						</ul>
						<WeeklyStar authenticated={authenticated} rotation={rotation} />
					</section>
				) : null}

				{authenticated ? (
					<ConTrackerTally
						dailyDone={done}
						dailyTotal={daily.contracts.length}
						weeklyDone={weeklyDone}
						weeklyTotal={weekly.contracts.length}
					/>
				) : null}
			</div>
		</Desk>
	);
}

function noop() {
	// No community goal feed: the boss never shows, so nothing opens.
}

/** The ConTracker on top, the contract cards in their drawer under it. */
function Desk({
	children,
	device,
}: {
	children: ReactNode;
	device: ReactNode;
}) {
	return (
		<div className="ct-desk">
			{device}
			{children}
		</div>
	);
}

/** The Contracts tab's tally: daily orders done today, as "2/3". Nothing
 * when signed out or before the orders load. */
export function ContractsTally({
	authenticated,
	dock = false,
}: {
	authenticated: boolean;
	dock?: boolean;
}) {
	const { rotation } = useContractRotation(authenticated, authenticated);
	if (!(authenticated && rotation) || rotation.daily.contracts.length === 0) {
		return null;
	}
	const done = dailyDone(rotation);
	const total = rotation.daily.contracts.length;
	const label = `${done} of ${total} daily orders done today`;
	return (
		<span
			aria-label={label}
			className={`rot-tally ${dock ? "rot-tally--dock" : ""} ${done >= total ? "is-done" : ""}`}
			role="img"
			title={label}
		>
			{done}/{total}
		</span>
	);
}
