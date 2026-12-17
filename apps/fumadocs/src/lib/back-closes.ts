"use client";

import { useEffect, useRef, useState } from "react";

import { pageDrawers } from "./drawer-stack";

// Back closes a phone drawer (search, Ask AI, the docs menu, "On this page")
// and the page stays (drawer-stack.ts, the same as on renown.tf).

/** Where the docs turn into their phone layout (styles/drawers.css). */
const PHONE = "(max-width: 760px)";

/** True on a phone. False on the server and while the page hydrates. */
export function usePhone(): boolean {
	const [phone, setPhone] = useState(false);
	useEffect(() => {
		const query = window.matchMedia(PHONE);
		const sync = () => setPhone(query.matches);
		sync();
		query.addEventListener("change", sync);
		return () => query.removeEventListener("change", sync);
	}, []);
	return phone;
}

/** While `active`, Back calls `close` instead of leaving the page. */
export function useBackCloses(active: boolean, close: () => void): void {
	const shut = useRef(close);
	shut.current = close;
	useEffect(
		() => (active ? pageDrawers().open(() => shut.current()) : undefined),
		[active]
	);
}
