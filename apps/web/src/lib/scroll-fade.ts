// The soft edge on a scroll area (renowntf/renown#314): the side with more
// to see fades out, the side at its end stays sharp, and an area that does
// not scroll gets no fade at all. The look is shared with titan.tf and
// Update Night: 24px on the top and bottom, 32px on the sides, never more
// than a fifth of the area. styles/base/scroll-fade.css draws it as a mask;
// lib/scroll-fade-watch.ts keeps the numbers here up to date.

/** How long the fade is on the top and bottom, in px. */
export const FADE_Y = 24;
/** How long the fade is on the left and right, in px. */
export const FADE_X = 32;
/** A fade never takes more than this share of the area. */
export const FADE_CAP = 0.2;
/** Less than this much left to scroll counts as the end (zoom rounding). */
const SLACK = 1;

/** Where a scroll area stands, as the browser reports it. */
export type ScrollBox = {
	clientHeight: number;
	clientWidth: number;
	/** The area scrolls up and down (overflow-y is auto or scroll). */
	canY: boolean;
	/** The area scrolls sideways (overflow-x is auto or scroll). */
	canX: boolean;
	/** Right to left: scrollLeft is 0 at the right and goes negative. */
	rtl: boolean;
	scrollHeight: number;
	scrollLeft: number;
	scrollTop: number;
	scrollWidth: number;
};

/** The length of each edge's fade, in px; 0 is a sharp edge. */
export type FadeEdges = {
	bottom: number;
	left: number;
	right: number;
	top: number;
};

/** The fade on each edge, or null when the area has nothing to scroll. */
export function fadeEdges(box: ScrollBox): FadeEdges | null {
	const maxY = box.canY ? box.scrollHeight - box.clientHeight : 0;
	const maxX = box.canX ? box.scrollWidth - box.clientWidth : 0;
	const scrollsY = maxY > SLACK;
	const scrollsX = maxX > SLACK;
	if (!(scrollsY || scrollsX)) {
		return null;
	}
	const y = Math.min(FADE_Y, box.clientHeight * FADE_CAP);
	const x = Math.min(FADE_X, box.clientWidth * FADE_CAP);
	const top = scrollsY ? Math.max(0, box.scrollTop) : 0;
	// Right to left starts at the right edge: scrollLeft runs 0 to -maxX.
	const fromLeft = box.rtl ? maxX + box.scrollLeft : box.scrollLeft;
	const left = scrollsX ? Math.max(0, fromLeft) : 0;
	return {
		top: scrollsY && top > SLACK ? round(y) : 0,
		bottom: scrollsY && maxY - top > SLACK ? round(y) : 0,
		left: scrollsX && left > SLACK ? round(x) : 0,
		right: scrollsX && maxX - left > SLACK ? round(x) : 0,
	};
}

const round = (px: number) => Math.round(px * 10) / 10;

/**
 * Every scroll area of the site, by the selector its sheet scrolls it with.
 * styles/scroll-fade.test.ts fails when a sheet makes a new area scroll and
 * it is in neither this list nor UNFADED, so a new one cannot miss it.
 */
export const SCROLL_FADE_AREAS = [
	// Anything can ask for it by hand.
	"[data-scroll-fade]",
	// Dialogs and drawers (@renown/ui): the phone drawer's body, the desktop
	// dialog, the chat thread.
	'[data-slot="credenza-body"]',
	'[data-slot="drop-drawer-body"]',
	'[data-slot="credenza-content"][data-mode="dialog"]',
	'[data-slot="message-scroller-viewport"]',
	// Rows of tabs and pickers that scroll sideways.
	".jb-bar .rn-picks",
	".mpick .jb-bar .rn-picks",
	".mpick .mpick__list .jb-bar",
	".jb-bar__end",
	".ct-filter .rn-picks",
	'.rn-picks[role="tablist"]:not(.lo-mercs)',
	".sv-fixed .sv-bar .rn-picks",
	".admin-rotations__tabs",
	".sh-tabs__row",
	".rc-views",
	".rn-strip",
	".cb-tabs",
	".cf-sheet__tabs",
	".lk-kinds",
	".rn-tabs",
	// The news line, where it stands still and is moved by hand.
	".rn-wire__window",
	"html[data-low-perf] .rn-wire__window",
	".mc-tabs",
	".nt-chips",
	".s0-nav ol",
	".mv-thumbs",
	// Lists, sidebars and panels that scroll up and down.
	".lsb-body",
	".lb-shop__list",
	".lb-orders__list",
	".lb__side--deploy",
	".mh-card",
	".nt-list",
	".admin-rotations__pool",
	".sc-picker__list",
	".sq:not(.sq--hero) .sq__stage",
	".tf-drop__list",
	".rn-staff__nav",
	".ch-emotes",
	".cf-veil .cf-sheet__body",
	".lv-radar.is-big .lv-radar__body",
	".lv-card",
	".pt-sheet__body",
	".mpick__list",
	".ct-dev > .ct-page",
	".bp",
	".bp.bp--season .bp-track",
	".bp-track",
	".bp.bp--pack > .bp-body > .bp-inspect",
	".sv-fixed .sv-board",
	".sv-fixed :is(.sv-board, .sv-latest, .sv-done) .rn-rows",
	".ct-list__rows",
	".mc-sheet__scroll",
	".ub-panel",
	// Chat threads.
	".ch-panel__list",
	".sup-thread",
	".td-chat ol",
	// Tables and text that scroll.
	".rt-admin__groups",
	".rc-splits__sheet",
	".rb-file__text",
	// Code.
	".admin-trace__stack pre, .admin-trace__data",
] as const;

/**
 * Scroll areas left sharp on purpose. The screen's own scroll is the page
 * itself, as a browser page: its name stays above it and the content runs
 * to the bottom of the window, so there is no edge to soften.
 */
export const UNFADED = [".rn-page__scroll"] as const;

/** One selector for every area that fades. */
export const SCROLL_FADE_SELECTOR = SCROLL_FADE_AREAS.join(", ");
