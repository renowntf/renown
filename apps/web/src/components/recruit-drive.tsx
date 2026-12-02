"use client";

// The recruitment drive on the recruiting office page, in the same language
// as the rest of Renown: a duty roster you stamp in on each day, a call-up
// card for your squad, and every task as a real contract ticket with its pay
// stub, the way the Contracts tab shows them. Everything banks XP for the
// Season 0 level, and the early rewards wait in the supply crate.

import type { EarlyReward, RecruitDrive } from "@renown/game-data";
import {
	CHECK_IN_STREAKS,
	CHECK_IN_XP,
	callUpPath,
	EARLY_REWARDS,
	earlyRewardEarned,
	GENUINE_GREEN,
	getCasualProgression,
	nextReferral,
	nextStreak,
	RECRUIT_ORDERS,
	REFERRAL_MILESTONES,
	REFERRAL_STEAM_XP,
	REFERRAL_XP,
	recruitXp,
} from "@renown/game-data";
import type { Route } from "next";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { Medal } from "./portal/medal";
import { formatNumber, Meter, Rule, SlipPay } from "./portal/shared";
import { playSound } from "./sound";
import type { DriveAction } from "./use-recruit-drive";

type Pay = { badge: string; bonusXp: number; cosmetic: string; title: string };

const NO_PAY: Pay = { badge: "", bonusXp: 0, cosmetic: "", title: "" };

/** One contract ticket, exactly as the Contracts tab draws them. */
function Ticket({
	done,
	extra,
	goal,
	line,
	pay,
	title,
	value,
}: {
	done: boolean;
	extra?: ReactNode;
	/** With a goal over 1, a meter shows the count. */
	goal?: number;
	line: string;
	pay: Pay;
	title: string;
	value?: number;
}) {
	return (
		<li className={`rn-slip ${done ? "is-done" : ""}`}>
			<div className="rn-slip__body">
				<b>{title}</b>
				<span>{line}</span>
				{goal && goal > 1 ? (
					<>
						<Meter max={goal} value={Math.min(value ?? 0, goal)} />
						<small>
							{formatNumber(Math.min(value ?? 0, goal))} of {formatNumber(goal)}
						</small>
					</>
				) : null}
				{extra}
			</div>
			<SlipPay reward={pay} />
			{done ? <span className="rn-stamp">Paid</span> : null}
		</li>
	);
}

/** The week on the duty roster: seven days on a clipboard. A day you
 * reported for has the red PRESENT stamp; today waits for yours. */
function DutyRoster({
	busy,
	onReport,
	streak,
	today,
	total,
}: {
	busy: boolean;
	onReport: () => void;
	streak: number;
	today: boolean;
	total: number;
}) {
	// Days already stamped this week of seven, today included once reported.
	const stamped = streak === 0 ? 0 : ((streak - 1) % 7) + 1;
	const week = Math.floor(Math.max(0, streak - 1) / 7) + 1;
	const todayIndex = today ? stamped - 1 : stamped % 7;
	const next = nextStreak(streak);
	return (
		<article className="dr-roster">
			<span aria-hidden="true" className="dr-roster__clip" />
			<header className="dr-roster__head">
				<p>Duty roster · Week {week}</p>
				<h3>Report for duty</h3>
				<span>
					+{CHECK_IN_XP} XP a day. {streak} in a row, {total} in all.
				</span>
			</header>
			<ol aria-label={`${streak} days in a row`} className="dr-days">
				{Array.from({ length: 7 }, (_, day) => {
					let state = "ahead";
					if (day < stamped && !(day === todayIndex && !today)) {
						state = "present";
					}
					if (day === todayIndex && !today) {
						state = "today";
					}
					return (
						// biome-ignore lint/suspicious/noArrayIndexKey: fixed days
						<li data-state={state} key={day}>
							<span className="dr-day__label">Day {day + 1}</span>
							{state === "present" ? (
								<span className="dr-day__stamp">
									<span className="dr-day__long">Present</span>
									<span aria-hidden="true" className="dr-day__short">
										In
									</span>
								</span>
							) : null}
							{state === "today" ? (
								<button
									className="dr-day__go"
									disabled={busy}
									onClick={onReport}
									type="button"
								>
									Stamp in
									<small>+{CHECK_IN_XP} XP</small>
								</button>
							) : null}
							{state === "ahead" ? (
								<span className="dr-day__xp">+{CHECK_IN_XP}</span>
							) : null}
						</li>
					);
				})}
			</ol>
			<p className="dr-roster__foot">
				{today ? "Reported for today. Back tomorrow. " : ""}
				{next
					? `${next.days - streak} more ${next.days - streak === 1 ? "day" : "days"} in a row: ${next.reward}.`
					: "Every streak reward is yours."}
			</p>
		</article>
	);
}

/** An early reward's picture, by what it is. */
function RewardArt({
	number,
	reward,
}: {
	number: string;
	reward: EarlyReward;
}) {
	switch (reward.kind) {
		case "badge":
		case "medal":
			return <Medal badge={reward.label} />;
		case "title":
			// TF2's Name Tag: a brass-holed paper tag with the title on it.
			return (
				<span className="dr-tag">
					<i aria-hidden="true" />
					{reward.label}
				</span>
			);
		case "banner":
			return (
				<span className="dr-banner">
					<Image alt="" fill sizes="120px" src="/assets/update/hero.webp" />
				</span>
			);
		case "plate":
			return (
				<span className="dr-plate">
					<small>Recruit</small>
					{number}
				</span>
			);
		default:
			return null;
	}
}

/** Opening day's supply crate: every early reward, earned or still to earn,
 * in Genuine quality. */
function OpeningDayCrate({
	drive,
	number,
	steam,
}: {
	drive: RecruitDrive;
	number: string;
	steam: boolean;
}) {
	const earned = EARLY_REWARDS.filter((reward) =>
		earlyRewardEarned(reward, drive, { steam })
	).length;
	return (
		<section aria-labelledby="dr-crate" className="dr-crate">
			<header className="dr-crate__lid">
				<span aria-hidden="true" className="dr-crate__stencil">
					Mann Co. supply crate
				</span>
				<h3 id="dr-crate">Opening day rewards</h3>
				<p>
					{earned} of {EARLY_REWARDS.length} in the crate. Everything here is
					Genuine quality and handed out the day the servers open. None of it is
					ever sold.
				</p>
			</header>
			<ul className="dr-crate__slots">
				{EARLY_REWARDS.map((reward) => {
					const got = earlyRewardEarned(reward, drive, { steam });
					return (
						<li data-got={got} key={reward.id} title={reward.what}>
							<span className="dr-crate__art">
								<RewardArt number={number} reward={reward} />
							</span>
							<b style={{ color: got ? GENUINE_GREEN : undefined }}>
								{reward.label}
							</b>
							<small>{got ? reward.what : reward.how}</small>
						</li>
					);
				})}
			</ul>
		</section>
	);
}

/** What a friends milestone pays, read from the early rewards. */
function friendsPay(friends: number): Pay {
	const reward = EARLY_REWARDS.find(
		(entry) => entry.rule.kind === "friends" && entry.rule.friends === friends
	);
	if (!reward) {
		return NO_PAY;
	}
	return reward.kind === "badge" || reward.kind === "medal"
		? { ...NO_PAY, badge: reward.label }
		: { ...NO_PAY, title: reward.label };
}

export function RecruitDriveBoard({
	act,
	busy,
	drive,
	number,
	steam,
}: {
	act: (action: DriveAction) => Promise<boolean>;
	busy: boolean;
	drive: RecruitDrive;
	/** The merc's recruit number as printed, "No. 0128". */
	number: string;
	/** Whether the enlisted account has Steam. */
	steam: boolean;
}) {
	const banked = recruitXp(drive);
	// The XP is paid in on opening day: the season level it is worth now.
	const dayOneLevel = getCasualProgression(banked).level;
	const best = Math.max(drive.checkIns.best, drive.checkIns.streak);
	const friends = drive.referrals.enlisted;
	const milestone = nextReferral(friends);
	const done = new Set(drive.done);
	const link =
		typeof window === "undefined"
			? callUpPath(drive.referrals.code)
			: `${window.location.origin}${callUpPath(drive.referrals.code)}`;

	async function checkIn() {
		const ok = await act("check-in");
		if (ok) {
			playSound("item-paper");
			toast.success(`Present. +${CHECK_IN_XP} XP banked`);
		} else {
			playSound("error");
			toast.error("Could not report in. Try again in a minute.");
		}
	}

	async function sendCallUp() {
		const share = navigator.share
			? () =>
					navigator.share({
						text: "Mann Co. needs mercenaries. Enlist for Renown Season 0 with my call-up:",
						title: "Renown call-up",
						url: link,
					})
			: () => navigator.clipboard.writeText(link);
		try {
			await share();
		} catch {
			toast.error("Could not send it. Copy the link yourself.");
			return;
		}
		playSound("item-paper");
		if (!navigator.share) {
			toast.success("Call-up link copied");
		}
		if (!done.has("call-up")) {
			await act("call-up");
		}
	}

	return (
		<section aria-labelledby="dr-title" className="dr" id="drive">
			<header className="dr-head">
				<div>
					<p className="rn-eyebrow">Mann Co. recruitment drive</p>
					<h2 id="dr-title">Earn your stripes before day one</h2>
					<p className="dr-head__lead">
						Every contract below banks XP, paid into your Season 0 level the day
						the servers open, with every badge and title you earn here.
					</p>
				</div>
				<div className="dr-bank">
					<span>XP banked</span>
					<b>{formatNumber(banked)}</b>
					<small>
						{dayOneLevel > 1
							? `Season level ${dayOneLevel} on day one`
							: "Paid out on opening day"}
					</small>
				</div>
			</header>

			<div className="dr-top">
				<DutyRoster
					busy={busy}
					onReport={() => void checkIn()}
					streak={drive.checkIns.streak}
					today={drive.checkIns.today}
					total={drive.checkIns.total}
				/>

				{/* ---------- The call-up: a recruitment notice to send out ---------- */}
				<article className="dr-callup">
					<header>
						<p>Call-up notice · {number}</p>
						<h3>Bring your squad</h3>
						<span>
							+{formatNumber(REFERRAL_XP)} XP for each friend who enlists with
							your link, +{formatNumber(REFERRAL_STEAM_XP)} more when they link
							Steam.
						</span>
					</header>
					<div className="dr-callup__count">
						<b>{friends}</b>
						<span>
							{friends === 1 ? "friend" : "friends"} enlisted
							{drive.referrals.steam > 0
								? `, ${drive.referrals.steam} with Steam`
								: ""}
						</span>
					</div>
					{milestone ? (
						<span className="dr-callup__meter">
							<Meter max={milestone.friends} value={friends} />
							<small>
								{milestone.friends - friends} more: {milestone.reward}
							</small>
						</span>
					) : null}
					<div className="dr-callup__link">
						<input
							aria-label="Your call-up link"
							className="rn-input"
							onFocus={(event) => event.currentTarget.select()}
							readOnly
							value={link}
						/>
						<button
							className="rn-btn rn-btn--go"
							onClick={() => void sendCallUp()}
							type="button"
						>
							Send call-up
						</button>
					</div>
				</article>
			</div>

			<section aria-label="Enlistment contracts">
				<Rule note={`${done.size} of ${RECRUIT_ORDERS.length} paid`}>
					Enlistment contracts
				</Rule>
				<ul className="rn-slips ct-season">
					{RECRUIT_ORDERS.map((order) => {
						const paid = done.has(order.id);
						return (
							<Ticket
								done={paid}
								extra={
									paid ? null : (
										<small className="dr-how">
											{order.how}
											{order.href ? (
												<>
													{" "}
													<Link
														className="rn-textlink"
														href={order.href as Route}
														onClick={() => {
															if (order.id === "season-update") {
																void act("season-update");
															}
														}}
													>
														Go
													</Link>
												</>
											) : null}
										</small>
									)
								}
								key={order.id}
								line={order.task}
								pay={{ ...NO_PAY, bonusXp: order.xp }}
								title={order.title}
							/>
						);
					})}
				</ul>
			</section>

			<section aria-label="Duty streak contracts">
				<Rule note={`Best streak ${best} ${best === 1 ? "day" : "days"}`}>
					Duty streaks
				</Rule>
				<ul className="rn-slips ct-season">
					{CHECK_IN_STREAKS.map((entry) => (
						<Ticket
							done={best >= entry.days}
							goal={entry.days}
							key={entry.days}
							line={`Report for duty ${entry.days} days in a row. Pays ${entry.reward}.`}
							pay={{ ...NO_PAY, bonusXp: entry.xp }}
							title={`${entry.days}-day tour`}
							value={best}
						/>
					))}
				</ul>
			</section>

			<section aria-label="Call-up contracts">
				<Rule note={`${friends} enlisted`}>Call-up contracts</Rule>
				<ul className="rn-slips ct-season">
					{REFERRAL_MILESTONES.map((entry) => (
						<Ticket
							done={friends >= entry.friends}
							goal={entry.friends}
							key={entry.friends}
							line={`Bring in ${entry.friends} ${entry.friends === 1 ? "friend" : "friends"} with your call-up link. Pays: ${entry.reward}.`}
							pay={friendsPay(entry.friends)}
							title={
								entry.friends === 1
									? "First recruit"
									: `Squad of ${entry.friends}`
							}
							value={friends}
						/>
					))}
				</ul>
			</section>

			<OpeningDayCrate drive={drive} number={number} steam={steam} />
		</section>
	);
}
