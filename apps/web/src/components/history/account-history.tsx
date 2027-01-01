"use client";

// A merc's account history (#210): XP, Australium bars, items and tokens,
// newest first, with the filters and the page in the address. The Account
// page's History and the admin portal's Players page draw the same list from
// their own routes.

import {
	HISTORY_KIND_LABELS,
	HISTORY_KINDS,
	type HistoryKind,
	type HistoryWay,
} from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

import { SkelLines } from "@/components/skeleton-bars";
import { useTimeZone } from "@/lib/time-zone/store";
import {
	type HistoryPlace,
	historyHref,
	historyPlace,
	isPlainPlace,
} from "./history-address";
import { HistoryDays, HistorySince, HistoryTotals } from "./history-list";
import { useAccountHistory } from "./use-account-history";
import { useKeptFilter } from "./use-kept-filter";
import "../../styles/account-history.css";

const KINDS: readonly { label: string; value: HistoryKind | null }[] = [
	{ label: "All", value: null },
	...HISTORY_KINDS.map((value) => ({
		label: HISTORY_KIND_LABELS[value],
		value,
	})),
];
const WAYS: readonly { label: string; value: HistoryWay | null }[] = [
	{ label: "In and out", value: null },
	{ label: "In", value: "gained" },
	{ label: "Out", value: "spent" },
];

/** One row of filters; the one in force is the current link. */
function Picks({
	href,
	label,
	options,
	picked,
}: Readonly<{
	href: (value: string | null) => string;
	label: string;
	options: readonly { label: string; value: string | null }[];
	picked: string | null;
}>) {
	return (
		<nav aria-label={label} className="ah-picks">
			{options.map((option) => (
				<Link
					aria-current={option.value === picked ? "true" : undefined}
					href={href(option.value) as Route}
					key={option.label}
					scroll={false}
				>
					{option.label}
				</Link>
			))}
		</nav>
	);
}

export function AccountHistoryView({
	api,
	base,
	keep,
	noSteam,
	wall = false,
}: Readonly<{
	/** The API route that answers this merc's history. */
	api: string;
	/** The page's own address, without filters. */
	base: string;
	/** Where this browser keeps the page's filter. */
	keep: string;
	/** Shown instead when the account has no Steam account (409). */
	noSteam?: ReactNode;
	/** On the admin portal's dark panel, not on paper. */
	wall?: boolean;
}>) {
	const place = historyPlace(useSearchParams());
	const zone = useTimeZone();
	useKeptFilter(keep, base, place);
	const { failed, history, reload, waiting } = useAccountHistory(
		historyHref(api, place)
	);
	const to = (change: Partial<HistoryPlace>) =>
		historyHref(base, { ...place, before: null, ...change });
	if (noSteam && failed?.status === 409) {
		return noSteam;
	}
	return (
		<div className="ah" data-wall={wall || undefined}>
			<HistoryTotals totals={history?.totals ?? null} />
			<div className="ah-filters">
				<Picks
					href={(kind) => to({ kind: kind as HistoryKind | null })}
					label="What"
					options={KINDS}
					picked={place.kind}
				/>
				<Picks
					href={(way) => to({ way: way as HistoryWay | null })}
					label="In or out"
					options={WAYS}
					picked={place.way}
				/>
			</div>
			{failed ? (
				<div className="ah-none" role="alert">
					<p>{failed.error}</p>
					<button className="rn-btn rn-btn--sm" onClick={reload} type="button">
						Try again
					</button>
				</div>
			) : null}
			{history || failed ? null : (
				<SkelLines
					height={44}
					label="Loading the history"
					widths={["34%", "100%", "100%", "100%", "100%"]}
				/>
			)}
			{history && !failed ? (
				<div aria-busy={waiting} className="ah-days" data-testid="history">
					{history.lines.length > 0 ? (
						<HistoryDays lines={history.lines} zone={zone} />
					) : (
						<p className="ah-none">
							{isPlainPlace(place)
								? "Nothing yet. Play a match and it shows up here."
								: "Nothing here with these filters."}
						</p>
					)}
				</div>
			) : null}
			{place.before || history?.next ? (
				<nav aria-label="Pages" className="ah-pages">
					{place.before ? (
						<Link className="rn-btn rn-btn--sm" href={to({}) as Route}>
							Newest
						</Link>
					) : null}
					{history?.next && !failed ? (
						<Link
							className="rn-btn rn-btn--sm"
							href={to({ before: history.next }) as Route}
						>
							Older
						</Link>
					) : null}
				</nav>
			) : null}
			{history ? <HistorySince since={history.since} zone={zone} /> : null}
		</div>
	);
}
