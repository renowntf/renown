// The mark on the open tab, on its way from one tab to another on a phone:
// under the finger while a page is dragged (tab-pager.ts), and gliding after
// a tap, for every row of tabs of the site.
//
// At rest a row is the row as its own sheet draws it. On the way two copies
// of it stand in its place: one with no tab open, and over it, cut to the
// mark, one with every tab open. Between them goes the open tab's own plate.
// So each row keeps its look, the plate fits tabs of any width, and a name
// changes colour where the plate passes over it. styles/base/slide.css.

import {
	boxBetween,
	rowScroll,
	SLIDE_MS,
	slideEase,
	type TabBox,
} from "./slide";

/** A phone that does not ask for less motion. */
export const SLIDES =
	"(max-width: 760px) and (prefers-reduced-motion: no-preference)";

/** A row of tabs; one of filter chips says so itself. */
const ROW = '[role="tablist"], [data-tab-row]';
const TAB = '[role="tab"], [aria-pressed]';
const OPEN = '[aria-selected="true"], [aria-pressed="true"]';
const ON = "is-on";

/** What the plate takes from the open tab. */
const LOOK = [
	"background-color",
	"background-image",
	"background-origin",
	"background-position",
	"background-repeat",
	"background-size",
	"border-radius",
	"box-shadow",
];

const px = (value: number) => `${value}px`;

const tabsOf = (row: Element) => [...row.querySelectorAll<HTMLElement>(TAB)];

/** A row that looks as this one does with every tab open, or with none. */
function copyOf(row: HTMLElement, open: boolean): HTMLElement {
	const copy = row.cloneNode(true) as HTMLElement;
	for (const el of [copy, ...copy.querySelectorAll("[id], [data-testid]")]) {
		el.removeAttribute("id");
		el.removeAttribute("data-testid");
	}
	copy.dataset.tabCopy = "";
	copy.inert = true;
	copy.setAttribute("aria-hidden", "true");
	const marked = copy.querySelector(`.${ON}`) !== null;
	for (const tab of tabsOf(copy)) {
		const state = tab.hasAttribute("aria-pressed")
			? "aria-pressed"
			: "aria-selected";
		tab.setAttribute(state, String(open));
		if (marked) {
			tab.classList.toggle(ON, open);
		}
	}
	return copy;
}

/** Puts a copy exactly where its row is. */
function lay(copy: HTMLElement, row: HTMLElement) {
	copy.style.width = px(row.offsetWidth);
	copy.style.height = px(row.offsetHeight);
	copy.style.left = "0px";
	copy.style.top = "0px";
	row.parentElement?.append(copy);
	const want = row.getBoundingClientRect();
	const has = copy.getBoundingClientRect();
	copy.style.left = px(want.left - has.left);
	copy.style.top = px(want.top - has.top);
	copy.scrollLeft = row.scrollLeft;
}

/** Scrolls a row that is too long for the screen to a tab of it. */
export function showTab(row: HTMLElement, tab: HTMLElement, smooth: boolean) {
	if (row.scrollWidth <= row.clientWidth) {
		return;
	}
	const left =
		tab.getBoundingClientRect().left -
		row.getBoundingClientRect().left +
		row.scrollLeft;
	row.scrollTo({
		behavior: smooth ? "smooth" : "auto",
		left: rowScroll({ left, width: tab.offsetWidth }, row),
	});
}

/** One row's mark on its way. */
class Mark {
	private at: TabBox;
	private readonly boxes: TabBox[];
	private frame = 0;
	private goal: number | null = null;
	private readonly idle: HTMLElement;
	private readonly lit: HTMLElement;
	private readonly plate = document.createElement("tab-plate");
	private readonly radius: string;
	private readonly row: HTMLElement;

	constructor(row: HTMLElement, open: number) {
		this.row = row;
		this.idle = copyOf(row, false);
		this.lit = copyOf(row, true);
		if (row.parentElement) {
			row.parentElement.dataset.tabMarked = "";
		}
		lay(this.idle, row);
		lay(this.lit, row);
		const edge = this.lit.getBoundingClientRect();
		const tabs = tabsOf(this.lit);
		this.boxes = tabs.map((tab) => {
			const box = tab.getBoundingClientRect();
			return {
				height: box.height,
				left: box.left - edge.left + this.lit.scrollLeft,
				top: box.top - edge.top,
				width: box.width,
			};
		});
		const look = getComputedStyle(tabs[open] ?? this.lit);
		for (const name of LOOK) {
			this.plate.style.setProperty(name, look.getPropertyValue(name));
		}
		this.radius = look.getPropertyValue("border-radius") || "0px";
		this.plate.dataset.tabPlate = "";
		this.idle.append(this.plate);
		// From here on its tabs have no plate of their own.
		this.lit.dataset.tabCopy = "lit";
		row.dataset.tabLifted = "";
		this.at = this.boxOf(open);
		this.place(this.at);
	}

	private boxOf(tab: number): TabBox {
		return this.boxes[tab] ?? { height: 0, left: 0, top: 0, width: 0 };
	}

	private place(box: TabBox) {
		this.at = box;
		const scrolled = this.row.scrollLeft;
		this.idle.scrollLeft = scrolled;
		this.lit.scrollLeft = scrolled;
		const { style } = this.plate;
		style.transform = `translate(${box.left}px, ${box.top}px)`;
		style.width = px(box.width);
		style.height = px(box.height);
		const left = box.left - scrolled;
		const right = this.lit.offsetWidth - left - box.width;
		const bottom = this.lit.offsetHeight - box.top - box.height;
		this.lit.style.clipPath = `inset(${box.top}px ${right}px ${bottom}px ${left}px round ${this.radius})`;
	}

	/** Under a finger that is `part` of the way from one tab to another. */
	between(from: number, to: number, part: number) {
		cancelAnimationFrame(this.frame);
		this.goal = null;
		this.place(boxBetween(this.boxOf(from), this.boxOf(to), part));
	}

	/** Goes on to a tab by itself, and is the row's own again there. */
	to(tab: number) {
		if (this.goal === tab) {
			return;
		}
		cancelAnimationFrame(this.frame);
		this.goal = tab;
		const from = this.at;
		const to = this.boxOf(tab);
		const real = tabsOf(this.row)[tab];
		if (real) {
			showTab(this.row, real, true);
		}
		const since = performance.now();
		const step = (now: number) => {
			const part = Math.max(0, now - since) / SLIDE_MS;
			if (part >= 1 || !this.row.isConnected) {
				this.drop();
				return;
			}
			this.place(boxBetween(from, to, slideEase(part)));
			this.frame = requestAnimationFrame(step);
		};
		this.frame = requestAnimationFrame(step);
	}

	drop() {
		cancelAnimationFrame(this.frame);
		marks.delete(this.row);
		this.idle.remove();
		this.lit.remove();
		delete this.row.dataset.tabLifted;
		if (this.row.parentElement) {
			delete this.row.parentElement.dataset.tabMarked;
		}
	}
}

const marks = new Map<HTMLElement, Mark>();

/** The mark of a row, off its tab `open`; the one already on its way comes
 * first. Null for a row that is not on the screen. */
export function liftMark(row: HTMLElement, open: number): Mark | null {
	const has = marks.get(row);
	if (has) {
		return has;
	}
	if (open < 0 || row.getClientRects().length === 0) {
		return null;
	}
	const mark = new Mark(row, open);
	marks.set(row, mark);
	return mark;
}

/** The place of the open tab in its row; -1 for none. */
export const openTabOf = (row: Element) =>
	tabsOf(row).findIndex((tab) => tab.matches(OPEN));

/** A tap counts for the tab that opens within this time. */
const TAP_MS = 4000;
let tap: { at: number; row: Element } | null = null;

/** Whether the tab that opens in a row now is one a finger tapped. */
export const tapped = (row: Element): boolean =>
	tap?.row === row && performance.now() - tap.at < TAP_MS;

/** Lets the mark glide of a row whose tab is tapped, until the returned
 * function is called. `slides` says whether this is a phone that may. */
export function watchTabs(slides: () => boolean): () => void {
	const onClick = ({ target }: MouseEvent) => {
		const row = target instanceof Element ? target.closest(ROW) : null;
		tap = row && { at: performance.now(), row };
	};
	window.addEventListener("click", onClick, true);
	const watch = new MutationObserver((records) => {
		if (!slides()) {
			return;
		}
		const moves = new Map<HTMLElement, { from?: Element; to?: Element }>();
		for (const { attributeName, oldValue, target } of records) {
			const row =
				target instanceof HTMLElement && attributeName && target.matches(TAB)
					? target.closest<HTMLElement>(ROW)
					: null;
			if (!(row && target instanceof HTMLElement)) {
				continue;
			}
			const move = moves.get(row) ?? {};
			if (target.matches(OPEN)) {
				move.to = target;
			} else if (oldValue === "true") {
				move.from = target;
			}
			moves.set(row, move);
		}
		for (const [row, { from, to }] of moves) {
			const tabs: Element[] = tabsOf(row);
			if (to && (marks.has(row) || (from && tapped(row)))) {
				liftMark(row, from ? tabs.indexOf(from) : -1)?.to(tabs.indexOf(to));
			}
		}
	});
	watch.observe(document.body, {
		attributeFilter: ["aria-pressed", "aria-selected"],
		attributeOldValue: true,
		subtree: true,
	});
	return () => {
		window.removeEventListener("click", onClick, true);
		watch.disconnect();
		for (const mark of [...marks.values()]) {
			mark.drop();
		}
	};
}
