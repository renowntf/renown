"use client";

// Your birthday on file: month and day, never the year.

import type { Birthday, BirthdayStatus } from "@renown/game-data";
import { formatBirthday, MONTH_NAMES } from "@renown/game-data";
import { useState } from "react";
import { toast } from "sonner";

import { playSound } from "../sound";
import { shortDate } from "./birthday-view-dates";
import { type DropdownOption, TfDropdown } from "./tf-dropdown";
import { dayInMonth, daysInMonth } from "./tf-dropdown-sections";
import { useNow } from "./use-now";

/** The date can be changed again on a day: looked at every minute. */
const LOCK_CLOCK_MS = 60_000;

const MONTH_OPTIONS: DropdownOption<string>[] = MONTH_NAMES.map(
	(label, index) => ({ label, value: String(index + 1) })
);

/** The days a month can hold. February keeps the 29th: a leap-day merc
 * celebrates on the 28th in other years. */
export function dayOptionsFor(month: number): DropdownOption<string>[] {
	return Array.from({ length: daysInMonth(month) }, (_, index) => ({
		label: String(index + 1),
		value: String(index + 1),
	}));
}

/** Shows or hides the date on file at once. That is never locked. */
export function ShowChoice({
	busy,
	onPick,
	show,
}: {
	busy: boolean;
	onPick: (show: boolean) => void;
	show: boolean;
}) {
	return (
		<button
			className="rn-btn"
			disabled={busy}
			onClick={() => onPick(!show)}
			type="button"
		>
			{show ? "Hide from my profile" : "Show on my profile"}
		</button>
	);
}

export function BirthdayFile({
	busy,
	onSave,
	status,
}: {
	busy: boolean;
	onSave: (birthday: Birthday, show: boolean) => Promise<boolean>;
	status: BirthdayStatus;
}) {
	const [editing, setEditing] = useState(status.birthday === null);
	const [month, setMonth] = useState(status.birthday?.month ?? 1);
	const [day, setDay] = useState(status.birthday?.day ?? 1);
	const [show, setShow] = useState(status.show);
	const now = useNow(LOCK_CLOCK_MS);
	const lockedUntil =
		status.changeableAt && Date.parse(status.changeableAt) > now
			? status.changeableAt
			: null;
	const dayOptions = dayOptionsFor(month);

	async function save() {
		const ok = await onSave({ day: dayInMonth(day, month), month }, show);
		if (ok) {
			playSound("item-paper");
			toast.success("Birthday filed");
			setEditing(false);
		} else {
			playSound("error");
			toast.error("Could not file it. Try again in a minute.");
		}
	}

	async function saveShow(filed: Birthday, next: boolean) {
		if (await onSave(filed, next)) {
			playSound("item-paper");
			setShow(next);
		} else {
			playSound("error");
			toast.error("Could not save it. Try again in a minute.");
		}
	}

	if (!editing && status.birthday) {
		const filed = status.birthday;
		return (
			<article className="bd-file">
				<header>
					<h3>Date of birth</h3>
				</header>
				<p className="bd-file__date">{formatBirthday(filed)}</p>
				<p className="bd-file__line">
					{status.show ? "Shown on your profile" : "Kept private"}
				</p>
				{lockedUntil ? (
					<>
						<p className="bd-file__line">
							You can change the date again on {shortDate(lockedUntil)}.
						</p>
						<ShowChoice
							busy={busy}
							onPick={(next) => void saveShow(filed, next)}
							show={status.show}
						/>
					</>
				) : (
					<button
						className="rn-btn"
						onClick={() => setEditing(true)}
						type="button"
					>
						Change
					</button>
				)}
				<span className="rn-stamp">Filed</span>
			</article>
		);
	}

	return (
		<form
			className="bd-file"
			onSubmit={(event) => {
				event.preventDefault();
				void save();
			}}
		>
			<header>
				<h3>When is your birthday?</h3>
			</header>
			<div className="bd-file__fields">
				<TfDropdown
					label="Day"
					onChange={(next) => setDay(Number(next))}
					options={dayOptions}
					value={String(dayInMonth(day, month))}
				/>
				<TfDropdown
					label="Month"
					onChange={(next) => {
						const picked = Number(next);
						setMonth(picked);
						setDay((current) => dayInMonth(current, picked));
					}}
					options={MONTH_OPTIONS}
					value={String(month)}
				/>
			</div>
			<label className="bd-file__check">
				<input
					checked={show}
					onChange={(event) => setShow(event.target.checked)}
					type="checkbox"
				/>
				<span>Show my birthday on my public profile</span>
			</label>
			<p className="bd-file__line">You can change the date once a year.</p>
			<div className="bd-file__go">
				<button
					className="rn-btn rn-btn--go"
					disabled={busy || lockedUntil !== null}
					type="submit"
				>
					File it
				</button>
				{status.birthday ? (
					<button
						className="rn-btn"
						onClick={() => setEditing(false)}
						type="button"
					>
						Cancel
					</button>
				) : null}
			</div>
		</form>
	);
}
