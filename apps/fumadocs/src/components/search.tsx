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

import { useBackCloses, usePhone } from "@/lib/back-closes";
import { useKeyboardRoom } from "@/lib/keyboard-room";

// The same search Fumadocs opens by default (the index at /api/search), with
// two class names so a phone can show it as a bottom drawer
// (styles/drawers.css), sitting on the on-screen keyboard while it is up.
const client = fetchClient({ api: "/api/search" });

export default function DocsSearch(props: SharedProps) {
	const { search, setSearch, query } = useDocsSearch({ client });
	useKeyboardRoom(props.open);
	// On a phone, Back closes the search drawer and the page stays.
	useBackCloses(usePhone() && props.open, () => props.onOpenChange(false));

	return (
		<SearchDialog
			isLoading={query.isLoading}
			onSearchChange={setSearch}
			search={search}
			{...props}
		>
			<SearchDialogOverlay />
			<SearchDialogContent className="rn-search-drawer">
				<SearchDialogHeader>
					<SearchDialogIcon />
					<SearchDialogInput />
					<SearchDialogClose />
				</SearchDialogHeader>
				<SearchDialogList
					className="rn-search-drawer__list"
					items={query.data === "empty" ? null : query.data}
				/>
			</SearchDialogContent>
		</SearchDialog>
	);
}
