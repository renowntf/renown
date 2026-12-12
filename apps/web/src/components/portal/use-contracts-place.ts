"use client";

// The Contracts tab open (contracts-place.ts) as the page holds it: read from
// the address's hash, kept in step as the portal moves the address, and
// written back when a tab is picked. The same way the Store holds its own
// (use-store-place.ts).

import { useCallback, useEffect, useState } from "react";

import {
	type ContractsTab,
	contractsHashOf,
	contractsTabOfHash,
} from "./contracts-place";
import { PORTAL_GO_EVENT } from "./store-nav";

export function useContractsPlace(
	initial: ContractsTab = "contracker"
): [ContractsTab, (tab: ContractsTab) => void] {
	const [tab, setTab] = useState<ContractsTab>(initial);
	useEffect(() => {
		function read() {
			setTab(contractsTabOfHash(window.location.hash));
		}
		read();
		// The portal moves the address first; read it once it has.
		function soon() {
			window.setTimeout(read, 0);
		}
		window.addEventListener("popstate", read);
		window.addEventListener("hashchange", read);
		window.addEventListener(PORTAL_GO_EVENT, soon);
		return () => {
			window.removeEventListener("popstate", read);
			window.removeEventListener("hashchange", read);
			window.removeEventListener(PORTAL_GO_EVENT, soon);
		};
	}, []);
	const go = useCallback((next: ContractsTab) => {
		setTab(next);
		const { pathname, search } = window.location;
		window.history.replaceState(
			window.history.state,
			"",
			`${pathname}${search}${contractsHashOf(next)}`
		);
	}, []);
	return [tab, go];
}
