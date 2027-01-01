// Keeps the fade on every scroll area of the page in step with where it is
// scrolled (renowntf/renown#314). One watcher for the whole page: it finds
// the areas by SCROLL_FADE_SELECTOR as they come and go, and sets on each
// the four fade lengths that styles/base/scroll-fade.css draws.
import { fadeEdges, SCROLL_FADE_SELECTOR } from "./scroll-fade";

/** How far past its edges a panel with a drop shadow keeps it unmasked. */
const BLEED = 48;
const SCROLLS = /auto|scroll/;

type Area = {
	canX: boolean;
	canY: boolean;
	frame: number;
	off: () => void;
	rtl: boolean;
	shadow: boolean;
	sizes: ResizeObserver;
};

const areas = new Map<HTMLElement, Area>();

const px = (n: number) => `${n}px`;

/** Sets a custom property only when it changes, so a fade is not restarted. */
function put(el: HTMLElement, name: string, value: string) {
	if (el.style.getPropertyValue(name) !== value) {
		el.style.setProperty(name, value);
	}
}

const PROPS = [
	"--fade-top",
	"--fade-bottom",
	"--fade-left",
	"--fade-right",
	"--fade-bleed",
	"--fade-inset-top",
	"--fade-bar-y",
	"--fade-bar-x",
	"--fade-border-right",
	"--fade-border-bottom",
];

function clear(el: HTMLElement) {
	el.removeAttribute("data-fade");
	for (const name of PROPS) {
		el.style.removeProperty(name);
	}
}

/** Reads what can change with the sheet: which ways it scrolls, its shadow. */
function readStyle(el: HTMLElement, area: Area) {
	const style = getComputedStyle(el);
	area.canX = SCROLLS.test(style.overflowX);
	area.canY = SCROLLS.test(style.overflowY);
	area.rtl = style.direction === "rtl";
	area.shadow = style.boxShadow !== "none";
}

/** A header that sticks to the top stays sharp: the fade starts below it. In a
 * phone's drawer it is a step deeper: the sheet's first child, after the name
 * that is only read out. */
function stickyTop(el: HTMLElement): number {
	const top = el.getBoundingClientRect().top + el.clientTop;
	const children = [...el.children];
	const inner = children.slice(0, 3).map((child) => child.firstElementChild);
	for (const child of [...children, ...inner]) {
		if (
			child instanceof HTMLElement &&
			getComputedStyle(child).position === "sticky"
		) {
			const box = child.getBoundingClientRect();
			if (Math.abs(box.top - top) <= 1) {
				return Math.round(box.height);
			}
		}
	}
	return 0;
}

function draw(el: HTMLElement, area: Area) {
	const edges = fadeEdges({
		canX: area.canX,
		canY: area.canY,
		clientHeight: el.clientHeight,
		clientWidth: el.clientWidth,
		rtl: area.rtl,
		scrollHeight: el.scrollHeight,
		scrollLeft: el.scrollLeft,
		scrollTop: el.scrollTop,
		scrollWidth: el.scrollWidth,
	});
	if (!edges) {
		if (el.hasAttribute("data-fade")) {
			clear(el);
		}
		return;
	}
	const style = getComputedStyle(el);
	const borderX =
		Number.parseFloat(style.borderLeftWidth) +
		Number.parseFloat(style.borderRightWidth);
	const borderY =
		Number.parseFloat(style.borderTopWidth) +
		Number.parseFloat(style.borderBottomWidth);
	// The scroll bars keep their full strength: the mask leaves their strip.
	const barY = el.offsetWidth - el.clientWidth - borderX;
	const barX = el.offsetHeight - el.clientHeight - borderY;
	put(el, "--fade-bar-y", px(Math.max(0, barY)));
	put(el, "--fade-bar-x", px(Math.max(0, barX)));
	put(el, "--fade-border-right", style.borderRightWidth);
	put(el, "--fade-border-bottom", style.borderBottomWidth);
	put(el, "--fade-bleed", px(area.shadow ? BLEED : 0));
	put(el, "--fade-inset-top", px(area.canY ? stickyTop(el) : 0));
	put(el, "--fade-top", px(edges.top));
	put(el, "--fade-bottom", px(edges.bottom));
	put(el, "--fade-left", px(edges.left));
	put(el, "--fade-right", px(edges.right));
	if (!el.hasAttribute("data-fade")) {
		el.setAttribute("data-fade", "");
	}
}

function schedule(el: HTMLElement, restyle = false) {
	const area = areas.get(el);
	if (!area) {
		return;
	}
	if (restyle) {
		readStyle(el, area);
	}
	if (area.frame) {
		return;
	}
	area.frame = requestAnimationFrame(() => {
		area.frame = 0;
		if (el.isConnected) {
			draw(el, area);
		}
	});
}

function track(el: HTMLElement) {
	const onScroll = () => schedule(el);
	const sizes = new ResizeObserver(() => schedule(el, true));
	sizes.observe(el);
	for (const child of el.children) {
		sizes.observe(child);
	}
	el.addEventListener("scroll", onScroll, { passive: true });
	const area: Area = {
		canX: false,
		canY: false,
		frame: 0,
		rtl: false,
		shadow: false,
		sizes,
		off: () => {
			el.removeEventListener("scroll", onScroll);
			sizes.disconnect();
			cancelAnimationFrame(area.frame);
			clear(el);
		},
	};
	areas.set(el, area);
	schedule(el, true);
}

/** New children of an area are watched for size too (a chat's new line). */
function watchChildren(el: HTMLElement, area: Area) {
	for (const child of el.children) {
		area.sizes.observe(child);
	}
}

/** Finds new areas, drops gone ones, and redraws areas whose content moved. */
function sweep(changed: Set<Node>) {
	for (const [el, area] of areas) {
		if (!(el.isConnected && el.matches(SCROLL_FADE_SELECTOR))) {
			area.off();
			areas.delete(el);
		}
	}
	const found = document.querySelectorAll<HTMLElement>(SCROLL_FADE_SELECTOR);
	for (const el of found) {
		if (!areas.has(el)) {
			track(el);
		}
	}
	for (const node of changed) {
		for (let at: Node | null = node; at; at = at.parentNode) {
			const area = at instanceof HTMLElement ? areas.get(at) : undefined;
			if (area && at instanceof HTMLElement) {
				if (at === node) {
					watchChildren(at, area);
				}
				schedule(at, true);
			}
		}
	}
}

/** Starts the fades for the page; the return stops them. */
export function startScrollFades(): () => void {
	let frame = 0;
	const changed = new Set<Node>();
	const pages = new MutationObserver((records) => {
		for (const record of records) {
			changed.add(record.target);
		}
		if (!frame) {
			frame = requestAnimationFrame(() => {
				frame = 0;
				const nodes = new Set(changed);
				changed.clear();
				sweep(nodes);
			});
		}
	});
	pages.observe(document.body, {
		attributeFilter: ["class", "data-mode", "role"],
		attributes: true,
		childList: true,
		subtree: true,
	});
	// The sheets for the phone and the desk differ: each area reads again.
	const onResize = () => {
		for (const el of areas.keys()) {
			schedule(el, true);
		}
	};
	window.addEventListener("resize", onResize, { passive: true });
	sweep(new Set());
	return () => {
		pages.disconnect();
		cancelAnimationFrame(frame);
		window.removeEventListener("resize", onResize);
		for (const area of areas.values()) {
			area.off();
		}
		areas.clear();
	};
}
