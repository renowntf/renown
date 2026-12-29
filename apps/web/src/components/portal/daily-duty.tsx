"use client";

// Daily duty in the portal: the same Mann Co. punch card as the waitlist
// drive, now the reason to come back every day. Punch in here, or clear a
// wave in game and the day punches itself. Star days pay on every card.
// Every number on it comes from the values the API pays with
// (use-duty-tunables.ts) through the shared game-data rules
// (daily-duty-lines.ts), so a day's bars read as the API credits them.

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
import { playSound } from "../sound";
import { useDailyDuty } from "../use-daily-duty";
import { useDutyTunables } from "../use-duty-tunables";
import { Pay } from "./contract-rotation-parts";
import {
	dutyDayPay,
	dutyHowLine,
	dutyNextLine,
	dutyPunchedLine,
} from "./daily-duty-lines";
import { ITEM_ART, Meter, MVM_CASH_IMAGE_URL, Rule } from "./shared";

import "../../styles/punch-card.css";

/** The item icon of each star's pay. Late Slips and Rerolls have no game
 *  icon, so they are drawn as the paper they are. */
const DUTY_PAY_ART: Partial<Record<DutyRewardKind, string>> = {
	banner: `${ITEM_ART}/banner.webp`,
	boost: MVM_CASH_IMAGE_URL,
	title: `${ITEM_ART}/title.webp`,
};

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
function StreakTickets({
	duty,
	values,
}: {
	duty: DailyDuty;
	values: TunableValues;
}) {
	const rewards = dutyStreakRewardsWith(values);
	const card = duty.today
		? Math.floor(Math.max(0, duty.streak - 1) / CARD_DAYS)
		: Math.floor(duty.streak / CARD_DAYS);
	const punched = duty.streak - card * CARD_DAYS;
	const paid = rewards.filter((entry) => punched >= entry.day).length;
	return (
		<section aria-label="Streak rewards">
			<Rule note={`Card ${card + 1} · ${paid} of ${rewards.length} paid`}>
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
								<Meter max={entry.day} value={Math.min(punched, entry.day)} />
								<small>
									{Math.min(punched, entry.day)} of {entry.day} days
								</small>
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

export function DailyDutyBoard({
	authenticated,
	name,
}: {
	authenticated: boolean;
	name: string;
}) {
	const zone = useTimeZone();
	const { busy, duty, punch, steam } = useDailyDuty(authenticated);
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
		return null;
	}

	// The day this punch counts as, read before the card moves on.
	const day = duty.streak + 1;
	async function report(): Promise<boolean> {
		const ok = await punch();
		if (ok) {
			playSound("item-paper");
			toast.success(dutyPunchedLine(day, values));
		} else {
			playSound("error");
			toast.error("Could not punch in. Try again in a minute.");
		}
		return ok;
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

/** On Play: a reminder while today is not punched yet. */
export function DailyDutyNotice({
	authenticated,
	onOpen,
}: {
	authenticated: boolean;
	onOpen: () => void;
}) {
	const { duty } = useDailyDuty(authenticated);
	const values = useDutyTunables();
	if (!duty || duty.today) {
		return null;
	}
	return <DutyNoticeButton duty={duty} onOpen={onOpen} values={values} />;
}

/** What the day pays: the XP, the bars, and the star's item if it has one. */
function DutyNoticePay({
	day,
	values,
}: {
	day: number;
	values: TunableValues;
}) {
	const { bars, extra, xp } = dutyDayPay(day, values);
	const art = extra ? DUTY_PAY_ART[extra.kind] : undefined;
	return (
		<span className="dd-notice__pay">
			<Pay reward={{ bars, xp }} />
			{extra ? (
				<span className="dd-notice__extra">
					{art ? (
						// biome-ignore lint/performance/noImgElement: small local icon
						<img alt="" height={20} src={art} width={20} />
					) : null}
					{extra.name}
				</span>
			) : null}
		</span>
	);
}

/** The reminder's button: the day to punch and all it pays. */
export function DutyNoticeButton({
	duty,
	onOpen,
	values,
}: {
	duty: DailyDuty;
	onOpen: () => void;
	values: TunableValues;
}) {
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
				<DutyNoticePay day={duty.streak + 1} values={values} />
			</span>
			<span className="dd-notice__go">Punch in</span>
		</button>
	);
}
