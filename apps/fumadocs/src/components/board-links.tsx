"use client";

// renown.tf's Stats and Records tabs in the manual's top bar and footer. Like
// on renown.tf, each shows only while its page has a board with rows: the
// main site answers { open, pages } at BOARDS_GATE_URL, and anything but an
// explicit true for the page (an error, no answer yet, the static HTML)
// keeps its tab hidden.

import { useSyncExternalStore } from "react";

import { BOARD_LINKS, BOARDS_GATE_URL } from "@/lib/layout.shared";

type BoardPage = (typeof BOARD_LINKS)[number]["page"];
type OpenPages = Readonly<Record<BoardPage, boolean>>;

const CLOSED: OpenPages = { records: false, stats: false };

let open: OpenPages = CLOSED;
let asked = false;
const listeners = new Set<() => void>();

/** Each board page open only for an explicit true in the main site's answer. */
export function boardPagesFrom(answer: unknown): OpenPages {
	const pages =
		typeof answer === "object" && answer !== null
			? (answer as { pages?: unknown }).pages
			: undefined;
	if (typeof pages !== "object" || pages === null) {
		return CLOSED;
	}
	const said = pages as Record<string, unknown>;
	return { records: said.records === true, stats: said.stats === true };
}

function watch(listener: () => void) {
	listeners.add(listener);
	if (!asked) {
		asked = true;
		fetch(BOARDS_GATE_URL, { credentials: "omit" })
			.then((response) => (response.ok ? response.json() : null))
			.then((body: unknown) => {
				open = boardPagesFrom(body);
				for (const each of listeners) {
					each();
				}
			})
			.catch(() => {
				// No answer: the tabs stay hidden.
			});
	}
	return () => {
		listeners.delete(listener);
	};
}

/** The Stats and Records links that are open, as top bar tabs or as footer
 *  list items. */
export function BoardLinks({ listItems = false }: { listItems?: boolean }) {
	const shown = useSyncExternalStore(
		watch,
		() => open,
		() => CLOSED
	);
	return BOARD_LINKS.filter((link) => shown[link.page]).map((link) =>
		listItems ? (
			<li key={link.href}>
				<a href={link.href}>{link.label}</a>
			</li>
		) : (
			<a href={link.href} key={link.href}>
				{link.label}
			</a>
		)
	);
}
