"use client";

// /admin/support/<number>: one support ticket. A new message of the player
// appears without a refresh. An answer goes to where the player wrote from,
// and to their notifications (apps/server tickets/ticket-store.ts); the
// player never sees which of the staff wrote it. When the player wrote while
// staff closed the ticket, it stays open and the page says so.

import type { StaffTicket, TicketStatus } from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";
import { useCallback, useState } from "react";

import { staffDraftKey } from "@/lib/tab-draft";
import { useTimeZone } from "@/lib/time-zone/store";
import { MessageComposer } from "../support/message-composer";
import {
	answerTicket,
	changeTicketStatus,
	readStaffTicket,
} from "../support/support-api";
import { TicketThread } from "../support/ticket-thread";
import { staffStatus, TICKET_SOURCE } from "../support/ticket-words";
import { useLiveRead } from "../support/use-live-read";
import { shortWhen } from "./admin-api";
import { Facts } from "./admin-rows";
import { useStaff } from "./admin-staff-context";
import { LoadFailed, LoadWait, Refused } from "./admin-wait";

/** Who wrote it, from where, and the ids that lead further. */
function TicketFacts({ ticket }: Readonly<{ ticket: StaffTicket }>) {
	const zone = useTimeZone();
	const trace = ticket.errorId ?? ticket.matchId ?? ticket.reportId;
	return (
		<>
			<Facts
				facts={[
					staffStatus(ticket),
					ticket.reporterName,
					TICKET_SOURCE[ticket.source],
					ticket.category,
					ticket.map,
					ticket.server,
					`Opened ${shortWhen(ticket.createdAt, zone)}`,
				]}
			/>
			<p className="sup-links">
				{ticket.steamId ? (
					<Link href={`/admin/players?q=${ticket.steamId}` as Route}>
						Player {ticket.steamId}
					</Link>
				) : null}
				{trace ? (
					<Link
						href={
							`/admin/moderation/trace?q=${encodeURIComponent(trace)}` as Route
						}
					>
						Trace {trace}
					</Link>
				) : null}
			</p>
		</>
	);
}

const STAYS_OPEN =
	"The ticket was not closed: something new came in. Read it, then close again.";

/** A guest's report has no player page and no notifications. */
export function NoAccountNote({ ticket }: Readonly<{ ticket: StaffTicket }>) {
	return ticket.noAccount ? (
		<p data-testid="ticket-no-account">
			This report was sent without an account. An answer here reaches nobody.
		</p>
	) : null;
}

export function AdminTicket({ number }: Readonly<{ number: number }>) {
	const read = useCallback(
		(signal: AbortSignal) => readStaffTicket(number, signal),
		[number]
	);
	const { data, error, reload } = useLiveRead(read, "tickets", number);
	const [refusal, setRefusal] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const draftKey = staffDraftKey(useStaff()?.id, number);
	const seen = data?.messages
		.filter((message) => message.author === "player")
		.at(-1)?.at;

	async function change(status: TicketStatus) {
		setBusy(true);
		const answer = await changeTicketStatus(number, status, seen);
		if (answer.ok) {
			const isRefused = status === "closed" && answer.data !== "closed";
			setRefusal(isRefused ? STAYS_OPEN : null);
		} else {
			setRefusal(answer.error);
		}
		await reload();
		setBusy(false);
	}

	const back = (
		<Link className="rn-btn rn-btn--sm" href={"/admin/support" as Route}>
			All tickets
		</Link>
	);
	if (!data) {
		return (
			<>
				{error ? (
					<LoadFailed onRetry={() => void reload()} text={error.text} />
				) : (
					<LoadWait />
				)}
				{back}
			</>
		);
	}
	const { messages, ticket } = data;
	const isClosed = ticket.status === "closed";
	return (
		<section
			className="rn-panel admin-section sup-staff"
			data-testid="admin-ticket"
		>
			<div className="admin-section__heading">
				<div>
					<h2>
						Ticket {ticket.number}: {ticket.subject}
					</h2>
				</div>
				{back}
			</div>
			<div className="rn-row sup-staff__facts">
				<TicketFacts ticket={ticket} />
			</div>
			<TicketThread
				messages={messages}
				names={{
					assistant: "Renown guide",
					player: ticket.reporterName ?? "Player",
					staff: "Staff",
				}}
				now={Date.now()}
				reader="staff"
			/>
			{error ? (
				<LoadFailed onRetry={() => void reload()} text={error.text} />
			) : null}
			{refusal ? <Refused text={refusal} /> : null}
			<NoAccountNote ticket={ticket} />
			<MessageComposer
				closeLabel="Answer and close"
				draftKey={draftKey}
				key={draftKey}
				label="Answer the player"
				onSend={async (message, close) => {
					const sent = await answerTicket(number, message, {
						close,
						seen,
					});
					if (!sent.ok) {
						return sent.error;
					}
					setRefusal(close && sent.data !== "closed" ? STAYS_OPEN : null);
					await reload();
					return null;
				}}
				placeholder="Answer the player"
				sendLabel="Answer"
			/>
			<button
				className="rn-btn rn-btn--sm"
				disabled={busy}
				onClick={() => void change(isClosed ? "open" : "closed")}
				type="button"
			>
				{isClosed ? "Open the ticket again" : "Close without an answer"}
			</button>
		</section>
	);
}
