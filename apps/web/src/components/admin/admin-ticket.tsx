"use client";

// /admin/support/<number>: one support ticket. A new message of the player
// appears without a refresh. An answer goes to where the player wrote from,
// and to their notifications (apps/server tickets/ticket-store.ts); the
// player never sees which of the staff wrote it.

import type { StaffTicket, TicketStatus } from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";
import { useCallback, useState } from "react";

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

export function AdminTicket({ number }: Readonly<{ number: number }>) {
	const read = useCallback(
		(signal: AbortSignal) => readStaffTicket(number, signal),
		[number]
	);
	const { data, error, reload } = useLiveRead(read, "tickets", number);
	const [refusal, setRefusal] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	async function change(status: TicketStatus) {
		setBusy(true);
		const answer = await changeTicketStatus(number, status);
		setRefusal(answer.ok ? null : answer.error);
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
			<MessageComposer
				closeLabel="Answer and close"
				label="Answer the player"
				onSend={async (message, close) => {
					const sent = await answerTicket(number, message, close);
					if (!sent.ok) {
						return sent.error;
					}
					setRefusal(null);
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
