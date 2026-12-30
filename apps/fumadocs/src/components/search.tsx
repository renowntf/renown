"use client";

import { useDocsSearch } from "fumadocs-core/search/client";
import { fetchClient } from "fumadocs-core/search/client/fetch";
import {
	SearchDialog,
	SearchDialogClose,
	SearchDialogContent,
	SearchDialogHeader,
	SearchDialogIcon,
	SearchDialogInput,
	SearchDialogList,
	SearchDialogOverlay,
	type SharedProps,
} from "fumadocs-ui/components/dialog/search";
import { useState } from "react";

import { useBackCloses, usePhone } from "@/lib/back-closes";
import { leavingPage } from "@/lib/drawer-stack";
import { useKeyboardRoom } from "@/lib/keyboard-room";
import { leavesFor, pressesButton } from "@/lib/search-picks";

// The same search Fumadocs opens by default (the index at /api/search), with
// two class names so a phone can show it as a bottom drawer
// (styles/drawers.css), sitting on the on-screen keyboard while it is up.
const client = fetchClient({ api: "/api/search" });

const NO_HITS: [] = [];

export default function DocsSearch(props: SharedProps) {
	/** Counts the presses of Try again: a new number asks the same words anew. */
	const [turn, setTurn] = useState(0);
	const { search, setSearch, query } = useDocsSearch({ client }, [turn]);
	const failed = Boolean(query.error) && !query.isLoading;
	useKeyboardRoom(props.open);
	// On a phone, Back closes the search drawer and the page stays.
	useBackCloses(usePhone() && props.open, () => props.onOpenChange(false));

	return (
		<SearchDialog
			isLoading={query.isLoading}
			onSearchChange={setSearch}
			search={search}
			{...props}
			onSelect={(hit) => {
				// The drawer's step back would stop the page that is on its way.
				if (leavesFor(hit, window.location.href)) {
					leavingPage();
				}
			}}
		>
			<SearchDialogOverlay />
			<SearchDialogContent
				className="rn-search-drawer"
				onKeyDownCapture={(event) => {
					if (pressesButton(event)) {
						event.stopPropagation();
					}
				}}
			>
				<SearchDialogHeader>
					<SearchDialogIcon />
					<SearchDialogInput />
					<SearchDialogClose />
				</SearchDialogHeader>
				<SearchDialogList
					className="rn-search-drawer__list"
					// Not the hits of the words before, when the new ones got no answer.
					items={failed ? NO_HITS : query.data === "empty" ? null : query.data}
					{...(failed
						? { Empty: () => <NoAnswer onRetry={() => setTurn(turn + 1)} /> }
						: {})}
				/>
			</SearchDialogContent>
		</SearchDialog>
	);
}

function NoAnswer({ onRetry }: { onRetry: () => void }) {
	return (
		<div
			className="flex flex-col items-center gap-3 py-10 text-center text-sm"
			role="alert"
		>
			<p>The search did not answer. Check your connection and try again.</p>
			<button className="rn-btn rn-btn--sm" onClick={onRetry} type="button">
				Try again
			</button>
		</div>
	);
}
