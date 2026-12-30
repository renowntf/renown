"use client";

// The Mann Co. time card: thirty days of the tour of duty. Every day you
// report in, the punch cuts a real hole through the card; the streak days are
// star punches. Past day 30 a fresh card starts. It tilts toward the pointer
// on hover, like Ryu's pass card (use-tilt.ts).
//
// One card, two uses: the waitlist drive on /enlist before opening day
// (recruit-drive.tsx) and daily duty in the portal after it
// (portal/daily-duty.tsx). Styles: styles/punch-card.css.
//
// Daily duty also gets the pocket under the card (punch-card-pocket.tsx):
// the Squad Banner to plant and the Contract Rerolls to spend.

import { type ReactNode, useId, useState } from "react";

import { PunchCardPocket } from "./punch-card-pocket";
import { useTilt } from "./use-tilt";

import "../styles/punch-card.css";

/** Days on one time card: the whole 30-day tour. */
export const CARD_DAYS = 30;

export interface PunchCardProps {
	best: number;
	busy: boolean;
	/** The form number printed under Mann Co. */
	form: string;
	/** What a streak day prints, by day of the card (1 to 30). */
	marks: Readonly<Record<number, string>>;
	/** Star punches on every card, or only on the first. */
	marksEveryCard: boolean;
	/** A line about the next star, for the stub. */
	next: string;
	/** The pocket under the card: the Squad Banner to plant and the Contract
	 *  Rerolls to spend. Only daily duty pays them, so it defaults to on with
	 *  `marksEveryCard` (daily duty) and off for the waitlist drive. */
	pocket?: boolean;
	/** The merc's number or name, printed in the corner. */
	number: string;
	/** Resolves true when the punch went through. */
	onReport: () => Promise<boolean>;
	/** XP a punch pays, for the buttons and the footer. */
	punchXp: number;
	streak: number;
	/** More lines for the stub, under the next star. */
	stubExtra?: ReactNode;
	title: string;
	today: boolean;
	/** Shown on the stub once today is punched. */
	todayDone?: string;
	total: number;
}

export function PunchCard({
	best,
	busy,
	form,
	marks,
	marksEveryCard,
	next,
	number,
	onReport,
	pocket = marksEveryCard,
	punchXp,
	streak,
	stubExtra,
	title,
	today,
	todayDone = "Punched for today",
	total,
}: PunchCardProps) {
	const titleId = useId();
	// Which card of the tour this is, and how many holes it has. Past day 30
	// a fresh card starts, so the slot to punch next is always on this card.
	const card = today
		? Math.floor(Math.max(0, streak - 1) / CARD_DAYS)
		: Math.floor(streak / CARD_DAYS);
	const punched = streak - card * CARD_DAYS;
	const todayIndex = today ? punched - 1 : punched;
	// The slot punched in this visit, for the chad that falls out of it.
	const [fresh, setFresh] = useState<number | null>(null);
	const tilt = useTilt<HTMLElement>();

	async function punch() {
		if (busy || today) {
			return;
		}
		const slot = todayIndex;
		if (await onReport()) {
			setFresh(slot);
		}
	}

	return (
		<>
			<article
				aria-labelledby={titleId}
				className="pc"
				data-today={today ? "done" : "open"}
				ref={tilt}
			>
				<div className="pc-card">
					<div className="pc-face">
						<header className="pc-head">
							<div className="pc-head__brand">
								<b>Mann Co.</b>
								<small>Time card · {form}</small>
							</div>
							<h3 id={titleId}>{title}</h3>
							<dl className="pc-head__no">
								<div>
									<dt>Merc</dt>
									<dd>{number}</dd>
								</div>
								<div>
									<dt>Card</dt>
									<dd>{card + 1}</dd>
								</div>
							</dl>
						</header>
						<ol
							aria-label={`${punched} of ${CARD_DAYS} days punched`}
							className="pc-grid"
						>
							{Array.from({ length: CARD_DAYS }, (_, slot) => {
								const day = slot + 1;
								const mark =
									marksEveryCard || card === 0 ? marks[day] : undefined;
								let state = "ahead";
								if (slot < punched && !(slot === todayIndex && !today)) {
									state = "punched";
								}
								if (slot === todayIndex && !today) {
									state = "today";
								}
								const label = `Day ${card * CARD_DAYS + day}${mark ? `, pays ${mark}` : ""}`;
								return (
									<li
										data-fresh={fresh === slot ? "" : undefined}
										data-shape={mark ? "star" : "round"}
										data-state={state}
										// biome-ignore lint/suspicious/noArrayIndexKey: fixed slots
										key={slot}
									>
										{state === "today" ? (
											<button
												aria-label={`Punch in for ${label}, +${punchXp} XP`}
												className="pc-today"
												disabled={busy}
												onClick={() => void punch()}
												type="button"
											>
												<span aria-hidden="true" className="pc-slot">
													{day}
												</span>
												<small aria-hidden="true" className="pc-mark">
													Punch in
												</small>
											</button>
										) : (
											<span
												aria-label={`${label}: ${state === "punched" ? "punched" : "to come"}`}
												className="pc-slot"
												role="img"
											>
												<span aria-hidden="true">{day}</span>
											</span>
										)}
										{mark && state !== "today" ? (
											<small aria-hidden="true" className="pc-mark">
												{mark}
											</small>
										) : null}
										{fresh === slot ? (
											<i aria-hidden="true" className="pc-chad" />
										) : null}
									</li>
								);
							})}
						</ol>
						<footer className="pc-foot">
							<span>+{punchXp} XP for every day punched</span>
							<span>
								Do not fold, spindle or mutilate. Mann Co. is not liable for
								mutilation.
							</span>
						</footer>
					</div>

					<aside aria-label="Your streak" className="pc-stub">
						<p className="pc-stub__label">Days in a row</p>
						<b className="pc-stub__streak">{streak}</b>
						<p className="pc-stub__line">
							{total} in all · best {best}
						</p>
						<p className="pc-stub__next">{next}</p>
						{stubExtra}
						{today ? (
							<span className="pc-stub__done">{todayDone}</span>
						) : (
							<button
								className="pc-stub__go"
								disabled={busy}
								onClick={() => void punch()}
								type="button"
							>
								Punch in
								<small>+{punchXp} XP</small>
							</button>
						)}
					</aside>
				</div>
			</article>
			{pocket ? <PunchCardPocket streak={streak} today={today} /> : null}
		</>
	);
}
