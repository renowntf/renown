"use client";

// The shelves of the Store and the Loadout (shelves.ts), one level only.
// On a wide screen they stand in a column beside the screen, each group
// under its caption (On your merc, On your weapons, On your card). Below
// 1100px they are one row of folder tabs over the screen that never wraps:
// it scrolls sideways, the open tab stays in view, and the cut edge fades.
// The layout is in shelves.css; ShelfLayout puts the shelves and the screen
// side by side.

import { type ReactNode, useEffect, useRef, useState } from "react";

import { NewMark } from "../shell/new-mark";
import type { ShelfGroup } from "./shelves";

import "../../styles/shelves.css";

export interface ShelfTab<Id extends string> {
	/** A small number after the name, such as how many are for sale. */
	count?: number;
	group: ShelfGroup | "lead";
	id: Id;
	label: string;
	/** Holds something new: the shelf wears the game's "!" (new-marks.ts). */
	marked?: boolean;
}

const CAPTIONS: Partial<Record<ShelfTab<string>["group"], string>> = {
	card: "On your card",
	merc: "On your merc",
	weapons: "On your weapons",
};

/** The shelves beside (or above) the screen they open. */
export function ShelfLayout({
	children,
	shelves,
}: {
	children: ReactNode;
	shelves: ReactNode;
}) {
	return (
		<div className="sh-layout">
			{shelves}
			<div className="sh-layout__screen">{children}</div>
		</div>
	);
}

export function ShelfTabs<Id extends string>({
	label,
	onPick,
	tabs,
	value,
}: {
	label: string;
	onPick: (id: Id) => void;
	tabs: readonly ShelfTab<Id>[];
	value: Id;
}) {
	const row = useRef<HTMLDivElement>(null);
	const [edges, setEdges] = useState({ end: false, start: false });

	// The open tab in view, whichever way it was opened.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs on every shelf change
	useEffect(() => {
		const el = row.current;
		const here = el?.querySelector<HTMLElement>('[aria-selected="true"]');
		if (!(el && here) || el.scrollWidth <= el.clientWidth) {
			return;
		}
		const offset =
			here.getBoundingClientRect().left - el.getBoundingClientRect().left;
		const left =
			el.scrollLeft + offset - (el.clientWidth - here.offsetWidth) / 2;
		el.scrollTo({ left: Math.max(0, left) });
	}, [value]);

	// Which ends have more tabs past them.
	useEffect(() => {
		const el = row.current;
		if (!el) {
			return;
		}
		const measure = () => {
			const max = el.scrollWidth - el.clientWidth;
			setEdges({ end: el.scrollLeft < max - 2, start: el.scrollLeft > 2 });
		};
		measure();
		el.addEventListener("scroll", measure, { passive: true });
		const observer = new ResizeObserver(measure);
		observer.observe(el);
		return () => {
			el.removeEventListener("scroll", measure);
			observer.disconnect();
		};
	}, []);

	return (
		<div
			className="sh-tabs"
			data-more-end={edges.end || undefined}
			data-more-start={edges.start || undefined}
		>
			<div aria-label={label} className="sh-tabs__row" ref={row} role="tablist">
				{tabs.map((tab, index) => (
					<button
						aria-selected={tab.id === value}
						className="sh-tab"
						data-caption={
							index === 0 || tabs[index - 1]?.group !== tab.group
								? CAPTIONS[tab.group]
								: undefined
						}
						data-group-start={
							index > 0 && tabs[index - 1]?.group !== tab.group ? "" : undefined
						}
						data-testid={`shelf-${tab.id}`}
						key={tab.id}
						onClick={() => onPick(tab.id)}
						role="tab"
						type="button"
					>
						{tab.label}
						{tab.count ? <small>{tab.count}</small> : null}
						{tab.marked ? <NewMark className="rn-new--section" /> : null}
					</button>
				))}
			</div>
		</div>
	);
}
