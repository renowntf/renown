"use client";

// Daily orders and weekly operations: the rotating contracts at the top of
// Contracts, in the manner of TF2's ConTracker. Three orders a day, fresh at
// 00:00 UTC, each with one free reroll a day; five to seven operations a
// week, fresh on Tuesday 00:00 UTC, and a weekly star for finishing them all.
// The API decides what is posted and what it pays (use-contract-rotation.ts);
// this screen only shows it. The cards: contract-rotation-cards.tsx.

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { dailyDone, type RotationContract } from "../contract-rotation";
import { playSound } from "../sound";
import { useContractRotation } from "../use-contract-rotation";
import { DailyCard, WeeklyCard, WeeklyStar } from "./contract-rotation-cards";
import { Countdown } from "./contract-rotation-parts";
import { rerollBlock, rerollNote } from "./contract-rotation-rules";
import { EmptyState, Rule } from "./shared";
import { useContractsDone } from "./use-contracts-done";
import { useNow } from "./use-now";

/** The countdowns show minutes: a tick every 15 seconds is plenty. */
const CLOCK_TICK = 15_000;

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
		return (
			<ul aria-busy="true" className="rot-daily rot-daily--wait">
				{[0, 1, 2].map((slot) => (
					<li className="rot-card rot-card--wait" key={slot}>
						<p className="rot-card__head">
							<span>Order {slot + 1}</span>
						</p>
						<div className="rot-card__body">
							<p className="rot-card__objective">Posting {what}</p>
						</div>
					</li>
				))}
			</ul>
		);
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
}: {
	authenticated: boolean;
}) {
	const { refresh, reroll, rerolling, rotation, status } =
		useContractRotation(authenticated);
	const now = useNow(CLOCK_TICK);
	const fresh = useContractsDone(rotation, authenticated);
	const [rerolled, setRerolled] = useState<ReadonlySet<string>>(
		() => new Set()
	);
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

	if (!(rotation && status === "ready")) {
		return (
			<section aria-label="Daily orders" className="rot" id="daily-orders">
				<Rule note="3 a day">Daily orders</Rule>
				<Status
					onRetry={refresh}
					status={status === "ready" ? "error" : status}
					what="today's orders"
				/>
			</section>
		);
	}

	const { daily, weekly } = rotation;
	const block = rerollBlock(authenticated, rotation);
	const done = dailyDone(rotation);
	const weeklyDone = weekly.contracts.filter(
		(contract) => contract.done
	).length;

	return (
		<>
			<section aria-label="Daily orders" className="rot" id="daily-orders">
				<Rule note={`${daily.contracts.length} a day`}>Daily orders</Rule>
				<div className="rot-bar">
					<Countdown at={daily.resetsAt} lead="New orders in" now={now} />
					{authenticated ? (
						<>
							<p
								className={`rot-plate ${done === daily.contracts.length && done > 0 ? "is-done" : ""}`}
							>
								<small>Done today</small>
								<b>
									{done} of {daily.contracts.length}
								</b>
							</p>
							<p
								className="rot-plate"
								title="One free reroll a day. Contract Rerolls from the Mann Co. Catalog or daily duty give more."
							>
								<small>Rerolls</small>
								<b>{rerollNote(daily)}</b>
							</p>
						</>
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
							/>
						))}
					</ul>
					<WeeklyStar authenticated={authenticated} rotation={rotation} />
				</section>
			) : null}
		</>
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
