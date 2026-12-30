"use client";

// Bars on a side of a trade: a number the merc types, since nobody presses a
// cell forty times.

import Image from "next/image";
import { useId } from "react";

import { BAR_ART } from "../tf-backpack-art";

export function BarsField({
	bars,
	held,
	max,
	onBars,
}: {
	/** How many lie on the side now. */
	bars: number;
	/** How many this merc has; not known of another merc. */
	held?: number;
	max: number;
	onBars: (bars: number) => void;
}) {
	const id = useId();
	return (
		<div className="td-bars">
			<Image alt="" height={32} src={BAR_ART} unoptimized width={32} />
			<label htmlFor={id}>
				Australium bars
				{held === undefined ? null : <small>You have {held}</small>}
			</label>
			<input
				autoComplete="off"
				className="rn-input"
				data-testid="trade-bars"
				id={id}
				inputMode="numeric"
				max={max}
				min={0}
				onChange={(event) => {
					const typed = Math.floor(Number(event.target.value));
					onBars(Number.isFinite(typed) ? Math.min(max, Math.max(0, typed)) : 0);
				}}
				placeholder="0"
				step={1}
				type="number"
				value={bars === 0 ? "" : bars}
			/>
		</div>
	);
}
