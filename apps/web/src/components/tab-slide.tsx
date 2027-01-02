"use client";

// Tabs that slide on a phone, for every row of tabs of the site: the page
// and the mark on the open tab follow the finger, and a tap slides the same
// way. A screen draws its row with `row` and its pages with `shown`:
//
//   const slide = useTabSlide({ ids, onPick, value });
//   <div ref={slide.row} role="tablist">…</div>
//   {slide.shown.map((id) => (
//     <section key={id} {...slide.pane(id)}>{pageOf(id)}</section>
//   ))}
//
// On a desktop, and for who wants less motion, `shown` is the open page
// alone. The pages move in lib/tab-pager.ts, the mark in lib/tab-mark.ts and
// the finger is read in lib/touch-watch.ts.

import { useCredenzaPhone } from "@renown/ui/components/credenza";
import {
	type RefCallback,
	startTransition,
	useEffect,
	useLayoutEffect,
	useState,
} from "react";
import { flushSync } from "react-dom";

import { SLIDES } from "@/lib/tab-mark";
import { TabPager } from "@/lib/tab-pager";
import type { SwipeStep } from "@/lib/touch";

import { useOpenRow } from "./portal/use-open-tab";

/** A tab that was asked for and never opened is let go of after this. */
const LOST_MS = 4000;

interface PaneProps {
	"data-slide": "beside" | "open";
	/** The page beside is to look at, not to press or to read out. */
	inert: boolean | undefined;
	ref: RefCallback<HTMLElement>;
}

export interface TabSlide<Id extends string> {
	/** The tab whose page is open. */
	open: Id;
	/** What goes on the element of one page. */
	pane: (id: Id) => PaneProps;
	/** The ref of the row of tabs. */
	row: RefCallback<HTMLElement>;
	/** The pages to draw, in the order of their tabs. */
	shown: readonly Id[];
}

export function useTabSlide<Id extends string>({
	ids,
	onPick,
	value,
}: {
	/** The tabs, in the order of their row. */
	ids: readonly Id[];
	onPick: (id: Id) => void;
	/** The open one. */
	value: Id;
}): TabSlide<Id> {
	const phone = useCredenzaPhone();
	const slides = useCredenzaPhone(SLIDES);
	const [pager] = useState(() => new TabPager());

	// Let go of, a page stays where the finger left it, also when its address
	// takes a moment to follow.
	const [asked, setAsked] = useState<{ from: Id; to: Id } | null>(null);
	if (asked && asked.from !== value) {
		setAsked(null);
	}
	const open = asked?.from === value ? asked.to : value;

	// The page that leaves, and the one a finger brings in.
	const [leaving, setLeaving] = useState<{ id: Id; side: SwipeStep } | null>(
		null
	);
	const [coming, setComing] = useState<{ id: Id; side: SwipeStep } | null>(
		null
	);
	const [last, setLast] = useState(open);
	if (last !== open) {
		setLast(open);
		const from = ids.indexOf(last);
		setLeaving(
			slides && from >= 0
				? { id: last, side: from < ids.indexOf(open) ? -1 : 1 }
				: null
		);
	}
	const other = leaving ?? coming;
	const beside = slides && other && other.id !== open ? other : null;

	const [row, setRow] = useOpenRow(open);

	useLayoutEffect(() => {
		pager.sync({
			beside,
			ids,
			onBeside: (next) => {
				const to = next && {
					id: ids.find((id) => id === next.id) ?? open,
					side: next.side,
				};
				if (to) {
					// A page that takes long to draw does not hold up the finger.
					startTransition(() => {
						setLeaving(null);
						setComing(to);
					});
				} else {
					setLeaving(null);
					setComing(null);
				}
			},
			onPick: (next) => {
				const id = ids.find((entry) => entry === next);
				if (id === undefined) {
					return;
				}
				flushSync(() => setAsked({ from: value, to: id }));
				onPick(id);
			},
			open,
			row,
			slides,
		});
	});

	useEffect(() => (phone ? pager.join() : undefined), [pager, phone]);

	useEffect(() => {
		if (!asked) {
			return;
		}
		const timer = setTimeout(() => setAsked(null), LOST_MS);
		return () => clearTimeout(timer);
	}, [asked]);

	return {
		open,
		pane: (id) => ({
			"data-slide": id === open ? "open" : "beside",
			inert: id === open ? undefined : true,
			ref: pager.ref(id),
		}),
		row: setRow,
		shown: ids.includes(open)
			? ids.filter((id) => id === open || id === beside?.id)
			: [open],
	};
}
