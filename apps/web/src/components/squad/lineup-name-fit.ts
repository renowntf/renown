"use client";

// How a merc's name fits its tag (lineup-tags.tsx) or plate
// (lineup-plates.tsx). A name wraps only between words, never inside one
// (owner, 8 Dec 2026: "EXAMPL / E DEMO" on a phone), on two lines at most.
// A single word wider than the tag, or a name that needs a third line,
// steps the name's type down, twice at most; if it still does not fit,
// the last line shown ends in "...", and the whole name stays in its title
// and in the tag's label. squad-heads.css and squad-plates.css draw each
// fit (data-fit on .cos-name__text). The profile card (profile-card.tsx) is
// where a merc looks at their own name, so it is never cut there: it keeps
// one line while the smaller type fits, then takes two (cosmetics/sizes.css).

import { type RefObject, useLayoutEffect } from "react";

/** The fits a name tries, in order, after its full size. */
const FITS = ["step", "smaller", "cut"] as const;

/** True when the name does not fit whole: a word sticks out of its box by
 * any part of a pixel (the lines' own boxes, as scrollWidth rounds half a
 * pixel away), or a line falls below the box, where the two-line clamp
 * hides it. */
function overflows(text: HTMLElement): boolean {
	const box = text.getBoundingClientRect();
	const lines = document.createRange();
	lines.selectNodeContents(text);
	for (const line of lines.getClientRects()) {
		if (line.top >= box.bottom - 1) {
			return true;
		}
		if (line.right > box.right + 0.01 || line.left < box.left - 0.01) {
			return true;
		}
	}
	return false;
}

/** Measures the name in `box` again from its full size and gives it the
 * first fit that holds every word whole. */
export function fitName(box: HTMLElement | null) {
	const text = box?.querySelector<HTMLElement>(".cos-name__text");
	if (!text) {
		return;
	}
	delete text.dataset.fit;
	for (const fit of FITS) {
		if (!overflows(text)) {
			break;
		}
		text.dataset.fit = fit;
	}
	if (text.dataset.fit === "cut") {
		text.title = text.textContent ?? "";
	} else {
		text.removeAttribute("title");
	}
}

/** Keeps the name in `box` fitted: when it changes, when the box is
 * resized (the column, the room, a check that arrives) and once the
 * display type has loaded. */
export function useNameFit(box: RefObject<HTMLElement | null>, name: string) {
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new name is measured again
	useLayoutEffect(() => {
		const node = box.current;
		if (!node) {
			return;
		}
		let live = true;
		let frame = 0;
		fitName(node);
		// On the next frame, not inside the observer: a fit resizes the tag,
		// which the lineup observes too (lineup-heads.tsx), and a resize
		// inside an observer's turn loops ("ResizeObserver loop").
		const refit = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => fitName(node));
		};
		const watch = new ResizeObserver(refit);
		watch.observe(node);
		document.fonts.ready.then(() => {
			if (live) {
				refit();
			}
		});
		return () => {
			live = false;
			cancelAnimationFrame(frame);
			watch.disconnect();
		};
	}, [box, name]);
}
