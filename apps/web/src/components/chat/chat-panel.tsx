"use client";

// The chat panel (chat-panel.css): the live counts on top, the lines, and the
// composer. On a wide screen it sits over the lower right corner of the
// frame; on a phone it is the site's bottom drawer (the shared Credenza),
// half the screen tall until it is pulled up, the head on top and the message
// box pinned at its foot while the lines scroll between them. New lines arrive
// over the event stream (use-chat.ts) and the list follows them while the
// reader is at the bottom; a reader who scrolled up keeps their place and gets
// a button down.
// A merc in a party of two or more gets a tab for the party's own chat
// (use-party-chat.ts), which only the party sees.

import type { ChatLine, LiveCounts } from "@renown/game-data";
import {
	Credenza,
	CredenzaContent,
	CredenzaTitle,
	useArrivingCredenza,
	useCredenzaPhone,
} from "@renown/ui/components/credenza";
import {
	type KeyboardEvent,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";

import { chatDraftKey } from "@/lib/tab-draft";
import { RecordsNav } from "../portal/records-parts";
import { siteNow } from "../site-clock";
import { SkelLines } from "../skeleton-bars";
import { type TabSlide, useTabSlide } from "../tab-slide";
import { ChatComposer } from "./chat-composer";
import { ChatFailed, OlderLines } from "./chat-failed";
import { ChatLineRow } from "./chat-line";
import {
	ChatLineActions,
	ChatLineDrawer,
	hasLineActions,
} from "./chat-line-actions";
import { ChatRoomTabs } from "./chat-rooms";
import { continuesRun, namesMerc } from "./chat-view";
import { LiveCountsStrip } from "./live-counts-strip";
import { type ChatState, chatActions } from "./use-chat";
import {
	type ChatRoom,
	type PartyChatState,
	partyChatActions,
} from "./use-party-chat";

import "../../styles/chat-panel.css";

/** This close to the end counts as "at the bottom", in px. */
const NEAR_END = 48;

/** The chat on its way: the shape of a few lines (skeleton-bars.tsx). */
const CHAT_WAIT = ["72%", "54%", "86%", "40%"] as const;

const ONE_ROOM: readonly ChatRoom[] = ["global"];
const TWO_ROOMS: readonly ChatRoom[] = ["global", "party"];

/** The list of one room, from its newest line. The open room's is the one
 * the panel scrolls; on a phone the other one comes in beside it. */
function RoomList({
	children,
	isOpen,
	onList,
	onScroll,
	pane: { ref: paneRef, ...pane },
}: {
	children: ReactNode;
	isOpen: boolean;
	onList: (list: HTMLDivElement) => void;
	onScroll: () => void;
	pane: ReturnType<TabSlide<ChatRoom>["pane"]>;
}) {
	const [list, setList] = useState<HTMLDivElement | null>(null);
	/** Once read, a list leaves from where its reader was. */
	const read = useRef(false);
	const ref = useCallback(
		(el: HTMLDivElement | null) => {
			setList(el);
			return paneRef(el);
		},
		[paneRef]
	);
	useLayoutEffect(() => {
		if (!list) {
			return;
		}
		if (isOpen) {
			read.current = true;
			onList(list);
			return;
		}
		if (read.current) {
			return;
		}
		const watch = new ResizeObserver(() => {
			list.scrollTop = list.scrollHeight;
		});
		watch.observe(list);
		return () => watch.disconnect();
	}, [isOpen, list, onList]);
	return (
		<div
			{...pane}
			className="ch-panel__list"
			onScroll={isOpen ? onScroll : undefined}
			ref={ref}
			// biome-ignore lint/a11y/noNoninteractiveTabindex: the list scrolls with the keyboard
			tabIndex={0}
		>
			{children}
		</div>
	);
}

export function ChatPanel({
	chat,
	counts,
	onClose,
	party,
}: {
	chat: ChatState;
	counts: LiveCounts | null;
	onClose: () => void;
	/** The party chat, with `partyId` null while the merc is in no party. */
	party: PartyChatState;
}) {
	const phone = useCredenzaPhone();
	// The dock mounts the panel only while the chat is open: it slides in
	// once it is here and tells the dock once it has left.
	const sheet = useArrivingCredenza(onClose);
	const openRecords = useContext(RecordsNav);
	/** A name's way to its profile. The phone's drawer covers the page, so it
	 * closes for it; the wide screen's panel stays. */
	const openProfile =
		phone && openRecords
			? (href: string) => {
					openRecords(href);
					sheet.close();
				}
			: openRecords;
	/** The list, once it is on the page (the drawer draws it a moment after
	 * the panel mounts). */
	const [list, setList] = useState<HTMLDivElement | null>(null);
	/** True while the list should follow new lines. */
	const following = useRef(true);
	const [behind, setBehind] = useState(false);
	const [activeLine, setActiveLine] = useState<string | null>(null);
	/** The line the phone's action drawer is about, kept while it slides out. */
	const [picked, setPicked] = useState<ChatLine | null>(null);
	const [now, setNow] = useState(siteNow);
	const { me } = chat;
	const room = party.partyId ? party.room : "global";
	const draftKey = chatDraftKey(
		me?.steamId,
		room === "party" ? party.partyId : null
	);
	const slide = useTabSlide<ChatRoom>({
		ids: party.partyId ? TWO_ROOMS : ONE_ROOM,
		onPick: partyChatActions.setRoom,
		value: room,
	});
	/** The room on screen: its lines and how far they are read. */
	const viewOf = (id: ChatRoom) => (id === "party" ? party : chat);
	const view = viewOf(room);
	const newest = view.lines.at(-1)?.id ?? "";
	const oldest = view.lines[0]?.id ?? "";
	/** The list's height before older lines were put on top of it. */
	const heightBefore = useRef<number | null>(null);

	// A new line: follow it, or say there is one below.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the newest line changes
	useLayoutEffect(() => {
		if (!list) {
			return;
		}
		setNow(siteNow());
		if (following.current) {
			list.scrollTop = list.scrollHeight;
		} else {
			setBehind(true);
		}
	}, [newest, view.status]);

	// Older lines on top: keep the line the reader looked at where it was.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the oldest line changes
	useLayoutEffect(() => {
		if (list && heightBefore.current !== null) {
			list.scrollTop += list.scrollHeight - heightBefore.current;
			heightBefore.current = null;
		}
	}, [oldest]);
	useLayoutEffect(() => {
		if (view.olderFailed) {
			heightBefore.current = null;
		}
	}, [view.olderFailed]);

	// The list arrives: start at the newest line, with the keys on the list.
	// The list of another room leaves them on its tab.
	const hasKeys = useRef(false);
	useLayoutEffect(() => {
		if (!list) {
			return;
		}
		list.scrollTop = list.scrollHeight;
		following.current = true;
		if (!hasKeys.current) {
			hasKeys.current = true;
			list.focus({ preventScroll: true });
		}
	}, [list]);

	// Another room: its own list starts at its newest line.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the room changes
	useLayoutEffect(() => {
		setActiveLine(null);
		setBehind(false);
		following.current = true;
		heightBefore.current = null;
	}, [room]);

	// The phone's drawer settles its height after the list is drawn, and the
	// keyboard makes it shorter again: a reader at the end stays at the end.
	useEffect(() => {
		if (!list) {
			return;
		}
		const watch = new ResizeObserver(() => {
			if (following.current) {
				list.scrollTop = list.scrollHeight;
			}
		});
		watch.observe(list);
		return () => watch.disconnect();
	}, [list]);

	// Escape inside the wide screen's panel closes the chat, not the screen
	// behind it: the frame's own keys (use-menu-keys.ts) leave a handled key
	// alone. The phone's drawer closes on Escape by itself.
	function onPanelKey(event: KeyboardEvent<HTMLDivElement>) {
		if (event.key === "Escape" && !event.defaultPrevented) {
			event.preventDefault();
			sheet.close();
		}
	}

	function onScroll() {
		if (!list) {
			return;
		}
		following.current =
			list.scrollHeight - list.scrollTop - list.clientHeight < NEAR_END;
		if (following.current) {
			setBehind(false);
		}
	}

	function toEnd() {
		if (list) {
			list.scrollTop = list.scrollHeight;
			following.current = true;
			setBehind(false);
		}
	}

	function loadOlder() {
		heightBefore.current = list?.scrollHeight ?? null;
		void (room === "party"
			? partyChatActions.loadOlder()
			: chatActions.loadOlder());
	}

	const linesOf = (id: ChatRoom) => {
		const shown = viewOf(id);
		const { lines } = shown;
		return (
			<>
				{shown.hasOlder ? (
					<OlderLines
						failed={shown.olderFailed}
						loading={shown.loadingOlder}
						onLoad={loadOlder}
					/>
				) : null}
				{shown.status === "loading" && lines.length === 0 ? (
					<SkelLines
						className="ch-panel__wait"
						label="Opening the chat"
						widths={CHAT_WAIT}
					/>
				) : null}
				<ChatFailed chat={chat} party={party} room={id} />
				{shown.status === "ready" && lines.length === 0 ? (
					<p className="ch-panel__note">
						{id === "party"
							? "Only your party sees this room. Nobody has written yet."
							: "Nobody has said anything yet. Be the first."}
					</p>
				) : null}
				<RecordsNav.Provider value={openProfile}>
					<ol aria-live="polite" className="ch-lines">
						{lines.map((line, index) => {
							const open =
								id === "global" && activeLine === line.id && me !== null;
							return (
								<ChatLineRow
									actions={
										open && me && !phone ? (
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
										id === "global" && hasLineActions(line, me)
											? () => {
													setPicked(line);
													setActiveLine(open ? null : line.id);
												}
											: null
									}
								/>
							);
						})}
					</ol>
				</RecordsNav.Provider>
			</>
		);
	};

	return (
		<Credenza
			desktop="panel"
			// The wide screen's panel stays open while the reader uses the page
			// behind it: only its Close button, Escape in it and the Chat button
			// close it.
			dismiss={false}
			onClosed={sheet.onClosed}
			onOpenChange={sheet.onOpenChange}
			open={sheet.open}
		>
			<CredenzaContent
				className="ch-panel"
				footer={
					<ChatComposer
						draftKey={draftKey}
						key={draftKey}
						me={me}
						ready={chat.status === "ready" && view.status === "ready"}
						replyTo={room === "global" ? chat.replyTo : null}
						room={room}
					/>
				}
				header={
					<header className="ch-panel__head" data-testid="chat-panel">
						<CredenzaTitle>
							{room === "party" ? "Party chat" : "Global chat"}
						</CredenzaTitle>
						<LiveCountsStrip counts={counts} />
						<button
							aria-label="Close the chat"
							className="ch-x"
							data-sound="none"
							data-testid="chat-close"
							onClick={sheet.close}
							type="button"
						>
							<svg aria-hidden="true" viewBox="0 0 16 16">
								<path d="M4 4l8 8M12 4l-8 8" />
							</svg>
						</button>
						{party.partyId ? (
							<ChatRoomTabs
								room={slide.open}
								row={slide.row}
								unread={party.unread}
							/>
						) : null}
					</header>
				}
				panelProps={{
					"aria-label": room === "party" ? "Party chat" : "Global chat",
					onKeyDown: onPanelKey,
					role: "region",
				}}
			>
				{slide.shown.map((id) => (
					<RoomList
						isOpen={id === room}
						key={id}
						onList={setList}
						onScroll={onScroll}
						pane={slide.pane(id)}
					>
						{linesOf(id)}
					</RoomList>
				))}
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
				{/* A phone: the line's actions are a menu in a drawer of their own,
				    over the chat's. */}
				{phone && me && picked && room === "global" ? (
					<ChatLineDrawer
						key={picked.id}
						line={picked}
						me={me}
						onClose={() => setActiveLine(null)}
						open={activeLine === picked.id}
					/>
				) : null}
			</CredenzaContent>
		</Credenza>
	);
}
