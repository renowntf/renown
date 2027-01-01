"use client";

// Chat with support (app/support): a support ticket shown live. The player
// writes, and the guide answers first, as a search of its pages and never as
// a person (apps/server guide/guide-answer.ts). "Talk to a person", or a
// message it finds nothing for, leaves the chat to staff, who answer in the
// control room (components/admin/admin-ticket.tsx); the answer appears here
// without a refresh. The thread is on the server,
// so it is the same after closing the page and on another device. It never
// says that somebody is online: staff answer when they are around.

import type { SupportChatAnswer } from "@renown/game-data";
import Link from "next/link";
import { useState } from "react";

import {
	SessionCheckPage,
	sessionCheckFailed,
} from "@/components/shell/session-check";
import { useSession } from "@/lib/use-session";

import { MessageComposer } from "./message-composer";
import {
	askForPerson,
	readSupportChat,
	sendSupportMessage,
} from "./support-api";
import {
	SupportFailed,
	SupportSheet,
	SupportSignIn,
	SupportWait,
} from "./support-parts";
import { keepWantsPerson, wantsPersonIn } from "./support-person";
import { TicketThread } from "./ticket-thread";
import { PLAYER_NAMES, playerStatus } from "./ticket-words";
import { useLiveRead } from "./use-live-read";

/** Where the answer comes, as it is for this account. */
export function AnswerNote({ notifies }: Readonly<{ notifies: boolean }>) {
	return notifies ? (
		<p>
			You can close this page. Every answer stays here, and one from staff also
			comes as a notification.
		</p>
	) : (
		<p>
			You can close this page. Every answer stays here.{" "}
			<Link className="rn-textlink" href="/account">
				Connect Steam
			</Link>{" "}
			to get a notification when staff answer.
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
						<span>Ticket {chat.ticket.number}</span>
						<b>{playerStatus(chat.ticket)}</b>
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
					Ask how something works. Or say what went wrong, on which map and
					when: staff read that. A Steam link or an error id helps too.
				</p>
			)}
		</>
	);
}

/** The way past the guide: a button while it answers, else who reads. */
export function PersonStep({
	busy,
	isWithStaff,
	onAsk,
}: Readonly<{ busy: boolean; isWithStaff: boolean; onAsk: () => void }>) {
	return isWithStaff ? (
		<p data-testid="support-with-staff">Staff read what you write here.</p>
	) : (
		<button
			className="rn-btn sup-person"
			data-testid="support-person"
			disabled={busy}
			onClick={onAsk}
			type="button"
		>
			Talk to a person
		</button>
	);
}

function SignedInChat({ userId }: Readonly<{ userId: string }>) {
	const { data, error, reload } = useLiveRead(readSupportChat, "support:me");
	/** Asked for before the first message: that one goes to staff. */
	const [wantsPerson, setWantsPerson] = useState(() => wantsPersonIn(userId));
	const [busy, setBusy] = useState(false);
	const [refusal, setRefusal] = useState("");
	if (!data) {
		return error ? (
			<SupportFailed onRetry={() => void reload()} text={error.text} />
		) : (
			<SupportWait />
		);
	}
	const isWithStaff = data.chat ? !data.chat.ticket.assistant : wantsPerson;

	function choosePerson(isChosen: boolean) {
		setWantsPerson(isChosen);
		keepWantsPerson(userId, isChosen);
	}

	async function ask() {
		setRefusal("");
		if (!data?.chat) {
			choosePerson(true);
			return;
		}
		setBusy(true);
		const asked = await askForPerson();
		setRefusal(asked.ok ? "" : asked.error);
		await reload();
		setBusy(false);
	}

	return (
		<>
			<SupportChatBody answer={data} now={Date.now()} />
			{error ? (
				<SupportFailed onRetry={() => void reload()} text={error.text} />
			) : null}
			<MessageComposer
				draftKey={`rn-support-draft:${userId}`}
				label="Write to support"
				onSend={async (message) => {
					const sent = await sendSupportMessage(
						isWithStaff ? { ...message, person: true } : message
					);
					if (!sent.ok) {
						return sent.error;
					}
					await reload();
					choosePerson(false);
					return null;
				}}
				placeholder={isWithStaff ? "Write to staff" : "Ask a question"}
			/>
			<PersonStep
				busy={busy}
				isWithStaff={isWithStaff}
				onAsk={() => void ask()}
			/>
			{refusal ? (
				<p className="rn-field__error" role="alert">
					{refusal}
				</p>
			) : null}
			<Link className="rn-textlink" href="/account/tickets">
				All your tickets
			</Link>
		</>
	);
}

export function SupportChat() {
	const sessionCheck = useSession();
	const { data: session, isPending, refetch } = sessionCheck;
	// No answer is not a guest: the player may well be signed in.
	const isUnknown = sessionCheckFailed(sessionCheck);
	return (
		<SupportSheet kicker="Renown staff" title="Chat with support">
			<p>
				The Renown guide answers first and at once. It is a search, not a
				person. Staff see every chat and answer what the guide cannot, when they
				are around.
			</p>
			{isPending ? <SupportWait /> : null}
			{isUnknown ? (
				<SessionCheckPage label="Chat" onRetry={() => refetch()} />
			) : null}
			{isPending || isUnknown || session?.user ? null : (
				<SupportSignIn why="Sign in first, so that only you can read the answer." />
			)}
			{/* Another account starts with nothing of the one before. */}
			{session?.user ? (
				<SignedInChat key={session.user.id} userId={session.user.id} />
			) : null}
			<Link className="rn-textlink" href="/">
				Back to Play
			</Link>
		</SupportSheet>
	);
}
