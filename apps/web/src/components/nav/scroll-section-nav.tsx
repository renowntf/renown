"use client";

// A long page's phone navigation: wrap each section in NavSection, list the
// sections once, and ScrollSectionNav shows the phone bar that scrolls to
// them and marks the one on screen. Only sections that show get a tab. From
// the md width up nothing of it is seen and the page looks as it did.

import type { ReactNode } from "react";

import { SectionTabBar } from "./section-tab-bar";
import type { SectionTab } from "./section-tabs";
import { useSectionSpy } from "./use-section-spy";

/** The element a tab scrolls to: a plain block around the section, with no
 * style of its own, so the page lays out the same with or without it. */
export function NavSection({
	children,
	id,
}: Readonly<{ children: ReactNode; id: string }>) {
	return (
		<div className="rn-secnav-target" id={id}>
			{children}
		</div>
	);
}

export function ScrollSectionNav({
	label,
	slots,
	tabs,
}: Readonly<{
	label: string;
	slots?: number;
	/** Most important first: the first ones get the bar's slots. */
	tabs: readonly SectionTab[];
}>) {
	const spy = useSectionSpy(tabs.map((tab) => tab.id));
	const shown = tabs.filter((tab) => spy.presentIds.includes(tab.id));
	return (
		<SectionTabBar
			activeId={spy.activeId}
			label={label}
			onSelect={spy.scrollTo}
			slots={slots}
			tabs={shown}
		/>
	);
}
