"use client";

// Your birthday on file: month and day, never the year.

import type { Birthday, BirthdayStatus } from "@renown/game-data";
import { formatBirthday, MONTH_NAMES } from "@renown/game-data";
import { useState } from "react";
import { toast } from "sonner";

import { playSound } from "../sound";
import { shortDate } from "./birthday-view-dates";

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
	const lockedUntil =
		status.changeableAt && Date.parse(status.changeableAt) > Date.now()
			? status.changeableAt
			: null;
	// February allows the 29th: a leap-day merc celebrates on the 28th
	// in other years.
	const daysIn =
		[31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 31;

	async function save() {
		const ok = await onSave({ day: Math.min(day, daysIn), month }, show);
		if (ok) {
			playSound("item-paper");
			toast.success("Birthday filed");
			setEditing(false);
		} else {
			playSound("error");
			toast.error("Could not file it. Try again in a minute.");
		}
	}

	if (!editing && status.birthday) {
		return (
			<article className="bd-file">
				<header>
					<h3>Date of birth</h3>
				</header>
				<p className="bd-file__date">{formatBirthday(status.birthday)}</p>
				<p className="bd-file__line">
					{status.show ? "Shown on your profile" : "Kept private"}
				</p>
				{lockedUntil ? (
					<p className="bd-file__line">
						You can change it again on {shortDate(lockedUntil)}.
					</p>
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
				<label>
					<span>Day</span>
					<select
						className="rn-input"
						onChange={(event) => setDay(Number(event.target.value))}
						value={Math.min(day, daysIn)}
					>
						{Array.from({ length: daysIn }, (_, index) => (
							<option key={index + 1} value={index + 1}>
								{index + 1}
							</option>
						))}
					</select>
				</label>
				<label>
					<span>Month</span>
					<select
						className="rn-input"
						onChange={(event) => setMonth(Number(event.target.value))}
						value={month}
					>
						{MONTH_NAMES.map((label, index) => (
							<option key={label} value={index + 1}>
								{label}
							</option>
						))}
					</select>
				</label>
			</div>
			<label className="bd-file__check">
				<input
					checked={show}
					onChange={(event) => setShow(event.target.checked)}
					type="checkbox"
				/>
				<span>Show my birthday on my public profile</span>
			</label>
			<p className="bd-file__line">You can change it once a year.</p>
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
