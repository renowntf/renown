"use client";

// A whole number with bounds, typed. While it is typed the box shows what
// the maker writes; the mission only ever gets a number inside the bounds,
// and the box shows that one once they leave it.

import { useState } from "react";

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
					setTyped(target.value);
					const number = Math.round(target.valueAsNumber);
					if (Number.isFinite(number)) {
						onChange(Math.min(max, Math.max(min, number)));
					}
				}}
				onFocus={onFocus}
				step={step}
				type="number"
				value={typed ?? String(value)}
			/>
		</label>
	);
}
