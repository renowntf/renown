"use client";

// The recruitment drive on the recruiting office page, in the same language
// as the rest of Renown: a Mann Co. time card you punch each day, a call-up
// card for your squad, and every task as a real contract ticket with its pay
// stub, the way the Contracts tab shows them. Everything banks XP for the
// season level, and the early rewards wait in the supply crate.

import type { EarlyReward, RecruitDrive } from "@renown/game-data";
import {
	CHECK_IN_STREAKS,
	CHECK_IN_XP,
	callUpPath,
	DEFAULT_SEASON_PARTS,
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
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { SlipPay } from "./portal/contract-pay";
import { Medal } from "./portal/medal";
import { formatNumber, Meter, Rule } from "./portal/shared";
import { PunchCard } from "./punch-card";
import { playSound } from "./sound";
import type { UnboxItem } from "./unbox/unbox-items";
import { UnboxReveal } from "./unbox/unbox-reveal";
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

/** What a streak day prints on card 1, short enough for its slot. */
const STREAK_MARKS: Record<number, string> = {
	3: "+100 XP",
	7: "Early Bird",
	14: "+600 XP",
	30: "Day One",
};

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
	const got = useMemo(
		() =>
			EARLY_REWARDS.filter((reward) =>
				earlyRewardEarned(reward, drive, { steam })
			),
		[drive, steam]
	);
	const earned = got.length;
	// What comes out when the crate is opened: everything earned so far.
	const [unboxing, setUnboxing] = useState<readonly UnboxItem[] | null>(null);
	function openCrate() {
		setUnboxing(
			got.map(
				(reward): UnboxItem => ({
					art: <RewardArt number={number} reward={reward} />,
					key: reward.id,
					name: reward.label,
					note: reward.what,
					quality: "genuine",
				})
			)
		);
	}
	return (
		<section aria-labelledby="dr-crate" className="dr-crate">
			{/* The crate's front: planks in a frame, steel corners, the shipping
			    manifest pasted on and the Mann Co. stencil sprayed beside it. */}
			<header className="dr-crate__lid">
				{["tl", "tr", "bl", "br"].map((corner) => (
					<span
						aria-hidden="true"
						className="dr-crate__corner"
						data-corner={corner}
						key={corner}
					/>
				))}
				<div className="dr-crate__label">
					<h3 id="dr-crate">Opening day rewards</h3>
					<p>Handed out the day the servers open.</p>
					{earned > 0 ? (
						<button
							className="rn-btn rn-btn--sm rn-btn--go"
							data-sound="none"
							onClick={openCrate}
							type="button"
						>
							Open the crate
						</button>
					) : null}
				</div>
				<div aria-hidden="true" className="dr-crate__brand">
					<b>Mann Co.</b>
					<span>Series #0</span>
				</div>
				<p className="dr-crate__count">
					<b>
						{earned}
						<small>/{EARLY_REWARDS.length}</small>
					</b>
					<span>in the crate</span>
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
			{unboxing ? (
				<UnboxReveal
					crate={{ label: "Opening day supply crate", series: "Series #0" }}
					eyebrow="Opening day rewards"
					items={unboxing}
					onKeep={() => setUnboxing(null)}
					title="You found:"
				/>
			) : null}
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
	const nextUp = nextStreak(drive.checkIns.streak);
	const friends = drive.referrals.enlisted;
	const milestone = nextReferral(friends);
	const done = new Set(drive.done);
	const link =
		typeof window === "undefined"
			? callUpPath(drive.referrals.code)
			: `${window.location.origin}${callUpPath(drive.referrals.code)}`;

	async function checkIn(): Promise<boolean> {
		const ok = await act("check-in");
		if (ok) {
			playSound("item-paper");
			toast.success(`Punched in. +${CHECK_IN_XP} XP banked`);
		} else {
			playSound("error");
			toast.error("Could not punch in. Try again in a minute.");
		}
		return ok;
	}

	async function sendCallUp() {
		const share = navigator.share
			? () =>
					navigator.share({
						text: `Mann Co. needs mercenaries. Enlist for Renown ${DEFAULT_SEASON_PARTS.season} with my call-up:`,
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
					<h2 id="dr-title">Earn your stripes</h2>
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
				<PunchCard
					best={best}
					busy={busy}
					form="Form 30-D"
					marks={STREAK_MARKS}
					marksEveryCard={false}
					next={
						nextUp
							? `${nextUp.days - drive.checkIns.streak} more: ${nextUp.reward}`
							: "Every streak reward is yours."
					}
					number={number}
					onReport={checkIn}
					punchXp={CHECK_IN_XP}
					streak={drive.checkIns.streak}
					title="Report for duty"
					today={drive.checkIns.today}
					total={drive.checkIns.total}
				/>

				{/* ---------- The call-up: a recruitment notice to send out ---------- */}
				<article className="dr-callup">
					<header>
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
