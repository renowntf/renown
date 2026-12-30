"use client";

// The chat under a live trade: what both mercs said, and a line to say more.

import type { LiveTrade } from "@renown/game-data";
import { TRADE_CHAT_MAX } from "@renown/game-data";
import { useEffect, useRef, useState } from "react";

export function Chat({
	lines,
	onReport,
	onSend,
	open,
	partner,
	you,
}: {
	lines: LiveTrade["chat"];
	/** Report or block the other merc. */
	onReport: () => void;
	onSend: (text: string) => void;
	open: boolean;
	partner: string;
	you: string;
}) {
	const [draft, setDraft] = useState("");
	const log = useRef<HTMLOListElement | null>(null);
	const count = lines.length;
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new line scrolls
	useEffect(() => {
		log.current?.scrollTo({ top: log.current.scrollHeight });
	}, [count]);
	return (
		<div className="td-chat">
			<ol aria-label="Trade chat" aria-live="polite" ref={log}>
				{lines.map((line) =>
					line.system ? (
						<li className="is-system" key={line.id}>
							{line.text}
						</li>
					) : (
						<li key={line.id}>
							<b className={line.mine ? "is-red" : "is-blu"}>
								{line.mine ? you : partner}
							</b>
							{" : "}
							{line.text}
						</li>
					)
				)}
			</ol>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					const text = draft.trim();
					if (text) {
						onSend(text);
						setDraft("");
					}
				}}
			>
				<input
					aria-label={`Message to ${partner}`}
					autoComplete="off"
					className="rn-input"
					disabled={!open}
					maxLength={TRADE_CHAT_MAX}
					name="trade-chat"
					onChange={(event) => setDraft(event.target.value)}
					placeholder={open ? "Say something" : "The trade is over"}
					type="text"
					value={draft}
				/>
				<button className="rn-btn rn-btn--sm" disabled={!open} type="submit">
					Send
				</button>
			</form>
			<button className="tp-report" onClick={onReport} type="button">
				Report or block {partner}
			</button>
		</div>
	);
}
