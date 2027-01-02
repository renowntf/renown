"use client";

// The one date field of renown.tf: a line to type a date in, and a button
// that opens a calendar under it (on a phone in the site's bottom drawer).
// Every date on the site uses it instead of the browser's own field, and its
// value is the same: "2026-12-25", or "2026-12-25T09:00" with a time. `zone`
// only says which day is today; the owner turns the value into what is stored.

import { Calendar } from "@renown/ui/components/calendar";
import {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaTitle,
	useCredenzaPhone,
} from "@renown/ui/components/credenza";
import {
	type ChangeEvent,
	type KeyboardEvent,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";

import { toZoneInput } from "@/lib/time-zone/format";

import {
	calendarDay,
	clockPart,
	dateWords,
	dayOfCalendar,
	dayPart,
	readClock,
	readDate,
	withDay,
} from "./date-field-text";

import "../styles/date-field.css";

/** Room the calendar wants below the field, and to the right of its start. */
const PANEL_TALL = 390;
const PANEL_WIDE = 330;
const NO_DATE = "Not a date. Write it like 25 Dec 2026.";
const NO_DATE_TIME = "Not a date. Write it like 25 Dec 2026, 09:00.";

/** Which way the calendar opens, as classes: up and to the left when there
 * is no room the usual way. */
function placeOf(box: HTMLElement | null): string {
	const rect = box?.getBoundingClientRect();
	if (!rect) {
		return "";
	}
	const below = window.innerHeight - rect.bottom;
	const up = below < PANEL_TALL && rect.top > below ? " is-up" : "";
	return rect.left + PANEL_WIDE > window.innerWidth - 8 ? `${up} is-end` : up;
}

/** A line of text that stands for a value. What is typed counts as soon as
 * it can be read. Once the field is left it shows the value in its own
 * words, or says that the text cannot be read. */
function useTypedValue({
	onRead,
	problem,
	read,
	required,
	value,
	words,
}: {
	onRead: (value: string) => void;
	problem: string;
	/** The text as a value, or null. */
	read: (text: string) => string | null;
	/** An empty line keeps the value instead of clearing it. */
	required: boolean;
	value: string;
	/** The value in words. */
	words: string;
}) {
	const field = useRef<HTMLInputElement>(null);
	const [draft, setDraft] = useState<{
		left: boolean;
		/** The value it was typed for: another one from outside replaces it. */
		of: string;
		text: string;
	} | null>(null);
	const typed = draft?.of === value ? draft : null;
	const unread =
		typed !== null && typed.text.trim() !== "" && read(typed.text) === null;

	// A form with a date nobody can read is not sent.
	useLayoutEffect(() => {
		field.current?.setCustomValidity(unread ? problem : "");
	}, [problem, unread]);

	function leave() {
		setDraft(typed && unread ? { ...typed, left: true } : null);
	}

	function onChange({ target }: ChangeEvent<HTMLInputElement>) {
		const empty = target.value.trim() === "";
		const next = empty && !required ? "" : read(target.value);
		setDraft({ left: false, of: next ?? value, text: target.value });
		if (next !== null && next !== value) {
			onRead(next);
		}
	}

	return {
		bad: unread && typed.left,
		clear: () => setDraft(null),
		leave,
		props: {
			autoComplete: "off",
			onBlur: leave,
			onChange,
			ref: field,
			spellCheck: false,
			type: "text",
			value: typed?.text ?? words,
		},
	};
}

export function DateField({
	id,
	label,
	onChange,
	required = false,
	time = false,
	value,
	zone = "UTC",
}: {
	id?: string;
	label: string;
	onChange: (value: string) => void;
	/** There is always a date: no Clear, and an empty line keeps it. */
	required?: boolean;
	/** The date has a time of day with it. */
	time?: boolean;
	value: string;
	/** The time zone the value is written in. */
	zone?: string;
}) {
	const ownId = useId();
	const fieldId = id ?? ownId;
	const phone = useCredenzaPhone();
	const [open, setOpen] = useState(false);
	const [place, setPlace] = useState("");
	const box = useRef<HTMLDivElement>(null);
	const button = useRef<HTMLButtonElement>(null);
	const problem = time ? NO_DATE_TIME : NO_DATE;
	const typed = useTypedValue({
		onRead: onChange,
		problem,
		read: (text) => readDate(text, { time, value }),
		required,
		value,
		words: dateWords(value),
	});

	function change(next: boolean) {
		if (next) {
			setPlace(placeOf(box.current));
		} else if (!phone && document.activeElement?.closest(".rn-date-pick")) {
			// The panel goes with the focus in it.
			button.current?.focus({ preventScroll: true });
		}
		setOpen(next);
	}

	function pick(next: string) {
		typed.clear();
		onChange(next);
	}

	function onKeyDown(event: KeyboardEvent) {
		if (event.key === "Enter") {
			// It takes the date and does not send the form around it.
			event.preventDefault();
			typed.leave();
		} else if (event.key === "ArrowDown") {
			event.preventDefault();
			change(true);
		}
	}

	return (
		<div className="rn-date">
			<label htmlFor={fieldId}>{label}</label>
			<div
				className={`rn-date__box${place}${typed.bad ? " is-bad" : ""}`}
				ref={box}
			>
				<input
					{...typed.props}
					aria-describedby={typed.bad ? `${fieldId}-note` : undefined}
					aria-invalid={typed.bad || undefined}
					className="rn-date__input"
					id={fieldId}
					onKeyDown={onKeyDown}
					placeholder="e.g. 25 Dec 2026"
					size={time ? 19 : 16}
				/>
				<button
					aria-expanded={open}
					aria-haspopup="dialog"
					aria-label={`Calendar: ${label}`}
					className="rn-date__button"
					onClick={() => change(!open)}
					ref={button}
					type="button"
				>
					<svg aria-hidden="true" viewBox="0 0 24 24">
						<path
							d="M7 2h2v2h6V2h2v2h4v18H3V4h4zm12 8H5v10h14z"
							fillRule="evenodd"
						/>
					</svg>
				</button>
				<Credenza
					anchor={button}
					desktop="panel"
					onClosed={() => {
						// The drawer has left the screen: the button can take it.
						if (phone) {
							button.current?.focus({ preventScroll: true });
						}
					}}
					onOpenChange={change}
					open={open}
				>
					<CredenzaContent
						className="rn-date-pick"
						footer={
							time || !required ? (
								<PickerFoot
									onChange={pick}
									onClear={
										required
											? null
											: () => {
													pick("");
													change(false);
												}
									}
									time={time}
									value={value}
									zone={zone}
								/>
							) : undefined
						}
						header={
							phone ? (
								<CredenzaTitle className="rn-date-pick__title">
									{label}
								</CredenzaTitle>
							) : undefined
						}
						panelProps={{ "aria-label": label, role: "dialog" }}
					>
						<Days
							onPick={(day) => {
								pick(withDay(day, value, time));
								if (!time) {
									change(false);
								}
							}}
							value={value}
							zone={zone}
						/>
					</CredenzaContent>
				</Credenza>
			</div>
			{typed.bad ? (
				<p className="rn-date__note" id={`${fieldId}-note`} role="alert">
					{problem}
				</p>
			) : null}
		</div>
	);
}

/** Today in a zone, "2026-12-25", from when the calendar opened. */
function useToday(zone: string): string {
	const [now] = useState(() => Date.now());
	return dayPart(toZoneInput(now, zone));
}

function Days({
	onPick,
	value,
	zone,
}: {
	onPick: (day: string) => void;
	value: string;
	zone: string;
}) {
	const today = useToday(zone);
	return (
		<Calendar
			onPick={(day) => onPick(dayOfCalendar(day))}
			selected={calendarDay(value)}
			today={calendarDay(today)}
		/>
	);
}

/** Under the days: the time of day, Clear, and Done where a picked day does
 * not close the calendar yet. */
function PickerFoot({
	onChange,
	onClear,
	time,
	value,
	zone,
}: {
	onChange: (value: string) => void;
	/** Null where there is always a date. */
	onClear: (() => void) | null;
	time: boolean;
	value: string;
	zone: string;
}) {
	const today = useToday(zone);
	const clock = useTypedValue({
		onRead: (next) => onChange(`${dayPart(value) || today}T${next}`),
		problem: "Not a time. Write it like 09:00.",
		read: readClock,
		required: true,
		value: clockPart(value),
		words: clockPart(value),
	});
	return (
		<div className="rn-date-pick__foot">
			{time ? (
				<label className="rn-date-pick__time">
					Time
					<input
						{...clock.props}
						aria-invalid={clock.bad || undefined}
						onKeyDown={(event) => {
							if (event.key === "Enter") {
								event.preventDefault();
								clock.leave();
							}
						}}
						placeholder="09:00"
						size={6}
					/>
				</label>
			) : null}
			{onClear ? (
				<button
					className="rn-btn rn-btn--sm"
					disabled={value === ""}
					onClick={onClear}
					type="button"
				>
					Clear
				</button>
			) : null}
			{time ? (
				<CredenzaClose className="rn-btn rn-btn--sm rn-btn--go">
					Done
				</CredenzaClose>
			) : null}
		</div>
	);
}
