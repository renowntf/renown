"use client";

// The chat panel (chat.css): the live counts on top, the lines, and the
// composer. On a wide screen it sits over the lower right corner of the
// frame; on a phone it is the whole screen. New lines arrive over the event
// stream (use-chat.ts) and the list follows them while the reader is at the
// bottom; a reader who scrolled up keeps their place and gets a button down.

import type { LiveCounts } from "@renown/game-data";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { SkelLines } from "../skeleton-bars";
import { ChatComposer } from "./chat-composer";
import { ChatLineRow } from "./chat-line";
import { ChatLineActions, hasLineActions } from "./chat-line-actions";
import { continuesRun, namesMerc } from "./chat-view";
import { LiveCountsStrip } from "./live-counts-strip";
import { type ChatState, chatActions } from "./use-chat";

/** This close to the end counts as "at the bottom", in px. */
const NEAR_END = 48;

/** The chat on its way: the shape of a few lines (skeleton-bars.tsx). */
const CHAT_WAIT = ["72%", "54%", "86%", "40%"] as const;

export function ChatPanel({
	chat,
	counts,
	onClose,
}: {
	chat: ChatState;
	counts: LiveCounts | null;
	onClose: () => void;
}) {
	const panel = useRef<HTMLElement>(null);
	const list = useRef<HTMLDivElement>(null);
	/** True while the list should follow new lines. */
	const following = useRef(true);
	const [behind, setBehind] = useState(false);
	const [activeLine, setActiveLine] = useState<string | null>(null);
	const [now, setNow] = useState(() => Date.now());
	const { lines, me } = chat;
	const newest = lines.at(-1)?.id ?? "";
	const oldest = lines[0]?.id ?? "";
	/** The list's height before older lines were put on top of it. */
	const heightBefore = useRef<number | null>(null);

	// A new line: follow it, or say there is one below.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the newest line changes
	useLayoutEffect(() => {
		const box = list.current;
		if (!box) {
			return;
		}
		setNow(Date.now());
		if (following.current) {
			box.scrollTop = box.scrollHeight;
		} else {
			setBehind(true);
		}
	}, [newest, chat.status]);

	// Older lines on top: keep the line the reader looked at where it was.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the oldest line changes
	useLayoutEffect(() => {
		const box = list.current;
		if (box && heightBefore.current !== null) {
			box.scrollTop += box.scrollHeight - heightBefore.current;
			heightBefore.current = null;
		}
	}, [oldest]);

	useEffect(() => {
		list.current?.focus({ preventScroll: true });
	}, []);

	// Escape inside the panel closes the chat, not the screen behind it: the
	// frame's own keys (use-menu-keys.ts) leave a handled key alone. The
	// listener is added once and calls the newest `onClose`.
	const close = useRef(onClose);
	close.current = onClose;
	useEffect(() => {
		const box = panel.current;
		if (!box) {
			return;
		}
		function onKey(event: KeyboardEvent) {
			if (event.key === "Escape") {
				event.preventDefault();
				close.current();
			}
		}
		box.addEventListener("keydown", onKey);
		return () => box.removeEventListener("keydown", onKey);
	}, []);

	function onScroll() {
		const box = list.current;
		if (!box) {
			return;
		}
		following.current =
			box.scrollHeight - box.scrollTop - box.clientHeight < NEAR_END;
		if (following.current) {
			setBehind(false);
		}
	}

	function toEnd() {
		const box = list.current;
		if (box) {
			box.scrollTop = box.scrollHeight;
			following.current = true;
			setBehind(false);
		}
	}

	function loadOlder() {
		heightBefore.current = list.current?.scrollHeight ?? null;
		void chatActions.loadOlder();
	}

	return (
		<section
			aria-label="Global chat"
			className="ch-panel"
			data-testid="chat-panel"
			ref={panel}
		>
			<header className="ch-panel__head">
				<h2>Global chat</h2>
				<LiveCountsStrip counts={counts} />
				<button
					aria-label="Close the chat"
					className="ch-x"
					data-sound="panel-close"
					data-testid="chat-close"
					onClick={onClose}
					type="button"
				>
					<svg aria-hidden="true" viewBox="0 0 16 16">
						<path d="M4 4l8 8M12 4l-8 8" />
					</svg>
				</button>
			</header>
			<div
				className="ch-panel__list"
				onScroll={onScroll}
				ref={list}
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the list scrolls with the keyboard
				tabIndex={0}
			>
				{chat.hasOlder ? (
					<button
						className="ch-btn ch-panel__older"
						disabled={chat.loadingOlder}
						onClick={loadOlder}
						type="button"
					>
						Older lines
					</button>
				) : null}
				{chat.status === "loading" && lines.length === 0 ? (
					<SkelLines
						className="ch-panel__wait"
						label="Opening the chat"
						widths={CHAT_WAIT}
					/>
				) : null}
				{chat.status === "error" ? (
					<p className="ch-panel__note" role="alert">
						{chat.error ?? "Chat is not available right now"}
					</p>
				) : null}
				{chat.status === "ready" && lines.length === 0 ? (
					<p className="ch-panel__note">
						Nobody has said anything yet. Be the first.
					</p>
				) : null}
				<ol aria-live="polite" className="ch-lines">
					{lines.map((line, index) => {
						const open = activeLine === line.id && me !== null;
						return (
							<ChatLineRow
								actions={
									open && me ? (
										<ChatLineActions
											line={line}
											me={me}
											onClose={() => setActiveLine(null)}
										/>
									) : null
								}
								continued={continuesRun(lines[index - 1], line)}
								key={line.id}
								line={line}
								mine={
									me?.steamId != null && line.author?.steamId === me.steamId
								}
								named={namesMerc(line, me?.steamId ?? null)}
								now={now}
								onToggleActions={
									hasLineActions(line, me)
										? () => setActiveLine(open ? null : line.id)
										: null
								}
							/>
						);
					})}
				</ol>
			</div>
			{behind ? (
				<button
					className="ch-btn ch-panel__new"
					data-testid="chat-new-lines"
					onClick={toEnd}
					type="button"
				>
					New lines below
				</button>
			) : null}
			<ChatComposer
				me={me}
				ready={chat.status === "ready"}
				replyTo={chat.replyTo}
			/>
		</section>
	);
}
