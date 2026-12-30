"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { hashEntryState } from "@/lib/hash-entry";

/** Lets Back return to a page the visitor left after a jump to one of its
 * headings (lib/hash-entry.ts). Renders nothing. */
export function HashEntries() {
	const pathname = usePathname();
	const page = useRef<{ path: string; state: unknown } | null>(null);

	useEffect(() => {
		page.current = { path: pathname, state: window.history.state };
	}, [pathname]);

	useEffect(() => {
		const onHash = () => {
			if (page.current?.path !== window.location.pathname) {
				return;
			}
			const state = hashEntryState(window.history.state, page.current.state);
			if (state) {
				window.history.replaceState(state, "", window.location.href);
			}
		};
		window.addEventListener("hashchange", onHash);
		return () => window.removeEventListener("hashchange", onHash);
	}, []);

	return null;
}
