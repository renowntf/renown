"use client";

// /admin/support: the support tickets, the support chats among them, the
// last changed first. The list is read again as soon as a ticket opens, gets
// a message or changes (the topic `tickets`). A ticket opens on its own page
// (admin-ticket.tsx).

import type { StaffTicket } from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";

import { useTimeZone } from "@/lib/time-zone/store";
import { type DropdownOption, TfDropdown } from "../portal/tf-dropdown";
import { readStaffTickets } from "../support/support-api";
import { ShowMore } from "../support/support-parts";
import {
	STAFF_GUIDED,
	STAFF_STATUS,
	staffStatus,
	TICKET_SOURCE,
} from "../support/ticket-words";
import { useTicketPages } from "../support/use-ticket-pages";
import { shortWhen } from "./admin-api";
import { useRefreshTurn } from "./admin-refresh";
import { Empty, Facts, Row, Rows } from "./admin-rows";
import { LoadFailed, LoadWait } from "./admin-wait";
import {
	filterQuery,
	openingFilters,
	type SourceFilter,
	type StatusFilter,
	saveFilters,
	savedFilters,
	searchedEverywhere,
	TICKET_SEARCH_MAX,
	type TicketFilters,
} from "./ticket-filters";

import "../../styles/support.css";

const STATUSES: readonly DropdownOption<StatusFilter>[] = [
	{ label: "Not closed", value: "active" },
	{ label: STAFF_STATUS.open, value: "open" },
	{ label: STAFF_GUIDED, value: "guided" },
	{ label: STAFF_STATUS.answered, value: "answered" },
	{ label: STAFF_STATUS.closed, value: "closed" },
	{ label: "All", value: "all" },
];

const SOURCES: readonly DropdownOption<SourceFilter>[] = [
	{ label: "Anywhere", value: "any" },
	{ label: TICKET_SOURCE.site, value: "site" },
	{ label: TICKET_SOURCE.discord, value: "discord" },
	{ label: TICKET_SOURCE.steam, value: "steam" },
	{ label: TICKET_SOURCE.game, value: "game" },
];

function Filters({
	filters,
	onChange,
}: Readonly<{
	filters: TicketFilters;
	onChange: (next: Partial<TicketFilters>) => void;
}>) {
	const [text, setText] = useState(filters.q);
	return (
		<search>
			<form
				className="rn-staff__find"
				onSubmit={(event: FormEvent<HTMLFormElement>) => {
					event.preventDefault();
					onChange({ q: text.trim() });
				}}
			>
				<TfDropdown
					label="Status"
					onChange={(status) => onChange({ status })}
					options={STATUSES}
					value={filters.status}
				/>
				<TfDropdown
					label="Came from"
					onChange={(source) => onChange({ source })}
					options={SOURCES}
					value={filters.source}
				/>
				<label>
					Ticket, report or Steam ID
					<input
						autoComplete="off"
						className="rn-input"
						maxLength={TICKET_SEARCH_MAX}
						name="q"
						onChange={(event) => setText(event.target.value)}
						spellCheck={false}
						type="search"
						value={text}
					/>
				</label>
				<button className="rn-btn rn-btn--blu" type="submit">
					Search
				</button>
			</form>
		</search>
	);
}

/** A ticket in the list. Its words were typed by a player: text only. */
export function TicketRow({ ticket }: Readonly<{ ticket: StaffTicket }>) {
	const zone = useTimeZone();
	return (
		<Row
			buttons={
				<Link
					className="rn-btn rn-btn--sm"
					href={`/admin/support/${ticket.number}` as Route}
				>
					Open
				</Link>
			}
			testId="admin-ticket-row"
		>
			<p className="rn-staff__name">
				{ticket.subject}
				<span className="rn-tag">{staffStatus(ticket)}</span>
			</p>
			<Facts
				facts={[
					`Ticket ${ticket.number}`,
					ticket.reporterName ?? ticket.steamId,
					TICKET_SOURCE[ticket.source],
					ticket.category,
					ticket.messageCount === 1
						? "1 message"
						: `${ticket.messageCount} messages`,
					shortWhen(ticket.updatedAt, zone),
				]}
			/>
		</Row>
	);
}

export function AdminTickets() {
	const [filters, setFilters] = useState(() =>
		openingFilters(window.location.search, savedFilters())
	);
	const query = filterQuery(filters);
	const everywhere = searchedEverywhere(filters);
	const readPage = useCallback(
		(before: string | null, signal: AbortSignal) =>
			readStaffTickets(query, before, signal),
		[query]
	);
	const { data, error, reload, showMore } = useTicketPages(readPage, "tickets");
	const turn = useRefreshTurn();
	// The page's Refresh button; the first read is the hook's own.
	useEffect(() => {
		if (turn > 0) {
			void reload();
		}
	}, [reload, turn]);

	useEffect(() => {
		saveFilters(filters);
		window.history.replaceState(
			null,
			"",
			`${window.location.pathname}${query}`
		);
	}, [filters, query]);

	return (
		<section className="rn-panel admin-section" data-testid="admin-tickets">
			<div className="admin-section__heading">
				<div>
					<h2>Tickets</h2>
					{data ? (
						<p>
							{data.counts.open} wait for an answer, {data.counts.guided} with
							the guide, {data.counts.answered} answered, {data.counts.closed}{" "}
							closed
						</p>
					) : null}
				</div>
			</div>
			<Filters
				filters={filters}
				onChange={(next) => setFilters({ ...filters, ...next })}
			/>
			{error ? (
				<LoadFailed onRetry={() => void reload()} text={error.text} />
			) : null}
			{data || error ? null : <LoadWait />}
			{data?.tickets.length === 0 ? (
				<>
					<Empty>
						{everywhere
							? "No ticket under these filters matches that."
							: "No tickets here."}
					</Empty>
					{everywhere ? (
						<button
							className="rn-btn rn-btn--sm rn-staff__more"
							onClick={() => setFilters(everywhere)}
							type="button"
						>
							Search all tickets
						</button>
					) : null}
				</>
			) : null}
			{data && data.tickets.length > 0 ? (
				<Rows>
					{data.tickets.map((ticket) => (
						<TicketRow key={ticket.number} ticket={ticket} />
					))}
				</Rows>
			) : null}
			{data?.next ? (
				<ShowMore onMore={showMore} shown={data.tickets.length} />
			) : null}
		</section>
	);
}
