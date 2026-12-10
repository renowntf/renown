"use client";

// The phone's section bar: a row of icon tabs fixed under the thumb, for a
// long page cut into sections. It is the site's phone tab bar (phone.css)
// for pages that are not the portal: the same dark bar, the tab of the
// section on screen raised in tan. When there are more sections than slots,
// the last slot is More and opens a sheet with the rest. From the md width
// up it is not shown at all (section-tab-bar.css).

import { type CSSProperties, useState } from "react";

import "../../styles/section-tab-bar.css";

import {
	activeMoreTab,
	DEFAULT_SLOTS,
	type SectionTab,
	splitSectionTabs,
} from "./section-tabs";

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

function TabFace({ tab }: Readonly<{ tab: Pick<SectionTab, "icon" | "label"> }>) {
	return (
		<>
			<span className="rn-secbar__icon">{tab.icon}</span>
			<span className="rn-secbar__label">{tab.label}</span>
		</>
	);
}

/** The More sheet: a tan card over the bar, one button per section. */
export function SectionTabSheet({
	activeId,
	label,
	onChoose,
	tabs,
}: Readonly<{
	activeId: string | null;
	label: string;
	onChoose: (id: string) => void;
	tabs: readonly SectionTab[];
}>) {
	return (
		<div aria-label={label} className="rn-secbar__sheet" role="menu">
			{tabs.map((tab) => (
				<button
					aria-current={tab.id === activeId ? "location" : undefined}
					data-testid={`secbar-more-${tab.id}`}
					key={tab.id}
					onClick={() => onChoose(tab.id)}
					role="menuitem"
					type="button"
				>
					<span className="rn-secbar__icon">{tab.icon}</span>
					<b>{tab.title ?? tab.label}</b>
				</button>
			))}
		</div>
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
	const [sheetOpen, setSheetOpen] = useState(false);
	if (tabs.length === 0) {
		return null;
	}
	const { bar, more } = splitSectionTabs(tabs, slots);
	// While the section on screen is one behind More, the More slot wears its
	// icon and name, as the portal's bar does for a slot holding two screens.
	const shownMore = activeMoreTab(more, activeId);
	const choose = (id: string) => {
		setSheetOpen(false);
		onSelect(id);
	};
	const columns = bar.length + (more.length > 0 ? 1 : 0);
	return (
		<>
			{sheetOpen ? (
				<button
					aria-label={`Close ${moreLabel}`}
					className="rn-secbar__scrim"
					onClick={() => setSheetOpen(false)}
					type="button"
				/>
			) : null}
			{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: Escape closes the More sheet; the keys come from the buttons inside */}
			<nav
				aria-label={label}
				className="rn-secbar"
				onKeyDown={(event) => {
					if (event.key === "Escape") {
						setSheetOpen(false);
					}
				}}
				style={{ "--rn-secbar-columns": columns } as CSSProperties}
			>
				{bar.map((tab) => (
					<button
						aria-current={tab.id === activeId ? "location" : undefined}
						data-testid={`secbar-${tab.id}`}
						key={tab.id}
						onClick={() => choose(tab.id)}
						type="button"
					>
						<TabFace tab={tab} />
					</button>
				))}
				{more.length > 0 ? (
					<button
						aria-current={shownMore ? "location" : undefined}
						aria-expanded={sheetOpen}
						aria-haspopup="menu"
						data-testid="secbar-more"
						onClick={() => setSheetOpen(!sheetOpen)}
						type="button"
					>
						<TabFace
							tab={shownMore ?? { icon: MORE_ICON, label: moreLabel }}
						/>
					</button>
				) : null}
				{sheetOpen ? (
					<SectionTabSheet
						activeId={activeId}
						label={moreLabel}
						onChoose={choose}
						tabs={more}
					/>
				) : null}
			</nav>
			{/* Room at the end of the page, so the bar never covers its last lines. */}
			<div aria-hidden="true" className="rn-secbar__spacer" />
		</>
	);
}
