"use client";

// Chat with support (app/support): a support ticket shown live. The player
// writes, staff answer in the control room (components/admin/admin-ticket.tsx)
// and the answer appears here without a refresh. The thread is on the server,
// so it is the same after closing the page and on another device. It never
// says that somebody is online: staff answer when they are around.

import type { SupportChatAnswer } from "@renown/game-data";
import Link from "next/link";

import { useSession } from "@/lib/use-session";

import { MessageComposer } from "./message-composer";
import { readSupportChat, sendSupportMessage } from "./support-api";
import {
	SupportFailed,
	SupportSheet,
	SupportSignIn,
	SupportWait,
} from "./support-parts";
import { TicketThread } from "./ticket-thread";
import { PLAYER_NAMES, PLAYER_STATUS } from "./ticket-words";
import { useLiveRead } from "./use-live-read";

/** Where the answer comes, as it is for this account. */
export function AnswerNote({ notifies }: Readonly<{ notifies: boolean }>) {
	return notifies ? (
		<p>
			You can close this page. The answer stays here and also comes as a
			notification.
		</p>
	) : (
		<p>
			You can close this page. The answer stays here.{" "}
			<Link className="rn-textlink" href="/account">
				Connect Steam
			</Link>{" "}
			to get a notification too.
		</p>
	);
}

/** The chat as it stands, or what to write first. */
export function SupportChatBody({
	answer,
	now,
}: Readonly<{ answer: SupportChatAnswer; now: number }>) {
	const { chat, notifies } = answer;
	return (
		<>
			<AnswerNote notifies={notifies} />
			{chat ? (
				<>
					<p className="rn-form__fact sup-fact">
						<span>Ticket #{chat.ticket.number}</span>
						<b>{PLAYER_STATUS[chat.ticket.status]}</b>
					</p>
					<TicketThread
						messages={chat.messages}
						names={PLAYER_NAMES}
						now={now}
						reader="player"
					/>
					{chat.ticket.status === "closed" ? (
						<p>Staff closed this chat. Write again to open it.</p>
					) : null}
				</>
			) : (
				<p>
					Say what happened, on which map and when. A Steam link or an error id
					helps too.
				</p>
			)}
		</>
	);
}

function SignedInChat() {
	const { data, error, reload } = useLiveRead(readSupportChat, "support:me");
	if (!data) {
		return error ? (
			<SupportFailed onRetry={() => void reload()} text={error.text} />
		) : (
			<SupportWait />
		);
	}
	return (
		<>
			<SupportChatBody answer={data} now={Date.now()} />
			{error ? (
				<SupportFailed onRetry={() => void reload()} text={error.text} />
			) : null}
			<MessageComposer
				label="Write to support"
				onSend={async (message) => {
					const sent = await sendSupportMessage(message);
					if (!sent.ok) {
						return sent.error;
					}
					await reload();
					return null;
				}}
				placeholder="Write to staff"
			/>
			<Link className="rn-textlink" href="/account/tickets">
				All your tickets
			</Link>
		</>
	);
}

export function SupportChat() {
	const { data: session, isPending } = useSession();
	return (
		<SupportSheet kicker="Renown staff" title="Chat with support">
			<p>
				You write with the people who run Renown, not with a bot. They answer
				when they are around, so it can take a while.
			</p>
			{isPending ? <SupportWait /> : null}
			{isPending || session?.user ? null : (
				<SupportSignIn
					after="After signing in, open the menu and pick Chat with support."
					why="Sign in first, so that only you can read the answer."
				/>
			)}
			{/* Another account starts with nothing of the one before. */}
			{session?.user ? <SignedInChat key={session.user.id} /> : null}
			<Link className="rn-textlink" href="/">
				Back to Play
			</Link>
		</SupportSheet>
	);
}
