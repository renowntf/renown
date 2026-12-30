"use client";

// The chat panel's words when a read failed, with a button to ask again. The
// party room needs both reads: the party's lines, and the global chat's
// answer for who may write.

import { type ChatState, chatActions } from "./use-chat";
import {
	type ChatRoom,
	type PartyChatState,
	partyChatActions,
} from "./use-party-chat";

type Read = Pick<ChatState | PartyChatState, "error" | "status">;

function retry() {
	chatActions.retry();
	partyChatActions.retry();
}

export function ChatFailed({
	chat,
	party,
	room,
}: {
	chat: Read;
	party: Read;
	room: ChatRoom;
}) {
	const failed = (room === "party" ? [party, chat] : [chat]).find(
		(read) => read.status === "error"
	);
	return failed ? (
		<div className="ch-panel__note" role="alert">
			<p>{failed.error ?? "Chat is not available right now"}</p>
			<button className="ch-btn" onClick={retry} type="button">
				Try again
			</button>
		</div>
	) : null;
}
