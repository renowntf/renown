"use client";

// Where a player or staff writes in a support ticket (styles/support.css).
// Each message has its own id, kept until it is sent: a retry after a lost
// answer is the same message, so the API stores it once. A refused message
// stays in the field with the API's words for why. What a player has written
// so far stays in the tab, so Back and a refresh keep it, until it is sent.

import { TICKET_TEXT_MAX } from "@renown/game-data";
import { type FormEvent, type KeyboardEvent, useRef, useState } from "react";

import type { OutgoingMessage } from "./support-api";

/** The counter shows once this few characters are left. */
const COUNTER_FROM = 200;

function readDraft(key: string | undefined): string {
	try {
		return key ? (window.sessionStorage.getItem(key) ?? "") : "";
	} catch {
		return "";
	}
}

function saveDraft(key: string | undefined, text: string) {
	if (!key) {
		return;
	}
	try {
		if (text) {
			window.sessionStorage.setItem(key, text);
		} else {
			window.sessionStorage.removeItem(key);
		}
	} catch {
		// Storage refused: the draft lives only on the page.
	}
}

export function MessageComposer({
	closeLabel,
	draftKey,
	label,
	onSend,
	placeholder,
	sendLabel = "Send",
}: Readonly<{
	/** A second button that sends and closes the ticket. Staff only. */
	closeLabel?: string;
	/** The tab keeps the words under this name; without one it does not. */
	draftKey?: string;
	label: string;
	/** Why the message was not sent, or null once it is. */
	onSend: (message: OutgoingMessage, close: boolean) => Promise<string | null>;
	placeholder?: string;
	sendLabel?: string;
}>) {
	const [text, setText] = useState(() => readDraft(draftKey));
	const [sending, setSending] = useState(false);
	const [problem, setProblem] = useState("");
	const field = useRef<HTMLTextAreaElement>(null);
	const outgoing = useRef<OutgoingMessage | null>(null);
	const isEmpty = text.trim() === "";
	const left = TICKET_TEXT_MAX - text.length;

	async function send(close: boolean) {
		const words = text.trim();
		if (sending || !words) {
			return;
		}
		// The same words again are the same message; other words are a new one.
		if (outgoing.current?.text !== words) {
			outgoing.current = { id: crypto.randomUUID(), text: words };
		}
		setSending(true);
		setProblem("");
		const refusal = await onSend(outgoing.current, close);
		setSending(false);
		if (refusal === null) {
			outgoing.current = null;
			setText("");
			saveDraft(draftKey, "");
		} else {
			setProblem(refusal);
		}
		field.current?.focus();
	}

	function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
		// Enter sends; Shift and Enter makes a new row.
		if (
			event.key === "Enter" &&
			!event.shiftKey &&
			!event.nativeEvent.isComposing
		) {
			event.preventDefault();
			void send(false);
		}
	}

	return (
		<form
			className="sup-compose"
			data-testid="support-composer"
			onSubmit={(event: FormEvent<HTMLFormElement>) => {
				event.preventDefault();
				void send(false);
			}}
		>
			<textarea
				aria-label={label}
				className="rn-input sup-compose__text"
				data-testid="support-input"
				enterKeyHint="send"
				maxLength={TICKET_TEXT_MAX}
				onChange={(event) => {
					setText(event.target.value);
					saveDraft(draftKey, event.target.value);
					setProblem("");
				}}
				onKeyDown={onKeyDown}
				placeholder={placeholder}
				readOnly={sending}
				ref={field}
				rows={3}
				value={text}
			/>
			<div className="sup-compose__row">
				<p aria-live="polite" className="sup-compose__note" role="status">
					{problem ? <span className="rn-field__error">{problem}</span> : null}
					{left <= COUNTER_FROM ? <span>{left} left</span> : null}
				</p>
				{closeLabel ? (
					<button
						className="rn-btn"
						disabled={sending || isEmpty}
						onClick={() => void send(true)}
						type="button"
					>
						{closeLabel}
					</button>
				) : null}
				<button
					className="rn-btn rn-btn--go"
					data-testid="support-send"
					disabled={sending || isEmpty}
					type="submit"
				>
					{sending ? "Sending" : sendLabel}
				</button>
			</div>
		</form>
	);
}
