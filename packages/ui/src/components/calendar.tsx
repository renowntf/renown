"use client";

// Calendar: one month of days to pick one day from, on react-day-picker as
// shadcn's calendar is. The arrow keys, Page Up and Down, Home and End move
// over the days. It brings no look: the day picker names its parts
// (rdp-day_button, rdp-selected and so on) and the site's CSS draws them.
// The month is a heading, not a menu: that menu would be the browser's own.

import { cn } from "@renown/ui/lib/utils";
import { type ChevronProps, DayPicker } from "react-day-picker";

function Arrow({ className, orientation }: ChevronProps) {
	return (
		<svg aria-hidden="true" className={className} viewBox="0 0 24 24">
			<path d={orientation === "left" ? "M16 4v16L6 12z" : "M8 4l10 8-10 8z"} />
		</svg>
	);
}

const PARTS = { Chevron: Arrow };

export function Calendar({
	className,
	onPick,
	selected,
	today,
}: {
	className?: string;
	onPick: (day: Date) => void;
	/** The day that is picked now, if there is one. */
	selected?: Date;
	/** Today where the reader keeps time; the device's own day without it. */
	today?: Date;
}) {
	return (
		<DayPicker
			autoFocus
			className={cn("rn-cal", className)}
			components={PARTS}
			defaultMonth={selected ?? today}
			fixedWeeks
			mode="single"
			onSelect={onPick}
			required
			selected={selected}
			showOutsideDays
			today={today}
			weekStartsOn={1}
		/>
	);
}
