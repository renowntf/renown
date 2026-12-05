"use client";

// The chat's place in the frame (chat.css): the live counts and the Chat
// button at the end of the status strip (on a phone, the button in the top
// bar), and the panel they open. Mounted once by the portal.

import { playSound } from "../sound";
import { ChatPanel } from "./chat-panel";
import { LiveCountsStrip } from "./live-counts-strip";
import { chatActions, useChat } from "./use-chat";
import { useLiveCounts } from "./use-live-counts";

import "../../styles/chat.css";

export function ChatDock({
	enabled,
	userId,
}: {
	/** False before the page is ready or without a connection. */
	enabled: boolean;
	/** The signed-in account, or null for a guest. */
	userId: string | null;
}) {
	const counts = useLiveCounts(enabled);
	const chat = useChat(userId, enabled);
	if (!enabled) {
		return null;
	}
	const open = chat.open;
	return (
		<>
			<div className="ch-dock" data-testid="chat-dock">
				<LiveCountsStrip counts={counts} />
				<button
					aria-label={open ? "Close the global chat" : "Open the global chat"}
					aria-pressed={open}
					className="ch-dock__button"
					data-sound="none"
					data-testid="chat-button"
					onClick={() => {
						playSound(open ? "panel-close" : "panel-open");
						chatActions.setOpen(!open);
					}}
					type="button"
				>
					<svg aria-hidden="true" viewBox="0 0 24 24">
						<path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
					</svg>
					<span>Chat</span>
					{counts ? <b>{counts.inChat}</b> : null}
				</button>
			</div>
			{open ? (
				<ChatPanel
					chat={chat}
					counts={counts}
					onClose={() => {
						playSound("panel-close");
						chatActions.setOpen(false);
					}}
				/>
			) : null}
		</>
	);
}
