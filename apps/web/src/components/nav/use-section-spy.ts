"use client";

// Which sections of a long page are there and which one is on screen, for
// the phone section bar. A section is there once its element has something
// inside: a panel that waits for its own API answer, or that the answer
// keeps away, gets no tab until it shows. The page scrolls in the window.

import { useCallback, useEffect, useRef, useState } from "react";

import { activeSection, type SectionTop, sameIds } from "./section-tabs";

/** The reading line, as a share of the window's height from its top. */
const READING_LINE = 0.3;
/** Pixels from the page's end that still count as scrolled to the end. */
const END_SLACK = 2;
/** What the reader does to scroll by hand: each one ends a tab's hold. */
const HAND_SCROLL = ["wheel", "touchstart", "keydown"] as const;

export interface SectionSpy {
	/** The section on screen, or null before the first measure. */
	activeId: string | null;
	/** The ids whose sections are on the page now, in the order given. */
	presentIds: readonly string[];
	/** Scrolls to a section and marks it on screen. */
	scrollTo: (id: string) => void;
}

function hasContent(id: string): boolean {
	return Boolean(document.getElementById(id)?.firstElementChild);
}

export function useSectionSpy(ids: readonly string[]): SectionSpy {
	const [presentIds, setPresentIds] = useState<readonly string[]>([]);
	const [activeId, setActiveId] = useState<string | null>(null);
	// The section a tab scrolled to: it stays marked, even when it is too
	// short to reach the reading line, until the reader scrolls by hand.
	const held = useRef<string | null>(null);
	// One string, so a new array with the same ids does not measure again.
	const key = ids.join(" ");

	useEffect(() => {
		const wanted = key.split(" ").filter(Boolean);
		let frame = 0;
		const measure = () => {
			frame = 0;
			const present = wanted.filter(hasContent);
			setPresentIds((current) =>
				sameIds(current, present) ? current : present
			);
			if (held.current && present.includes(held.current)) {
				setActiveId(held.current);
				return;
			}
			const tops: SectionTop[] = present.flatMap((id) => {
				const element = document.getElementById(id);
				return element
					? [{ id, top: element.getBoundingClientRect().top }]
					: [];
			});
			const page = document.documentElement;
			const atBottom =
				window.innerHeight + window.scrollY >= page.scrollHeight - END_SLACK;
			setActiveId(
				activeSection(tops, window.innerHeight * READING_LINE, atBottom)
			);
		};
		const schedule = () => {
			if (!frame) {
				frame = requestAnimationFrame(measure);
			}
		};
		const release = () => {
			held.current = null;
			schedule();
		};
		schedule();
		// Panels show and hide as their answers come in.
		const observer = new MutationObserver(schedule);
		observer.observe(document.body, { childList: true, subtree: true });
		window.addEventListener("scroll", schedule, { passive: true });
		window.addEventListener("resize", schedule);
		for (const type of HAND_SCROLL) {
			window.addEventListener(type, release, { passive: true });
		}
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
			window.removeEventListener("scroll", schedule);
			window.removeEventListener("resize", schedule);
			for (const type of HAND_SCROLL) {
				window.removeEventListener(type, release);
			}
		};
	}, [key]);

	const scrollTo = useCallback((id: string) => {
		const element = document.getElementById(id);
		if (!element) {
			return;
		}
		held.current = id;
		setActiveId(id);
		const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		element.scrollIntoView({
			behavior: still ? "auto" : "smooth",
			block: "start",
		});
	}, []);

	return { activeId, presentIds, scrollTo };
}
