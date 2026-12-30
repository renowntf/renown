"use client";

// Where a merc writes (chat.css). What it shows follows the reader's
// standing from the API: a guest gets the Steam sign-in, an account with no
// Steam ID the link-Steam panel, a muted merc the reason and how long, everyone else the
// field. The API enforces all of it again: the length, the rate and the mute.
// What a merc has written so far stays in the tab until it is sent.

import {
	CHAT_TEXT_MAX,
	type ChatLine,
	type ChatMe,
	chatLength,
	chatMuteWords,
	cleanChatText,
} from "@renown/game-data";
import Image from "next/image";
import {
	type FormEvent,
	type KeyboardEvent,
	useEffect,
	useRef,
	useState,
} from "react";

import { readDraft, saveDraft } from "@/lib/tab-draft";
import { LinkSteamPanel } from "../link-steam-panel";
import { siteNow } from "../site-clock";
import SteamSignInButton from "../steam-sign-in-button";
import {
	composerState,
	leftAfterSend,
	pickerGroups,
	secondsLeft,
} from "./chat-view";
import { chatActions } from "./use-chat";
import { type ChatRoom, partyChatActions } from "./use-party-chat";

/** The counter shows once this few characters are left. */
const COUNTER_FROM = 60;

/** How often a mute's remaining time is worked out again. */
const MUTE_CLOCK_MS = 30_000;

/** The API's time now, read again every `MUTE_CLOCK_MS` while `active`. */
function useNow(active: boolean): number {
	const [now, setNow] = useState(siteNow);
	useEffect(() => {
		if (!active) {
			return;
		}
		setNow(siteNow());
		const timer = window.setInterval(() => setNow(siteNow()), MUTE_CLOCK_MS);
		return () => window.clearInterval(timer);
	}, [active]);
	return now;
}

/** Whole seconds until `until` (ms), counted down on screen; 0 after. */
function useCountdown(until: number): number {
	const [left, setLeft] = useState(0);
	useEffect(() => {
		const tick = () => {
			const seconds = secondsLeft(until, Date.now());
			setLeft(seconds);
			return seconds;
		};
		if (tick() === 0) {
			return;
		}
		const timer = window.setInterval(() => {
			if (tick() === 0) {
				window.clearInterval(timer);
			}
		}, 250);
		return () => window.clearInterval(timer);
	}, [until]);
	return left;
}

function EmotePicker({
	onPick,
	passEmotes,
}: {
	onPick: (name: string) => void;
	/** The season pass emotes the merc claimed. */
	passEmotes: readonly string[];
}) {
	return (
		<div className="ch-emotes" data-testid="chat-emotes">
			{pickerGroups(passEmotes).map((group) => (
				<div key={group.id}>
					<p>{group.label}</p>
					<div className="ch-emotes__grid">
						{group.emotes.map((emote) => (
							<button
								aria-label={emote.label}
								key={emote.name}
								onClick={() => onPick(emote.name)}
								title={`:${emote.name}:`}
								type="button"
							>
								<Image
									alt=""
									height={28}
									src={emote.src}
									unoptimized
									width={28}
								/>
							</button>
						))}
					</div>
				</div>
			))}
		</div>
	);
}

export function ChatComposer({
	draftKey,
	me,
	ready,
	replyTo,
	room,
}: {
	/** The tab keeps the words under this name. Give the field the same React
	 * key: another account or room is another field. */
	draftKey?: string;
	me: ChatMe | null;
	ready: boolean;
	replyTo: ChatLine | null;
	/** Where the line goes: the global chat or the party's. */
	room: ChatRoom;
}) {
	const [text, setText] = useState(() => readDraft(draftKey));
	/** The words in the field now, for a send that began with fewer. */
	const typed = useRef(text);
	const [sending, setSending] = useState(false);
	const [problem, setProblem] = useState("");
	/** When the rate limit lets the merc write again, in ms. */
	const [waitUntil, setWaitUntil] = useState(0);
	const [picking, setPicking] = useState(false);
	const field = useRef<HTMLTextAreaElement>(null);
	// A clock only while something counts down: the wait, or a mute's end.
	const now = useNow(me?.mute != null);
	const wait = useCountdown(waitUntil);
	const state = composerState(me, ready, now);
	const length = chatLength(cleanChatText(text));
	const left = CHAT_TEXT_MAX - length;

	useEffect(() => {
		if (replyTo) {
			field.current?.focus();
		}
	}, [replyTo]);

	function write(words: string) {
		typed.current = words;
		setText(words);
		saveDraft(draftKey, words);
	}

	async function send() {
		if (sending || wait > 0 || length === 0 || left < 0) {
			return;
		}
		setSending(true);
		setProblem("");
		const refusal = await (room === "party"
			? partyChatActions.send(text)
			: chatActions.send(text));
		setSending(false);
		if (!refusal) {
			write(leftAfterSend(text, typed.current));
			setPicking(false);
			field.current?.focus();
			return;
		}
		if (refusal.reason === "rate") {
			setWaitUntil(Date.now() + refusal.retryAfterSeconds * 1000);
		} else if (refusal.reason !== "muted") {
			setProblem(refusal.error);
		}
	}

	function onSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		void send();
	}

	function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
		// Enter sends; Shift and Enter makes a new row.
		if (
			event.key === "Enter" &&
			!event.shiftKey &&
			!event.nativeEvent.isComposing
		) {
			event.preventDefault();
			void send();
		}
	}

	function pick(name: string) {
		const gap = text === "" || text.endsWith(" ") ? "" : " ";
		write(`${text}${gap}:${name}: `);
		field.current?.focus();
	}

	if (state.kind === "off") {
		return null;
	}
	if (state.kind === "guest") {
		return (
			<div className="ch-compose ch-compose--note" data-testid="chat-guest">
				<p>Sign in with Steam to write. Everyone can read.</p>
				<SteamSignInButton label="Sign in with Steam" />
			</div>
		);
	}
	if (state.kind === "no-steam") {
		return (
			<LinkSteamPanel className="ch-compose ch-compose--note" feature="chat" />
		);
	}
	if (state.kind === "muted") {
		return (
			<div
				aria-live="polite"
				className="ch-compose ch-compose--note ch-compose--muted"
				data-testid="chat-muted"
				role="status"
			>
				<p>
					<b>{chatMuteWords(state.mute, now)}</b> by {state.mute.by}.
				</p>
				<p className="ch-compose__reason">{state.mute.reason}</p>
			</div>
		);
	}
	return (
		<form
			className="ch-compose"
			data-testid="chat-composer"
			onSubmit={onSubmit}
		>
			{replyTo?.author && room === "global" ? (
				<p className="ch-compose__reply">
					<span>
						Replying to <b>{replyTo.author.name}</b>
					</span>
					<button
						aria-label="Stop replying"
						className="ch-x"
						onClick={() => chatActions.replyTo(null)}
						type="button"
					>
						<svg aria-hidden="true" viewBox="0 0 16 16">
							<path d="M4 4l8 8M12 4l-8 8" />
						</svg>
					</button>
				</p>
			) : null}
			{picking ? (
				<EmotePicker onPick={pick} passEmotes={me?.passEmotes ?? []} />
			) : null}
			<div className="ch-compose__row">
				<button
					aria-label="Emotes"
					aria-pressed={picking}
					className="ch-compose__emote"
					onClick={() => setPicking((current) => !current)}
					type="button"
				>
					<Image
						alt=""
						height={24}
						src="/assets/tf2/class-heavy.png"
						unoptimized
						width={24}
					/>
				</button>
				<textarea
					aria-label={
						room === "party"
							? "Write in the party chat"
							: "Write in the global chat"
					}
					data-testid="chat-input"
					enterKeyHint="send"
					maxLength={CHAT_TEXT_MAX * 2}
					onChange={(event) => {
						write(event.target.value);
						setProblem("");
					}}
					onKeyDown={onKeyDown}
					placeholder={
						room === "party"
							? "Say something to your party"
							: "Say something to every server"
					}
					ref={field}
					rows={1}
					value={text}
				/>
				<button
					className="ch-btn ch-btn--go"
					data-testid="chat-send"
					disabled={sending || wait > 0 || length === 0 || left < 0}
					type="submit"
				>
					{wait > 0 ? `${wait} s` : "Send"}
				</button>
			</div>
			<p aria-live="polite" className="ch-compose__note" role="status">
				{problem ||
					(wait > 0 ? `Slow down. You can write again in ${wait} s.` : "")}
				{left <= COUNTER_FROM ? (
					<span data-over={left < 0 ? "true" : undefined}>{left}</span>
				) : null}
			</p>
		</form>
	);
}
