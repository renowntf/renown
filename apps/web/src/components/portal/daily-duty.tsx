"use client";

// Daily duty in the portal: the same Mann Co. punch card as the waitlist
// drive, now the reason to come back every day. Punch in here, or clear a
// wave in game and the day punches itself. Star days pay on every card.

import type { DailyDuty } from "@renown/game-data";
import {
	DUTY_MAX_SLIPS,
	DUTY_PUNCH_BARS,
	DUTY_PUNCH_XP,
	DUTY_STREAK_REWARDS,
	dutyMarks,
	dutyPunchXp,
	formatBars,
	nextDutyReward,
} from "@renown/game-data";
import { useEffect } from "react";
import { toast } from "sonner";
import { LinkSteamPanel } from "../link-steam-panel";
import { CARD_DAYS, PunchCard } from "../punch-card";
import { playSound } from "../sound";
import { useDailyDuty } from "../use-daily-duty";
import { Meter, Rule } from "./shared";

const MARKS = dutyMarks();

function nextLine(duty: DailyDuty): string {
	const next = nextDutyReward(duty.streak);
	if (!next) {
		return "";
	}
	// daysLeft counts punches still to make, today's included when it is open.
	if (next.daysLeft === 1) {
		return duty.today
			? `Tomorrow: ${next.reward.reward}`
			: `Today's punch: ${next.reward.reward}`;
	}
	return `${next.daysLeft} more: ${next.reward.reward}`;
}

/** Late Slips held, as paper slips on the stub, and the double XP if on. */
function StubExtra({ duty }: { duty: DailyDuty }) {
	const hours = duty.boostUntil
		? Math.ceil((Date.parse(duty.boostUntil) - Date.now()) / 3_600_000)
		: 0;
	return (
		<>
			<p
				className="pc-stub__slips"
				title="A Late Slip saves your streak on a missed day. You get one on day 10 of every card."
			>
				{Array.from({ length: DUTY_MAX_SLIPS }, (_, index) => (
					<i
						aria-hidden="true"
						data-held={index < duty.slips}
						// biome-ignore lint/suspicious/noArrayIndexKey: fixed slots
						key={index}
					/>
				))}
				<span>
					{duty.slips} Late {duty.slips === 1 ? "Slip" : "Slips"}
				</span>
			</p>
			{duty.rerolls > 0 ? (
				<p
					className="pc-stub__slips"
					title="Swap one daily or weekly contract for a new one."
				>
					<span>
						{duty.rerolls} Contract {duty.rerolls === 1 ? "Reroll" : "Rerolls"}
					</span>
				</p>
			) : null}
			{hours > 0 ? (
				<p className="pc-stub__boost">2x XP · {hours} h left</p>
			) : null}
		</>
	);
}

/** The star days as contract tickets, as the rest of Contracts draws them:
 *  progress on this card, and a Paid stamp once punched. They come round
 *  again on every card. */
function StreakTickets({ duty }: { duty: DailyDuty }) {
	const card = duty.today
		? Math.floor(Math.max(0, duty.streak - 1) / CARD_DAYS)
		: Math.floor(duty.streak / CARD_DAYS);
	const punched = duty.streak - card * CARD_DAYS;
	const paid = DUTY_STREAK_REWARDS.filter(
		(entry) => punched >= entry.day
	).length;
	return (
		<section aria-label="Streak rewards">
			<Rule
				note={`Card ${card + 1} · ${paid} of ${DUTY_STREAK_REWARDS.length} paid`}
			>
				Streak rewards
			</Rule>
			<ul className="rn-slips ct-season dd-tickets">
				{DUTY_STREAK_REWARDS.map((entry) => {
					const done = punched >= entry.day;
					return (
						<li className={`rn-slip ${done ? "is-done" : ""}`} key={entry.day}>
							<div className="rn-slip__body">
								<b>{entry.name}</b>
								<span>
									Report {entry.day} days in a row: {entry.reward}.
								</span>
								<Meter max={entry.day} value={Math.min(punched, entry.day)} />
								<small>
									{Math.min(punched, entry.day)} of {entry.day} days
								</small>
							</div>
							<span className="rn-slip__pay dd-pay" data-kind={entry.kind}>
								<em>{entry.mark}</em>
							</span>
							{done ? <span className="rn-stamp">Paid</span> : null}
						</li>
					);
				})}
			</ul>
		</section>
	);
}

export function DailyDutyBoard({
	authenticated,
	name,
}: {
	authenticated: boolean;
	name: string;
}) {
	const { busy, duty, punch, steam } = useDailyDuty(authenticated);
	const loaded = duty !== null;
	// A link to /contracts#daily-duty lands on the card once it is drawn.
	useEffect(() => {
		if (loaded && window.location.hash === "#daily-duty") {
			document
				.getElementById("daily-duty")
				?.scrollIntoView({ behavior: "smooth", block: "start" });
		}
	}, [loaded]);
	if (steam) {
		return (
			<section aria-label="Daily duty" className="dd" id="daily-duty">
				<Rule note="Resets at midnight UTC">Daily duty</Rule>
				<LinkSteamPanel feature={steam} />
			</section>
		);
	}
	if (!duty) {
		return null;
	}

	async function report(): Promise<boolean> {
		const ok = await punch();
		if (ok) {
			playSound("item-paper");
			const xp = dutyPunchXp((duty?.streak ?? 0) + 1);
			toast.success(`Punched in. +${xp} XP and ${formatBars(DUTY_PUNCH_BARS)}`);
		} else {
			playSound("error");
			toast.error("Could not punch in. Try again in a minute.");
		}
		return ok;
	}

	return (
		<section aria-label="Daily duty" className="dd" id="daily-duty">
			<Rule note="Resets at midnight UTC">Daily duty</Rule>
			<PunchCard
				best={Math.max(duty.best, duty.streak)}
				busy={busy}
				form="Form 30-R"
				marks={MARKS}
				marksEveryCard
				next={nextLine(duty)}
				number={name}
				onReport={report}
				punchXp={DUTY_PUNCH_XP}
				streak={duty.streak}
				stubExtra={<StubExtra duty={duty} />}
				title="Daily duty"
				today={duty.today}
				todayDone={
					duty.todayBy === "game" ? "Punched in the field" : "Punched for today"
				}
				total={duty.total}
			/>
			<p className="dd-how">
				Punch in here, or clear one wave on any Renown server and the day
				punches itself. Every day pays +{DUTY_PUNCH_XP} XP and{" "}
				{formatBars(DUTY_PUNCH_BARS)}. Miss a day and a Late Slip keeps your
				streak; with none, it starts over.
			</p>
			<StreakTickets duty={duty} />
		</section>
	);
}

/** On Play: a reminder while today is not punched yet. */
export function DailyDutyNotice({
	authenticated,
	onOpen,
}: {
	authenticated: boolean;
	onOpen: () => void;
}) {
	const { duty } = useDailyDuty(authenticated);
	if (!duty || duty.today) {
		return null;
	}
	const next = nextDutyReward(duty.streak);
	return (
		<button
			className="dd-notice"
			data-sound="item-paper"
			onClick={() => {
				onOpen();
				// Before Contracts scrolls, so it lands on the card.
				window.history.replaceState(null, "", "/contracts#daily-duty");
				requestAnimationFrame(() =>
					document
						.getElementById("daily-duty")
						?.scrollIntoView({ behavior: "smooth", block: "start" })
				);
			}}
			type="button"
		>
			<span aria-hidden="true" className="dd-notice__card">
				<i />
				<i />
				<i />
			</span>
			<span>
				<b>
					{duty.streak > 0
						? `Day ${duty.streak + 1} of your streak`
						: "Report for duty"}
				</b>
				<small>
					+{dutyPunchXp(duty.streak + 1)} XP
					{next && next.daysLeft === 1 ? ` · ${next.reward.reward}` : ""}
				</small>
			</span>
			<span className="dd-notice__go">Punch in</span>
		</button>
	);
}
