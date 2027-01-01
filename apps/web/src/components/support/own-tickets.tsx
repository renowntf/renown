"use client";

// A player's support tickets (app/account/tickets): everything they reported
// or asked, on the site, in Discord or in the game, and the thread of one.
// Both stay current by the event stream, like the chat. A ticket of somebody
// else answers "No such ticket", the same as one that never was.

import type { PlayerTicket, TicketThread as Thread } from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";
import { type ReactNode, useCallback } from "react";

import {
	SessionCheckPage,
	sessionCheckFailed,
} from "@/components/shell/session-check";
import { SUPPORT_HREF } from "@/lib/site-links";
import { zoneClock } from "@/lib/time-zone/format";
import { useTimeZone } from "@/lib/time-zone/store";
import { useSession } from "@/lib/use-session";

import { MessageComposer } from "./message-composer";
import { readOwnTicket, readOwnTickets, replyToTicket } from "./support-api";
import {
	ShowMore,
	SupportFailed,
	SupportSheet,
	SupportSignIn,
	SupportWait,
} from "./support-parts";
import { TicketThread } from "./ticket-thread";
import { PLAYER_NAMES, playerStatus, TICKET_SOURCE } from "./ticket-words";
import { useLiveRead } from "./use-live-read";
import { useTicketPages } from "./use-ticket-pages";

/** What a signed-in player sees, or the sign-in step. */
function ForPlayer({ children }: Readonly<{ children: ReactNode }>) {
	const sessionCheck = useSession();
	const { data: session, isPending, refetch } = sessionCheck;
	if (isPending) {
		return <SupportWait />;
	}
	// No answer is not a guest: the player may well be signed in.
	if (sessionCheckFailed(sessionCheck)) {
		return <SessionCheckPage label="Tickets" onRetry={() => refetch()} />;
	}
	return session?.user ? (
		<div className="sup-own" key={session.user.id}>
			{children}
		</div>
	) : (
		<SupportSignIn why="Sign in with the account you wrote from to read its tickets." />
	);
}

export function TicketRows({
	now,
	tickets,
}: Readonly<{ now: number; tickets: readonly PlayerTicket[] }>) {
	const zone = useTimeZone();
	return (
		<ul className="sup-tickets" data-testid="own-tickets">
			{tickets.map((ticket) => (
				<li key={ticket.number}>
					<Link href={`/account/tickets/${ticket.number}` as Route}>
						<b>{ticket.subject}</b>
						<span>
							{[
								`Ticket ${ticket.number}`,
								playerStatus(ticket),
								TICKET_SOURCE[ticket.source],
								zoneClock(ticket.updatedAt, now, zone),
							].join(" · ")}
						</span>
					</Link>
				</li>
			))}
		</ul>
	);
}

function TicketList() {
	const { data, error, reload, showMore } = useTicketPages(
		readOwnTickets,
		"support:me"
	);
	if (!data) {
		return error ? (
			<SupportFailed onRetry={() => void reload()} text={error.text} />
		) : (
			<SupportWait />
		);
	}
	if (data.tickets.length === 0) {
		return <p>You have no tickets yet.</p>;
	}
	return (
		<>
			<TicketRows now={Date.now()} tickets={data.tickets} />
			{error ? (
				<SupportFailed onRetry={() => void reload()} text={error.text} />
			) : null}
			{data.next ? (
				<ShowMore onMore={showMore} shown={data.tickets.length} />
			) : null}
		</>
	);
}

export function OwnTickets() {
	return (
		<SupportSheet kicker="Renown staff" title="Your tickets">
			<ForPlayer>
				<TicketList />
				<Link className="rn-btn rn-btn--go" href={SUPPORT_HREF}>
					Chat with support
				</Link>
			</ForPlayer>
			<Link className="rn-textlink" href="/account">
				Back to your account
			</Link>
		</SupportSheet>
	);
}

/** One ticket as its player reads it. */
export function OwnThread({
	now,
	thread: { messages, ticket },
}: Readonly<{ now: number; thread: Thread }>) {
	return (
		<>
			<h2 className="sup-subject">{ticket.subject}</h2>
			<p className="rn-form__fact sup-fact">
				<span>
					{[TICKET_SOURCE[ticket.source], ticket.map, ticket.server]
						.filter(Boolean)
						.join(" · ")}
				</span>
				<b>{playerStatus(ticket)}</b>
			</p>
			<TicketThread
				messages={messages}
				names={PLAYER_NAMES}
				now={now}
				reader="player"
			/>
			{ticket.status === "closed" ? (
				<p>Staff closed this ticket. Write again to open it.</p>
			) : null}
		</>
	);
}

function LiveTicket({ number }: Readonly<{ number: number }>) {
	const read = useCallback(
		(signal: AbortSignal) => readOwnTicket(number, signal),
		[number]
	);
	const { data, error, reload } = useLiveRead(read, "support:me", number);
	if (!data) {
		if (!error) {
			return <SupportWait />;
		}
		return error.status === 404 ? (
			<p data-testid="ticket-missing">
				There is no ticket {number} on this account. It may belong to another
				account of yours.
			</p>
		) : (
			<SupportFailed onRetry={() => void reload()} text={error.text} />
		);
	}
	return (
		<>
			<OwnThread now={Date.now()} thread={data} />
			{error ? (
				<SupportFailed onRetry={() => void reload()} text={error.text} />
			) : null}
			<MessageComposer
				draftKey={`rn-ticket-draft:${number}`}
				label="Write to staff in this ticket"
				onSend={async (message) => {
					const sent = await replyToTicket(number, message);
					if (!sent.ok) {
						return sent.error;
					}
					await reload();
					return null;
				}}
				placeholder="Write to staff"
			/>
		</>
	);
}

export function OwnTicket({ number }: Readonly<{ number: number }>) {
	return (
		<SupportSheet kicker="Renown staff" title={`Ticket ${number}`}>
			<ForPlayer>
				<LiveTicket number={number} />
			</ForPlayer>
			<Link className="rn-textlink" href="/account/tickets">
				All your tickets
			</Link>
		</SupportSheet>
	);
}
