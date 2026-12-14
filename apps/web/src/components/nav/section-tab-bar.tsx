"use client";

// The phone's section bar: a row of icon tabs fixed under the thumb, for a
// long page cut into sections. It is the site's phone tab bar (phone.css)
// for pages that are not the portal: the same dark bar, the tab of the
// section on screen raised in tan. When there are more sections than slots,
// the last slot is More and opens the bottom drawer with the rest. From the
// md width up it is not shown at all (section-tab-bar.css).

import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerItem,
	DropDrawerTrigger,
} from "@renown/ui/components/drop-drawer";
import { type CSSProperties, useState } from "react";

import "../../styles/section-tab-bar.css";

import {
	activeMoreTab,
	DEFAULT_SLOTS,
	type SectionTab,
	splitSectionTabs,
} from "./section-tabs";

/** Where the bar shows (section-tab-bar.css): below the md width. */
const BAR_SHOWN = "(width < 48rem)";

/** Four squares: the sections behind More. */
const MORE_ICON = (
	<svg aria-hidden="true" viewBox="0 0 24 24">
		<path d="M3 3h8v8H3zm10 0h8v8h-8zM3 13h8v8H3zm10 0h8v8h-8z" />
	</svg>
);

export interface SectionTabBarProps {
	/** The section on screen, or null while none is known. */
	activeId: string | null;
	/** The name of the bar for screen readers, e.g. "Admin sections". */
	label: string;
	/** The word on the More slot. */
	moreLabel?: string;
	onSelect: (id: string) => void;
	/** Slots in the bar, More included when it is needed. */
	slots?: number;
	/** The sections, most important first: the first ones get the slots. */
	tabs: readonly SectionTab[];
}

function TabFace({
	tab,
}: Readonly<{ tab: Pick<SectionTab, "icon" | "label"> }>) {
	return (
		<>
			<span className="rn-secbar__icon">{tab.icon}</span>
			<span className="rn-secbar__label">{tab.label}</span>
		</>
	);
}

/** The rows of the More sheet: every section behind More by its full name,
 * the one on screen marked. */
export function sheetRows(
	tabs: readonly SectionTab[],
	activeId: string | null
): { current: boolean; tab: SectionTab; title: string }[] {
	return tabs.map((tab) => ({
		current: tab.id === activeId,
		tab,
		title: tab.title ?? tab.label,
	}));
}

/** The More slot and its sheet: the site's bottom drawer in the tan menu
 * look, two sections a row (@renown/ui DropDrawer: the dimmed page, Escape,
 * the tap outside and the swipe down close it). The bar only shows below
 * the md width, so the sheet is the drawer whenever the bar is there. */
function MoreSlot({
	activeId,
	moreLabel,
	onChoose,
	shownMore,
	tabs,
}: Readonly<{
	activeId: string | null;
	moreLabel: string;
	onChoose: (id: string) => void;
	shownMore: SectionTab | null;
	tabs: readonly SectionTab[];
}>) {
	const [open, setOpen] = useState(false);
	return (
		<DropDrawer onOpenChange={setOpen} open={open} query={BAR_SHOWN}>
			<DropDrawerTrigger
				aria-current={shownMore ? "location" : undefined}
				data-testid="secbar-more"
			>
				<TabFace tab={shownMore ?? { icon: MORE_ICON, label: moreLabel }} />
			</DropDrawerTrigger>
			<DropDrawerContent
				drawerClassName="rn-drawer--menu rn-secbar__sheet"
				label={moreLabel}
			>
				{sheetRows(tabs, activeId).map(({ current, tab, title }) => (
					<DropDrawerItem
						aria-current={current ? "location" : undefined}
						data-testid={`secbar-more-${tab.id}`}
						key={tab.id}
						onClick={() => onChoose(tab.id)}
					>
						<span className="rn-secbar__icon">{tab.icon}</span>
						<b>{title}</b>
					</DropDrawerItem>
				))}
			</DropDrawerContent>
		</DropDrawer>
	);
}

export function SectionTabBar({
	activeId,
	label,
	moreLabel = "More",
	onSelect,
	slots = DEFAULT_SLOTS,
	tabs,
}: Readonly<SectionTabBarProps>) {
	if (tabs.length === 0) {
		return null;
	}
	const { bar, more } = splitSectionTabs(tabs, slots);
	// While the section on screen is one behind More, the More slot wears its
	// icon and name, as the portal's bar does for a slot holding two screens.
	const shownMore = activeMoreTab(more, activeId);
	const columns = bar.length + (more.length > 0 ? 1 : 0);
	return (
		<>
			<nav
				aria-label={label}
				className="rn-secbar"
				style={{ "--rn-secbar-columns": columns } as CSSProperties}
			>
				{bar.map((tab) => (
					<button
						aria-current={tab.id === activeId ? "location" : undefined}
						data-testid={`secbar-${tab.id}`}
						key={tab.id}
						onClick={() => onSelect(tab.id)}
						type="button"
					>
						<TabFace tab={tab} />
					</button>
				))}
				{more.length > 0 ? (
					<MoreSlot
						activeId={activeId}
						moreLabel={moreLabel}
						onChoose={onSelect}
						shownMore={shownMore}
						tabs={more}
					/>
				) : null}
			</nav>
			{/* Room at the end of the page, so the bar never covers its last lines. */}
			<div aria-hidden="true" className="rn-secbar__spacer" />
		</>
	);
}
