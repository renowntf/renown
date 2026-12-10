"use client";

// Small controls for the contract filters: difficulty pips, filter chips and
// the sort picker.

import type { ReactNode } from "react";

import { DIFFICULTY_ORDER } from "./contracts-view-model";
import { TfDropdown } from "./tf-dropdown";

/** Difficulty as lit diamonds: one for Normal, five for Nightmare. */
export function Pips({ level }: { level: number }) {
	return (
		<span aria-hidden="true" className="ct-pips" data-level={level}>
			{DIFFICULTY_ORDER.map((id, index) => (
				<i className={index < level ? "is-on" : ""} key={id} />
			))}
		</span>
	);
}

/** One filter button. A count of zero means pressing it would show nothing. */
export function Chip({
	children,
	count,
	on,
	onPress,
}: {
	children: ReactNode;
	count?: number;
	on: boolean;
	onPress: () => void;
}) {
	return (
		<button
			aria-pressed={on}
			className={on ? "is-on" : ""}
			disabled={count === 0 && !on}
			onClick={onPress}
			type="button"
		>
			{children}
			{count === undefined ? null : <i>{count}</i>}
		</button>
	);
}

export function SortSelect<Key extends string>({
	authenticated,
	label,
	onChange,
	options,
	value,
}: {
	authenticated: boolean;
	label: string;
	onChange: (value: Key) => void;
	options: readonly { id: Key; label: string; personal?: boolean }[];
	value: Key;
}) {
	return (
		<div className="ct-sort">
			<span aria-hidden="true">Sort by</span>
			<TfDropdown
				hideLabel
				label={label}
				onChange={onChange}
				options={options
					.filter((option) => authenticated || !option.personal)
					.map((option) => ({ label: option.label, value: option.id }))}
				size="sm"
				value={value}
			/>
		</div>
	);
}
