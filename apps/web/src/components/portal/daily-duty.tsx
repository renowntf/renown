"use client";

// Daily duty in the portal: the same Mann Co. punch card as the waitlist
// drive, now the reason to come back every day. Punch in here, or clear a
// wave in game and the day punches itself. Star days pay on every card.
// Every number on it comes from the values the API pays with
// (use-duty-tunables.ts) through the shared game-data rules
// (daily-duty-lines.ts), so a day's bars read as the API credits them. The
// reminder on Play is duty-notice.tsx.

import type {
	DailyDuty,
	DutyRewardKind,
	TunableValues,
} from "@renown/game-data";
import {
	DUTY_MAX_SLIPS,
	dutyMarksWith,
	dutyStreakRewardsWith,
} from "@renown/game-data";
import { useEffect } from "react";
import { toast } from "sonner";
import { zoneTime } from "@/lib/time-zone/format";
import { useTimeZone } from "@/lib/time-zone/store";
import { nextDailyReset } from "../contract-rotation";
import { Currency3D } from "../currency-3d/currency-3d";
import { LinkSteamPanel } from "../link-steam-panel";
import { CARD_DAYS, PunchCard } from "../punch-card";
import { SkelLines } from "../skeleton-bars";
import { playSound } from "../sound";
import { useDailyDuty } from "../use-daily-duty";
import { useDutyTunables } from "../use-duty-tunables";
import { dutyHowLine, dutyNextLine, dutyPunchedLine } from "./daily-duty-lines";
import { DUTY_PAY_ART } from "./duty-notice";
import { EmptyState, Meter, Rule } from "./shared";
import { useNow } from "./use-now";

import "../../styles/punch-card.css";

/** The double XP left shows in hours: a look a minute is enough. */
const BOOST_CLOCK_MS = 60_000;

/** The picture on a star ticket's stub, as contract slips draw theirs. */
function DutyPayArt({ kind }: { kind: DutyRewardKind }) {
	if (kind === "bars") {
		return <Currency3D className="rn-medal" />;
	}
	const art = DUTY_PAY_ART[kind];
	if (!art) {
		return <span aria-hidden="true" className="rn-medal dd-paper" />;
	}
	return (
		// biome-ignore lint/performance/noImgElement: small local icon
		<img alt="" className="rn-medal" height={64} src={art} width={64} />
	);
}

/** Late Slips held, as paper slips on the stub, and the double XP if on. */
function StubExtra({ duty }: { duty: DailyDuty }) {
	const now = useNow(BOOST_CLOCK_MS);
	const hours = duty.boostUntil
		? Math.ceil((Date.parse(duty.boostUntil) - now) / 3_600_000)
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
 *  again on every card. A visitor has no card, so only what each pays. */
function StreakTickets({
	duty,
	values,
}: {
	duty: DailyDuty | null;
	values: TunableValues;
}) {
	const rewards = dutyStreakRewardsWith(values);
	const streak = duty?.streak ?? 0;
	const card = duty?.today
		? Math.floor(Math.max(0, streak - 1) / CARD_DAYS)
		: Math.floor(streak / CARD_DAYS);
	const punched = streak - card * CARD_DAYS;
	const paid = rewards.filter((entry) => punched >= entry.day).length;
	return (
		<section aria-label="Streak rewards">
			<Rule
				note={
					duty
						? `Card ${card + 1} · ${paid} of ${rewards.length} paid`
						: "On every card"
				}
			>
				Streak rewards
			</Rule>
			<ul className="rn-slips ct-season dd-tickets">
				{rewards.map((entry) => {
					const done = punched >= entry.day;
					return (
						<li className={`rn-slip ${done ? "is-done" : ""}`} key={entry.day}>
							<div className="rn-slip__body">
								<b>{entry.name}</b>
								<span>
									Report {entry.day} days in a row: {entry.reward}.
								</span>
								{duty ? (
									<>
										<Meter
											max={entry.day}
											value={Math.min(punched, entry.day)}
										/>
										<small>
											{Math.min(punched, entry.day)} of {entry.day} days
										</small>
									</>
								) : null}
							</div>
							<span
								className="rn-slip__pay rn-slip__pay--art dd-pay"
								data-kind={entry.kind}
							>
								<DutyPayArt kind={entry.kind} />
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

/** "Resets at 08:00": the card turns at 00:00 UTC, on the merc's clock. */
function resetNote(zone: string): string {
	return `Resets at ${zoneTime(nextDailyReset(Date.now()), zone)}`;
}

/** The card itself, the stub and the star tickets, for a loaded card. */
export function DailyDutyCard({
	busy,
	duty,
	name,
	onReport,
	values,
}: {
	busy: boolean;
	duty: DailyDuty;
	name: string;
	onReport: () => Promise<boolean>;
	values: TunableValues;
}) {
	const zone = useTimeZone();
	return (
		<section aria-label="Daily duty" className="dd" id="daily-duty">
			<Rule>{resetNote(zone)}</Rule>
			<PunchCard
				best={Math.max(duty.best, duty.streak)}
				busy={busy}
				form="Form 30-R"
				marks={dutyMarksWith(values)}
				marksEveryCard
				next={dutyNextLine(duty, values)}
				number={name}
				onReport={onReport}
				punchXp={values.dailyDuty.punchXp}
				streak={duty.streak}
				stubExtra={<StubExtra duty={duty} />}
				title="Daily duty"
				today={duty.today}
				todayDone={
					duty.todayBy === "game" ? "Punched in the field" : "Punched for today"
				}
				total={duty.total}
			/>
			<p className="dd-how">{dutyHowLine(values)}</p>
			<StreakTickets duty={duty} values={values} />
		</section>
	);
}

/** Daily duty with no card to show: signed out, what it pays; else the card
 * on its way, or why it is not here and another try. */
export function DailyDutyWait({
	authenticated,
	failed,
	onRetry,
	values,
}: {
	authenticated: boolean;
	failed: boolean;
	onRetry: () => void;
	values: TunableValues;
}) {
	const zone = useTimeZone();
	let body = (
		<SkelLines
			height={40}
			label="Fetching your time card"
			widths={["100%", "100%", "100%", "60%"]}
		/>
	);
	if (!authenticated) {
		body = (
			<>
				<p className="dd-how">{dutyHowLine(values)}</p>
				<StreakTickets duty={null} values={values} />
			</>
		);
	} else if (failed) {
		body = (
			<EmptyState title="Could not load your time card">
				<button className="rn-btn rn-btn--sm" onClick={onRetry} type="button">
					Try again
				</button>
			</EmptyState>
		);
	}
	return (
		<section aria-label="Daily duty" className="dd" id="daily-duty">
			<Rule>{resetNote(zone)}</Rule>
			{body}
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
	const zone = useTimeZone();
	const { busy, duty, failed, punch, refresh, steam } =
		useDailyDuty(authenticated);
	const values = useDutyTunables();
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
				<Rule>{resetNote(zone)}</Rule>
				<LinkSteamPanel feature={steam} />
			</section>
		);
	}
	if (!duty) {
		return (
			<DailyDutyWait
				authenticated={authenticated}
				failed={failed}
				onRetry={refresh}
				values={values}
			/>
		);
	}

	async function report(): Promise<boolean> {
		const card = await punch();
		if (card) {
			playSound("item-paper");
			// The day the API counted: a missed day can have reset the streak
			// since this page last read the card.
			toast.success(dutyPunchedLine(card.streak, values));
		} else {
			playSound("error");
			toast.error("Could not punch in. Try again in a minute.");
		}
		return card !== null;
	}

	return (
		<DailyDutyCard
			busy={busy}
			duty={duty}
			name={name}
			onReport={report}
			values={values}
		/>
	);
}
