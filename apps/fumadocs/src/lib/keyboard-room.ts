"use client";

import { useEffect } from "react";

/**
 * On a phone the drawers with a text box (search, Ask AI, feedback on a
 * part of a page) sit at the bottom of the window, which is where the
 * on-screen keyboard comes up. While such a drawer is open this tells the
 * styles (styles/drawers.css) how much of the window the keyboard covers
 * (--rn-keyboard) and how tall the part left to see is (--rn-seen), so the
 * drawer sits on top of the keyboard and fits above it.
 */
export function useKeyboardRoom(open: boolean) {
	useEffect(() => {
		const seen = window.visualViewport;
		if (!(open && seen)) {
			return;
		}
		const root = document.documentElement;
		const sync = () => {
			const covered = Math.max(
				0,
				window.innerHeight - seen.height - seen.offsetTop
			);
			root.style.setProperty("--rn-keyboard", `${Math.round(covered)}px`);
			root.style.setProperty("--rn-seen", `${Math.round(seen.height)}px`);
		};
		sync();
		seen.addEventListener("resize", sync);
		seen.addEventListener("scroll", sync);
		return () => {
			seen.removeEventListener("resize", sync);
			seen.removeEventListener("scroll", sync);
			root.style.removeProperty("--rn-keyboard");
			root.style.removeProperty("--rn-seen");
		};
	}, [open]);
}
