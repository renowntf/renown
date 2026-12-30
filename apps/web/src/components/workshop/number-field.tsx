"use client";

// A whole number with bounds, typed. While it is typed the box shows what
// the maker writes; the mission only ever gets a number inside the bounds,
// and the box shows that one once they leave it. A number outside them says
// which bound it was put back to, and an emptied box gets the number back
// that it had.

import { useRef, useState } from "react";

import { typedNumber } from "./mission-edits";

export function NumberField({
	label,
	max,
	min,
	onChange,
	onFocus,
	step = 1,
	value,
}: {
	label: string;
	max: number;
	min: number;
	onChange: (value: number) => void;
	/** Somebody is about to type. */
	onFocus?: () => void;
	step?: number;
	value: number;
}) {
	const [typed, setTyped] = useState<string | null>(null);
	const [put, setPut] = useState<ReturnType<typeof typedNumber> | null>(null);
	/** The number when somebody came to the box. */
	const before = useRef(value);
	/** A tap on a button can leave the box open on a tablet, and the button may
	 * have put another number here: then what was typed is not this one. */
	const typing = typed !== null && put?.value === value;
	return (
		<label className="ws-field">
			<span>{label}</span>
			<input
				className="rn-input"
				inputMode="numeric"
				max={max}
				min={min}
				onBlur={() => setTyped(null)}
				onChange={({ target }) => {
					const next = typedNumber(
						target.valueAsNumber,
						{ max, min },
						before.current
					);
					setTyped(target.value);
					setPut(next);
					onChange(next.value);
				}}
				onFocus={() => {
					before.current = value;
					onFocus?.();
				}}
				step={step}
				type="number"
				value={typing ? typed : String(value)}
			/>
			{put?.bound && put.value === value ? (
				<small role="status">{put.bound}</small>
			) : null}
		</label>
	);
}
