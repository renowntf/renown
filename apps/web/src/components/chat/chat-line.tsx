"use client";

// One line of the global chat (chat.css). Everything a merc wrote (the
// text, their name, a quote, a server's name) is put on the page as text
// nodes only: React escapes it, and nothing here builds HTML from it. An
// emote is a picture from the site's own list, a mention is the handle in
// bold, a link stays plain text. The name leads to the merc's profile.

import { type ChatLine, type ChatToken, chatEmote } from "@renown/game-data";
import Image from "next/image";
import Link from "next/link";
import type { Route } from "next";
import type { ReactNode } from "react";

import { zoneClock } from "@/lib/time-zone/format";
import { useTimeZone } from "@/lib/time-zone/store";
import { ClassMark } from "../class-mark";
import { RecordsLink } from "../portal/records-parts";
import { recordsHref } from "../records-routes";
import { chatLineParts, nameInitial, safeAvatar, siteLink } from "./chat-view";

function Part({ token }: { token: ChatToken }) {
	if (token.kind === "text") {
		return token.text;
	}
	if (token.kind === "mention") {
		return <b className="ch-mention">@{token.handle}</b>;
	}
	const emote = chatEmote(token.name);
	if (!emote) {
		return `:${token.name}:`;
	}
	return (
		<Image
			alt={`:${emote.name}:`}
			className="ch-emote"
			height={22}
			src={emote.src}
			title={emote.label}
			unoptimized
			width={22}
		/>
	);
}

/** A line's text with its emotes and mentions drawn. */
export function ChatText({ text }: { text: string }) {
	const parts = chatLineParts(text);
	return (
		<>
			{parts.map((token, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: the parts of one text never reorder
				<Part key={index} token={token} />
			))}
		</>
	);
}

function Badges({ line }: { line: ChatLine }) {
	const badges = line.badges;
	if (!badges) {
		return null;
	}
	const classId =
		line.source.kind === "server"
			? (line.source.classId ?? badges.classId)
			: badges.classId;
	return (
		<>
			{badges.role ? (
				<span className="ch-badge ch-badge--staff">
					{badges.role === "admin" ? "Admin" : "Mod"}
				</span>
			) : null}
			{classId ? (
				<ClassMark
					className="ch-badge__class"
					classId={classId}
					size={18}
					title={`Plays ${classId}`}
				/>
			) : null}
			{badges.level === null ? null : (
				<span className="ch-badge" title="Career level">
					Lv {badges.level}
				</span>
			)}
			{badges.title ? (
				<span className="ch-badge ch-badge--title">{badges.title}</span>
			) : null}
		</>
	);
}

interface ChatLineRowProps {
	/** The line's own actions (reply, report, delete), when it has any. */
	actions: ReactNode;
	/** True when the line continues the one above: no name row. */
	continued: boolean;
	line: ChatLine;
	mine: boolean;
	/** True when the line names the reader. */
	named: boolean;
	now: number;
	onToggleActions: (() => void) | null;
}

export function ChatLineRow({
	actions,
	continued,
	line,
	mine,
	named,
	now,
	onToggleActions,
}: ChatLineRowProps) {
	const zone = useTimeZone();
	if (line.kind === "system" || !line.author) {
		const href = siteLink(line.system?.link);
		return (
			<li className="ch-line ch-line--system" data-testid="chat-line">
				<p className="ch-line__text">
					{href ? <Link href={href as Route}>{line.text}</Link> : line.text}
				</p>
				<time dateTime={line.at}>{zoneClock(line.at, now, zone)}</time>
			</li>
		);
	}
	const avatar = safeAvatar(line.author.avatar);
	return (
		<li
			className="ch-line"
			data-continued={continued ? "true" : undefined}
			// Held on a phone it opens the menu of its three dots.
			data-hold={onToggleActions ? "" : undefined}
			data-line-id={line.id}
			data-mine={mine ? "true" : undefined}
			data-named={named ? "true" : undefined}
			data-testid="chat-line"
		>
			<span aria-hidden="true" className="ch-line__face">
				{continued ? null : avatar ? (
					<Image alt="" height={32} src={avatar} unoptimized width={32} />
				) : (
					nameInitial(line.author.name)
				)}
			</span>
			<div className="ch-line__body">
				{continued ? null : (
					<div className="ch-line__head">
						<b className="ch-line__name">
							<RecordsLink
								href={recordsHref({
									kind: "player",
									steamId: line.author.steamId,
								})}
							>
								{line.author.name}
							</RecordsLink>
						</b>
						<Badges line={line} />
						<span
							className="ch-src"
							data-kind={line.source.kind}
							title={
								line.source.kind === "server"
									? `Written in game${line.source.map ? ` (${line.source.map})` : ""}`
									: "Written on renown.tf"
							}
						>
							{line.source.kind === "server" ? "In game" : "Web"}
						</span>
						<time dateTime={line.at}>{zoneClock(line.at, now, zone)}</time>
					</div>
				)}
				{line.replyTo ? (
					<p className="ch-line__quote">
						<b>{line.replyTo.name}</b> {line.replyTo.quote}
					</p>
				) : null}
				<p className="ch-line__text" data-testid="chat-line-text">
					<ChatText text={line.text} />
				</p>
				{actions}
			</div>
			{onToggleActions ? (
				<button
					aria-label={`Actions for the line by ${line.author.name}`}
					className="ch-line__more"
					data-hold-menu=""
					data-testid="chat-line-more"
					onClick={onToggleActions}
					type="button"
				>
					<svg aria-hidden="true" viewBox="0 0 16 16">
						<circle cx="3" cy="8" r="1.5" />
						<circle cx="8" cy="8" r="1.5" />
						<circle cx="13" cy="8" r="1.5" />
					</svg>
				</button>
			) : null}
		</li>
	);
}
