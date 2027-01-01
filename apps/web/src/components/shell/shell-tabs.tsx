"use client";

// The main menu: the tabs in the top bar, and on a phone the bar under the
// thumb. Both show the same counts: open contracts, trades waiting, and the
// dot while you are in a match.

import { useCredenzaPhone } from "@renown/ui/components/credenza";
import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerItem,
	DropDrawerTrigger,
} from "@renown/ui/components/drop-drawer";
import {
	type MouseEvent as ReactMouseEvent,
	useEffect,
	useRef,
	useState,
} from "react";

import { LevelBadge } from "../level-badge";
import { ContractsTally } from "../portal/contract-rotation-board";
import { TAB_ROUTES } from "../portal/portal-routes";
import { Glyph } from "../portal/shared";
import { NewMark } from "./new-mark";
import {
	tabHoldsNew,
	tabMarked,
	useMarks,
	useSettledScreens,
} from "./new-marks";
import { menuTabs, type PortalTab, type TabEntry } from "./tabs";
import { useBoardTabs } from "./use-board-tabs";
import { useSeasonTab } from "./use-season-tab";

export { type PortalTab, TABS } from "./tabs";

/** The phone tab bar: five slots under the thumb, Play raised in the
 * middle with two on each side and the Pass right of it. A slot that holds
 * more than one screen opens a menu in the bottom drawer: Items holds the
 * Store, and
 * Contracts holds the holiday event while it runs and the open board pages
 * (Stats, Records). */
interface DockSlot {
	/** The first tab is the one the slot shows when none of its tabs is open;
	 * a slot always has one. */
	tabs: readonly [PortalTab, ...PortalTab[]];
}

/** The phone bar's five slots, whatever is open. */
export function dockSlots(
	season: boolean,
	boards: readonly PortalTab[]
): readonly DockSlot[] {
	const contracts: [PortalTab, ...PortalTab[]] = ["contracts"];
	if (season) {
		contracts.push("season");
	}
	contracts.push(...boards);
	return [
		{ tabs: ["loadout"] },
		{ tabs: ["inventory", "shop"] },
		{ tabs: ["portal"] },
		{ tabs: ["pass"] },
		{ tabs: contracts },
	];
}

function tabEntry(tabs: readonly TabEntry[], id: PortalTab) {
	const entry = tabs.find((candidate) => candidate.id === id);
	if (!entry) {
		throw new Error(`No tab ${id}`);
	}
	return entry;
}

/** Whether a click on a menu link is a plain one, which the portal opens in
 * place. A click with a modifier key, or with the middle button, is left to
 * the browser, so the link opens in a new tab or window. */
export function plainClick(event: ReactMouseEvent<HTMLAnchorElement>): boolean {
	return !(
		event.button !== 0 ||
		event.metaKey ||
		event.ctrlKey ||
		event.shiftKey ||
		event.altKey
	);
}

export interface TabCounts {
	authenticated: boolean;
	/** True while the signed-in player is in a match. */
	live: boolean;
	openContracts: number;
	/** The signed-in merc's season pass level, worn on the Pass tab; null
	 * for a guest. */
	passLevel: number | null;
	tradesWaiting: number;
}

interface TabsProps extends TabCounts {
	onOpen: (tab: PortalTab) => void;
	tab: PortalTab;
}

/** The number on a tab: open contracts on Contracts, trades on Items. */
function countOf(
	id: PortalTab,
	openContracts: number,
	tradesWaiting: number
): number {
	if (id === "contracts") {
		return openContracts;
	}
	return id === "inventory" ? tradesWaiting : 0;
}

/** A tab's corner: its count, else the gold dot of news when something is new
 * there or waits for you (new-marks.ts). A count says more, so it wins,
 * but not over new things inside (`holds`): those lead to the thing itself,
 * and the mark stays while the tab is open until each one is seen. */
function TabBadge({
	count,
	holds,
	mark,
}: {
	count: number;
	holds: boolean;
	mark: boolean;
}) {
	if (holds) {
		return <NewMark className="rn-count rn-new--stay" />;
	}
	if (count > 0) {
		return <span className="rn-count">{count}</span>;
	}
	return mark ? <NewMark className="rn-count" /> : null;
}

/** The Pass tab's icon: the merc's season pass level in the site's level
 * badge (gold number) once signed in, else the tab's glyph. */
function TabIcon({
	entry,
	passLevel,
	size,
}: {
	entry: TabEntry;
	passLevel: number | null;
	size: "sm" | "xs";
}) {
	if (entry.id === "pass" && passLevel !== null) {
		return (
			<LevelBadge
				label={`Season pass level ${passLevel}`}
				level={passLevel}
				size={size}
				tone="pass"
			/>
		);
	}
	return <Glyph name={entry.glyph} />;
}

/** The round red lamp on the Play tab's corner while you are in a match,
 * the same on the top bar and the phone's bar (live/foot.css). */
function MatchLamp({ on }: { on: boolean }) {
	return on ? (
		<span aria-label="In a match" className="lv-dot" role="img" />
	) : null;
}

/** The tabs in the top bar. */
export function MainTabs({
	authenticated,
	live,
	onOpen,
	openContracts,
	passLevel,
	tab,
	tradesWaiting,
}: Omit<TabsProps, "tab"> & {
	/** The screen open, or null on a page that is none of them (/admin). */
	tab: PortalTab | null;
}) {
	const nav = useRef<HTMLElement>(null);
	const tabs = menuTabs(useSeasonTab(), useBoardTabs());
	const marks = useMarks();
	useSettledScreens(tabs);
	// If the row is ever wider than the bar, the tab you are on stays in view.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs on every tab change
	useEffect(() => {
		const row = nav.current;
		const here = row?.querySelector<HTMLElement>('[aria-current="page"]');
		if (!(row && here) || row.scrollWidth <= row.clientWidth) {
			return;
		}
		const offset =
			here.getBoundingClientRect().left - row.getBoundingClientRect().left;
		const left =
			row.scrollLeft + offset - (row.clientWidth - here.offsetWidth) / 2;
		row.scrollTo({ left: Math.max(0, left) });
	}, [tab]);
	return (
		<nav aria-label="Main" className="rn-tabs" ref={nav}>
			{/* The row sizes itself to the room the bar has left (shell.css). */}
			<div className="rn-tabs__row">
				{/* The keys that step through the menu, like a pad's bumpers. */}
				{/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a kbd key cap is never focusable; it only shows the shortcut */}
				<kbd aria-hidden="true" className="rn-key">
					Q
				</kbd>
				{tabs.map((entry) => (
					// A real link, so a crawler can follow it to the screen's own
					// address; a plain click opens the screen in place.
					<a
						aria-current={entry.id === tab ? "page" : undefined}
						// The event's tab has a look of its own (smissmas/event-tab.css).
						data-event-tab={entry.id === "season" ? "" : undefined}
						data-testid={`tab-${entry.id}`}
						href={TAB_ROUTES[entry.id]}
						key={entry.id}
						onClick={(event) => {
							if (plainClick(event)) {
								event.preventDefault();
								onOpen(entry.id);
							}
						}}
					>
						{/* Shown in place of the word when the bar is short of room;
						    the Pass tab's level badge shows always, left of the word. */}
						<span
							className="rn-tabs__icon"
							data-level={
								entry.id === "pass" && passLevel !== null ? "" : undefined
							}
						>
							<TabIcon entry={entry} passLevel={passLevel} size="sm" />
						</span>
						<span className="rn-tabs__label">{entry.label}</span>
						<MatchLamp on={entry.id === "portal" && live} />
						{entry.id === "contracts" ? (
							<ContractsTally authenticated={authenticated} />
						) : null}
						<TabBadge
							count={countOf(entry.id, openContracts, tradesWaiting)}
							holds={tabHoldsNew(marks, entry.id)}
							mark={tabMarked(marks, entry)}
						/>
					</a>
				))}
				{/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a kbd key cap is never focusable; it only shows the shortcut */}
				<kbd aria-hidden="true" className="rn-key">
					E
				</kbd>
			</div>
		</nav>
	);
}

/** The phone's tab bar. */
export function Dock({
	authenticated,
	live,
	onOpen,
	openContracts,
	passLevel,
	tab,
	tradesWaiting,
}: TabsProps) {
	// The open menu: the index of its slot, or null.
	const [dockMenu, setDockMenu] = useState<number | null>(null);
	const season = useSeasonTab();
	const boards = useBoardTabs();
	const tabs = menuTabs(season, boards);
	const slots = dockSlots(season.on, boards);
	const marks = useMarks();
	// A phone turned sideways can be wide enough for the top bar: this bar goes,
	// and its open menu with it.
	const phone = useCredenzaPhone();
	// A new screen, however it was reached, closes the menu.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs on every tab change and every turn
	useEffect(() => {
		setDockMenu(null);
	}, [tab, phone]);
	return (
		<nav aria-label="Main" className="rn-dock">
			{slots.map((slot, index) => {
				const shown = tabEntry(
					tabs,
					slot.tabs.find((id) => id === tab) ?? slot.tabs[0]
				);
				const isPlay = shown.id === "portal";
				const look = {
					"aria-current": slot.tabs.includes(tab)
						? ("page" as const)
						: undefined,
					className: isPlay ? "rn-dock__play" : undefined,
					// The slot the event lives in says so while another of its
					// screens is shown (the bow in smissmas/event-tab.css).
					"data-event-hint":
						slot.tabs.includes("season") && shown.id !== "season"
							? ""
							: undefined,
					"data-event-tab": shown.id === "season" ? "" : undefined,
					"data-testid": `dock-${slot.tabs[0]}`,
				};
				const face = (
					<>
						<span className="rn-dock__icon">
							<TabIcon entry={shown} passLevel={passLevel} size="sm" />
							{/* Only beside its own name: on Records it read as a
							    count of records. */}
							{shown.id === "contracts" ? (
								<ContractsTally authenticated={authenticated} dock />
							) : null}
							{/* The slot's "!" when one of its screens has one. */}
							<TabBadge
								count={slot.tabs.reduce(
									(sum, id) => sum + countOf(id, openContracts, tradesWaiting),
									0
								)}
								holds={slot.tabs.some((id) => tabHoldsNew(marks, id))}
								mark={slot.tabs.some((id) =>
									tabMarked(marks, tabEntry(tabs, id))
								)}
							/>
							<MatchLamp on={isPlay && live} />
						</span>
						<span className="rn-dock__label">{shown.label}</span>
					</>
				);
				if (slot.tabs.length === 1) {
					return (
						<button
							{...look}
							key={slot.tabs[0]}
							onClick={() => onOpen(shown.id)}
							type="button"
						>
							{face}
						</button>
					);
				}
				// A slot with more than one screen opens them in the site's bottom
				// drawer (@renown/ui DropDrawer: the dimmed page, Escape, the tap
				// outside and the swipe down all close it). The bar only shows on
				// a phone (phone.css), so it is always the drawer here.
				return (
					<DropDrawer
						key={slot.tabs[0]}
						onOpenChange={(next) => setDockMenu(next ? index : null)}
						open={phone && dockMenu === index}
					>
						<DropDrawerTrigger {...look}>{face}</DropDrawerTrigger>
						<DropDrawerContent
							drawerClassName="rn-drawer--menu rn-dock__menu"
							label={tabEntry(tabs, slot.tabs[0]).label}
						>
							{slot.tabs.map((id) => {
								const entry = tabEntry(tabs, id);
								return (
									<DropDrawerItem
										aria-current={id === tab ? "page" : undefined}
										data-event-tab={id === "season" ? "" : undefined}
										// The row slides its screen in as the bar's slots do.
										data-sound="panel-open"
										data-testid={`dock-menu-${id}`}
										key={id}
										onClick={() => onOpen(id)}
									>
										<span className="rn-dock__icon">
											<Glyph name={entry.glyph} />
										</span>
										<span className="rn-dock__item">
											<b>{entry.label}</b>
										</span>
										<TabBadge
											count={countOf(id, openContracts, tradesWaiting)}
											holds={tabHoldsNew(marks, id)}
											mark={tabMarked(marks, entry)}
										/>
									</DropDrawerItem>
								);
							})}
						</DropDrawerContent>
					</DropDrawer>
				);
			})}
		</nav>
	);
}
