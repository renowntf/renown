import type { Route } from "next";
import { permanentRedirect } from "next/navigation";

import { statsRedirectHref } from "@/components/records-routes";

// Stats was a page of its own until 12 Dec 2026; its boards, MvM stats,
// achievements, classes and weapons are views of Records now. Every old
// address answers a permanent redirect there with its query kept, and the
// browser keeps an old #achievements, #classes, #mvm, #maps or #records,
// which Records opens as its view (records-view.tsx).

interface Props {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function StatsPage({ searchParams }: Props) {
	const asked = await searchParams;
	const query = new URLSearchParams();
	for (const [key, value] of Object.entries(asked)) {
		for (const each of [value ?? []].flat()) {
			query.append(key, each);
		}
	}
	permanentRedirect(statsRedirectHref(query) as Route);
}
