// The pages behind a row of tabs on a phone: under the finger they move
// sideways with the next or the previous one beside them, and a tap slides
// them the same way. One for each row of tabs (components/tab-slide.tsx),
// which draws the open page and, while it moves, one more.
//
// The pages move by their own transform, never through React, so a page that
// takes long to draw does not hold up the finger.

import {
	SLIDE_MS,
	slideEase,
	slideShown,
	slideTo,
	slideTop,
	slideTravel,
} from "./slide";
import { liftMark, openTabOf, tapped } from "./tab-mark";
import { besideOf, type SwipeStep } from "./touch";

/** The page beside the open one: the next (1) or the previous (-1). */
export interface Beside {
	id: string;
	side: SwipeStep;
}

interface PagerView {
	beside: Beside | null;
	ids: readonly string[];
	/** Draws a page beside the open one; null for none. */
	onBeside: (beside: Beside | null) => void;
	/** Opens a tab. */
	onPick: (id: string) => void;
	open: string;
	row: HTMLElement | null;
	/** Pages may move: a phone, and no wish for less motion. */
	slides: boolean;
}

const WITHIN = '[data-mode="drawer"], [role="dialog"], .rn-app';
const SCROLLS = /auto|scroll/;
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
/** The air over a row of tabs that comes back in sight, in px. */
const AIR = 8;

const px = (value: number) => `${value}px`;
const across = (x: number) => `translateX(${x}px)`;

/** The box a page scrolls in, no further out than its drawer. */
function scrollerOf(from: Element): HTMLElement | null {
	for (let box: Element | null = from; box; box = box.parentElement) {
		if (
			box instanceof HTMLElement &&
			SCROLLS.test(getComputedStyle(box).overflowY)
		) {
			return box;
		}
		if (box.matches(WITHIN)) {
			break;
		}
	}
	return null;
}

/** How wide the box is that cuts a page off. */
function roomOf(from: Element): number {
	for (let box: Element | null = from; box; box = box.parentElement) {
		if (getComputedStyle(box).overflowX !== "visible") {
			return box.clientWidth;
		}
	}
	return window.innerWidth;
}

export class TabPager {
	private readonly panes = new Map<string, HTMLElement>();
	private readonly refs = new Map<
		string,
		(pane: HTMLElement | null) => (() => void) | undefined
	>();
	private view: PagerView | null = null;
	private scroller: HTMLElement | null = null;
	/** How far the page was scrolled before a shorter one came in. */
	private scrolled = 0;
	private travel = 0;
	/** Where the open page stands, in px; on its way home, where from. */
	private x = 0;
	private since: number | null = null;
	private runs: Animation[] = [];
	private timer: ReturnType<typeof setTimeout> | null = null;
	/** Where the pages stood as the finger took hold. */
	private held = 0;
	/** The page the finger has asked for. */
	private asked: string | null = null;
	private moving = false;
	/** The finger itself opens the tab, right now. */
	private swiping = false;

	/** The ref of one page. */
	ref(id: string) {
		const has = this.refs.get(id);
		if (has) {
			return has;
		}
		const ref = (pane: HTMLElement | null) => {
			if (!pane) {
				return;
			}
			this.panes.set(id, pane);
			if (pagers.has(this)) {
				this.findScroller();
			}
			return () => {
				if (this.panes.get(id) === pane) {
					this.panes.delete(id);
				}
			};
		};
		this.refs.set(id, ref);
		return ref;
	}

	private get pane(): HTMLElement | null {
		return this.panes.get(this.view?.open ?? "") ?? null;
	}

	/** What the pages lie in. */
	get box(): HTMLElement | null {
		return this.pane?.parentElement ?? null;
	}

	/** Whether the pages are on the screen, in this drawer or this page. */
	isIn(within: Element): boolean {
		const { pane } = this;
		return (
			pane !== null &&
			pane.getClientRects().length > 0 &&
			pane.closest(WITHIN) === within
		);
	}

	holds(target: Element): boolean {
		return Boolean(
			this.box?.contains(target) || this.view?.row?.contains(target)
		);
	}

	get slides(): boolean {
		return this.view?.slides === true;
	}

	private idBeside(step: SwipeStep): string | null {
		const { ids = [], open = "" } = this.view ?? {};
		const to = besideOf(ids.indexOf(open), step, ids.length);
		return to === null ? null : (ids[to] ?? null);
	}

	has(step: SwipeStep): boolean {
		return this.idBeside(step) !== null;
	}

	/** Opens the tab a step away, at once. */
	go(step: SwipeStep) {
		const id = this.idBeside(step);
		if (id !== null) {
			this.view?.onPick(id);
		}
	}

	private get now(): number {
		return this.since === null
			? this.x
			: this.x * (1 - slideEase((performance.now() - this.since) / SLIDE_MS));
	}

	private stopRun() {
		for (const run of this.runs) {
			run.cancel();
		}
		this.runs = [];
		if (this.timer) {
			clearTimeout(this.timer);
		}
		this.timer = null;
		this.since = null;
	}

	/** Measures, with the pages' box ready to hold one beside the other. */
	private measure() {
		const { box, pane } = this;
		if (!(box && pane)) {
			return;
		}
		this.moving = true;
		box.dataset.slideIn = "";
		if (this.scroller) {
			this.scroller.dataset.sliding = "";
		}
		this.travel = slideTravel(pane.offsetWidth, roomOf(box));
	}

	/** How far down in its scroller the row of tabs is, else the page. */
	private rowTop(): number {
		const { pane, scroller } = this;
		const row = this.view?.row;
		if (!(pane && scroller)) {
			return 0;
		}
		const mark = row && scroller.contains(row) ? row : pane;
		return (
			mark.getBoundingClientRect().top -
			scroller.getBoundingClientRect().top +
			scroller.scrollTop -
			AIR
		);
	}

	/** Lays the page beside where it will be once it is the open one, or
	 * `down` px from the open one. */
	private lay(down: number) {
		const { box, pane } = this;
		const beside = this.view?.beside;
		const next = beside && this.panes.get(beside.id);
		if (!(box && pane && next)) {
			return;
		}
		const top = pane.offsetTop + down;
		next.style.left = px(pane.offsetLeft);
		next.style.top = px(top);
		next.style.width = px(pane.offsetWidth);
		// A list that scrolls by itself is no longer than the open one.
		if (SCROLLS.test(getComputedStyle(pane).overflowY)) {
			next.style.maxHeight = px(pane.offsetHeight);
		}
	}

	private place(x: number) {
		this.x = x;
		const { pane } = this;
		const beside = this.view?.beside;
		if (pane) {
			pane.style.transform = x === 0 ? "" : across(x);
		}
		const next = beside && this.panes.get(beside.id);
		if (next) {
			next.style.transform = across(x + beside.side * this.travel);
		}
	}

	/** A finger takes hold, also of pages that are still on their way. */
	take() {
		const from = this.now;
		this.stopRun();
		this.held = from;
		this.asked = this.view?.beside?.id ?? null;
		this.measure();
		this.layAhead();
		this.place(from);
	}

	private layAhead() {
		const top = this.scroller?.scrollTop ?? 0;
		this.lay(top - slideTop(top, this.rowTop()));
	}

	/** What the finger has done: where the page is, and the tab it goes to. */
	private under(dx: number) {
		const x = this.held + dx;
		const side: SwipeStep = x < 0 ? 1 : -1;
		const id = x === 0 ? null : this.idBeside(side);
		return { id, shown: slideShown(x, id !== null), side };
	}

	drag(dx: number) {
		const { id, shown, side } = this.under(dx);
		const { view } = this;
		if (!view) {
			return;
		}
		// Once for each page: asked again, a slow one would never be drawn.
		if (id !== null && this.asked !== id) {
			this.asked = id;
			view.onBeside({ id, side });
		}
		this.place(shown);
		const from = view.row ? openTabOf(view.row) : -1;
		if (view.row && from >= 0) {
			liftMark(view.row, from)?.between(
				from,
				id === null ? from : from + side,
				Math.min(1, Math.abs(shown) / (this.travel || 1))
			);
		}
	}

	letGo(dx: number, speed: number) {
		const { id, shown, side } = this.under(dx);
		const { view } = this;
		if (!view) {
			return;
		}
		const on = id !== null && slideTo(shown, speed, this.travel) === side;
		const from = view.row ? openTabOf(view.row) : -1;
		if (view.row && from >= 0) {
			liftMark(view.row, from)?.to(on ? from + side : from);
		}
		if (on && id !== null) {
			this.swiping = true;
			view.onPick(id);
			this.swiping = false;
		} else {
			this.run(shown);
		}
	}

	/** The finger is taken away: all goes back. */
	drop() {
		const row = this.view?.row;
		const from = row ? openTabOf(row) : -1;
		if (row && from >= 0) {
			liftMark(row, from)?.to(from);
		}
		this.run(this.x);
	}

	/** The pages go home from `x`. */
	private run(x: number) {
		const { pane } = this;
		const beside = this.view?.beside;
		this.stopRun();
		this.place(0);
		const move = (el: HTMLElement | null | undefined, home: number) => {
			if (el) {
				this.runs.push(
					el.animate(
						[{ transform: across(home + x) }, { transform: across(home) }],
						{ duration: SLIDE_MS, easing: EASE }
					)
				);
			}
		};
		move(pane, 0);
		if (beside) {
			move(this.panes.get(beside.id), beside.side * this.travel);
		}
		this.x = x;
		this.since = performance.now();
		this.timer = setTimeout(() => this.rest(), SLIDE_MS);
	}

	/** One page again, as if nothing had ever moved. */
	private rest() {
		this.stopRun();
		this.place(0);
		this.moving = false;
		this.asked = null;
		if (this.view?.beside) {
			this.view.onBeside(null);
		} else {
			this.clear();
		}
	}

	/** Their box as it was, once the page beside is gone. */
	private clear() {
		const { box } = this;
		if (box) {
			delete box.dataset.slideIn;
		}
		if (this.scroller) {
			delete this.scroller.dataset.sliding;
		}
	}

	/** Another tab is open: its page comes in from its side, from the top,
	 * and the one before leaves from where it was on the screen. */
	private arrive(beside: Beside) {
		const { scroller } = this;
		const { now: from, scrolled } = this;
		this.stopRun();
		this.measure();
		const old = this.panes.get(beside.id);
		if (scroller) {
			// Only the new page says how far down there is to scroll.
			if (old) {
				old.style.setProperty("position", "fixed", "important");
			}
			scroller.scrollTop = slideTop(scrolled, this.rowTop());
			if (old) {
				old.style.removeProperty("position");
			}
			this.scrolled = scroller.scrollTop;
		}
		this.lay(this.scrolled - scrolled);
		this.run(from - beside.side * this.travel);
	}

	/** After each drawing of the pages. */
	sync(view: PagerView) {
		const before = this.view;
		this.view = view;
		const { box, pane } = this;
		if (!(box && pane)) {
			return;
		}
		this.findScroller();
		if (pane.style.left) {
			for (const name of ["left", "max-height", "top", "width"]) {
				pane.style.removeProperty(name);
			}
		}
		if (before && before.open !== view.open) {
			// A tab that a link or the address opens is just there.
			if (view.beside && (this.swiping || (view.row && tapped(view.row)))) {
				this.arrive(view.beside);
			} else {
				this.rest();
			}
		} else if (!(view.beside || this.moving)) {
			this.clear();
		} else if (view.beside && view.beside.id !== before?.beside?.id) {
			this.layAhead();
			this.place(this.x);
		}
	}

	private findScroller() {
		const { box } = this;
		if (box && !this.scroller?.contains(box)) {
			this.watchScroll(scrollerOf(box));
		}
	}

	private watchScroll(scroller: HTMLElement | null) {
		this.scroller?.removeEventListener("scroll", this.onScroll);
		this.scroller = scroller;
		this.scrolled = scroller?.scrollTop ?? 0;
		scroller?.addEventListener("scroll", this.onScroll, { passive: true });
	}

	private readonly onScroll = () => {
		this.scrolled = this.scroller?.scrollTop ?? 0;
	};

	/** On the site for a finger to find, until the returned function is
	 * called. */
	join(): () => void {
		pagers.add(this);
		this.findScroller();
		return () => {
			pagers.delete(this);
			this.stopRun();
			this.watchScroll(null);
		};
	}
}

const pagers = new Set<TabPager>();

/** The pages a finger at `target` moves. The innermost come first; at their
 * end it is the ones around them, and with none beside any, the innermost
 * give way a little. */
export function pagerAt(
	target: Element,
	within: Element,
	step: SwipeStep
): TabPager | null {
	const here = [...pagers].filter((pager) => pager.isIn(within));
	const around = (one: TabPager, other: TabPager) =>
		one.box !== null &&
		one.box !== other.box &&
		other.box?.contains(one.box) === true;
	const held = here
		.filter((pager) => pager.holds(target))
		.sort((a, b) => Number(around(b, a)) - Number(around(a, b)));
	const list =
		held.length > 0
			? held
			: here
					.filter((pager) => !here.some((other) => around(pager, other)))
					.slice(0, 1);
	return list.find((pager) => pager.has(step)) ?? list[0] ?? null;
}
