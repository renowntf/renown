"use client";

// The messages of a support ticket, oldest first (styles/support.css): the
// same thread for the player and for staff. Every message is put on the page
// as a text node: somebody typed it, or it is a part of the player guide with
// a link to the page it is from.

import { env } from "@renown/env/web";
import type {
	TicketFile,
	TicketGuideLink,
	TicketMessage,
} from "@renown/game-data";
import { useLayoutEffect, useRef } from "react";

import { docsUrl, linkTarget } from "@/lib/site";
import { zoneClock } from "@/lib/time-zone/format";
import { useTimeZone } from "@/lib/time-zone/store";

import "../../styles/support.css";

/** This close to the end counts as reading the newest message. */
const NEAR_END_PX = 80;

function Files({ files }: Readonly<{ files: readonly TicketFile[] }>) {
	return (
		<ul className="sup-files">
			{files.map((file) => (
				<li key={file.id}>
					<a
						className="rn-textlink"
						href={new URL(file.url, env.NEXT_PUBLIC_SERVER_URL).toString()}
					>
						{file.name}
					</a>
				</li>
			))}
		</ul>
	);
}

/** The page of the guide an answer is from. */
function Sources({ links }: Readonly<{ links: readonly TicketGuideLink[] }>) {
	return (
		<ul className="sup-files" data-testid="support-guide-link">
			{links.map(({ path, title }) => (
				<li key={path}>
					<a
						className="rn-textlink"
						href={docsUrl(path)}
						{...linkTarget(docsUrl(path))}
					>
						Read more: {title}
					</a>
				</li>
			))}
		</ul>
	);
}

export function TicketThread({
	messages,
	names,
	now,
	reader,
}: Readonly<{
	messages: readonly TicketMessage[];
	/** What each side is called, for a message with no name of its own. */
	names: Readonly<Record<TicketMessage["author"], string>>;
	now: number;
	/** Whose messages stand on the right. */
	reader: TicketMessage["author"];
}>) {
	const zone = useTimeZone();
	const list = useRef<HTMLOListElement>(null);
	const isAtEnd = useRef(true);
	const last = messages.at(-1);
	const lastId = last?.id;
	const isOwn = last?.author === reader;

	// A new message scrolls into view, unless the reader looks at older ones.
	useLayoutEffect(() => {
		const element = list.current;
		if (element && lastId && (isAtEnd.current || isOwn)) {
			element.scrollTop = element.scrollHeight;
		}
	}, [isOwn, lastId]);

	return (
		<ol
			aria-label="Messages"
			aria-live="polite"
			className="sup-thread"
			data-testid="support-thread"
			onScroll={(event) => {
				const { clientHeight, scrollHeight, scrollTop } = event.currentTarget;
				isAtEnd.current =
					scrollHeight - scrollTop - clientHeight < NEAR_END_PX;
			}}
			ref={list}
		>
			{messages.map((message) => (
				<li
					className="sup-message"
					data-author={message.author}
					data-own={message.author === reader || undefined}
					key={message.id}
				>
					<p className="sup-message__by">
						<b>{message.name ?? names[message.author]}</b>
						<time dateTime={message.at}>
							{zoneClock(message.at, now, zone)}
						</time>
					</p>
					<p className="sup-message__text">{message.text}</p>
					{message.guide.length > 0 ? <Sources links={message.guide} /> : null}
					{message.files.length > 0 ? <Files files={message.files} /> : null}
				</li>
			))}
		</ol>
	);
}
