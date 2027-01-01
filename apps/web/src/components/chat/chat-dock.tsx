"use client";

// The chat's place in the frame (chat.css): the live counts and the Chat
// button at the end of the status strip (on a phone, the button in the top
// bar), and the panel they open. Mounted once by the portal.

import type { Party } from "@renown/game-data";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef } from "react";

import { warmLater } from "../shell/warm-later";
import { playSound } from "../sound";
import { LiveCountsStrip } from "./live-counts-strip";
import { chatActions, useChat } from "./use-chat";
import { useLiveCounts } from "./use-live-counts";
import { usePartyChat } from "./use-party-chat";

import "../../styles/chat.css";

// The panel is its own chunk, fetched after the page (warm-later.ts): the
// button and the counts are all the first view shows.
const loadPanel = () => import("./chat-panel").then((m) => m.ChatPanel);
const ChatPanel = dynamic(loadPanel, { ssr: false });

warmLater(loadPanel);

export function ChatDock({
	enabled,
	party,
	userId,
}: {
	/** False before the page is ready or without a connection. */
	enabled: boolean;
	/** The merc's party, or null; its chat opens at two members. */
	party: Party | null;
	/** The signed-in account, or null for a guest. */
	userId: string | null;
}) {
	const counts = useLiveCounts(enabled);
	const chat = useChat(userId, enabled);
	const partyId = userId && party && party.members.length > 1 ? party.id : null;
	const steamId = party?.members.find((member) => member.you)?.steamId ?? null;
	const partyChat = usePartyChat(partyId, steamId, chat.open, enabled);
	const dockRef = useDockWidth();
	const button = useRef<HTMLButtonElement>(null);
	const open = chat.open;
	// The panel takes the focus when it opens. When it closes with the focus
	// still inside, the button gets it back; a press elsewhere keeps its own.
	useEffect(() => {
		if (!open) {
			return;
		}
		return () => {
			if (document.activeElement === document.body) {
				button.current?.focus();
			}
		};
	}, [open]);
	if (!enabled) {
		return null;
	}
	return (
		<>
			<div className="ch-dock" data-testid="chat-dock" ref={dockRef}>
				<LiveCountsStrip counts={counts} />
				<button
					aria-pressed={open}
					className="ch-dock__button"
					data-sound="none"
					data-testid="chat-button"
					onClick={() => {
						playSound(open ? "panel-close" : "panel-open");
						chatActions.setOpen(!open);
					}}
					ref={button}
					type="button"
				>
					<svg aria-hidden="true" viewBox="0 0 24 24">
						<path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
					</svg>
					{/* Named by its words (WCAG label in name); aria-pressed says
					    whether it is open. */}
					<span className="sr-only">Global </span>
					<span>Chat</span>
					{counts ? <b>{counts.inChat}</b> : null}
					{partyId && partyChat.unread > 0 ? (
						<i
							className="ch-dock__unread"
							data-testid="chat-party-unread"
							title={`${partyChat.unread} new in the party chat`}
						>
							{partyChat.unread > 99 ? "99+" : partyChat.unread}
						</i>
					) : null}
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
					party={partyChat}
				/>
			) : null}
		</>
	);
}

/** Keeps the dock's width on the frame as --ch-dock-w, so the news wire
 * (status-strip.css) ends where the counts start instead of running under
 * them. Cleared when the dock goes. */
function useDockWidth() {
	return useCallback((dock: HTMLDivElement) => {
		const frame = dock.parentElement;
		if (!frame || typeof ResizeObserver === "undefined") {
			return;
		}
		const observer = new ResizeObserver(() => {
			frame.style.setProperty("--ch-dock-w", `${dock.offsetWidth}px`);
		});
		observer.observe(dock);
		return () => {
			observer.disconnect();
			frame.style.removeProperty("--ch-dock-w");
		};
	}, []);
}
