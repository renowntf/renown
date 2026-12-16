"use client";

// The room tabs at the top of the chat panel (chat/panel.css): the global
// chat every merc sees, and the party chat only the merc's party sees. They
// show only while the merc is in a party of two or more; the pick is kept on
// the device (use-party-chat.ts).

import { type ChatRoom, partyChatActions } from "./use-party-chat";

const ROOMS: readonly { id: ChatRoom; label: string }[] = [
	{ id: "global", label: "Global" },
	{ id: "party", label: "Party" },
];

export function ChatRoomTabs({
	room,
	unread,
}: {
	room: ChatRoom;
	/** Party lines that came while the party room was not on screen. */
	unread: number;
}) {
	return (
		<div aria-label="Chat rooms" className="ch-rooms" role="tablist">
			{ROOMS.map(({ id, label }) => (
				<button
					aria-selected={room === id}
					className="ch-rooms__tab"
					data-testid={`chat-room-${id}`}
					key={id}
					onClick={() => partyChatActions.setRoom(id)}
					role="tab"
					type="button"
				>
					{label}
					{id === "party" && unread > 0 ? (
						<b title={`${unread} new in the party chat`}>
							{unread > 99 ? "99+" : unread}
						</b>
					) : null}
				</button>
			))}
		</div>
	);
}
