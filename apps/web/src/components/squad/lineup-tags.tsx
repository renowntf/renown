"use client";

// What hangs over a merc's head in the home lobby (lineup-heads.tsx places
// it): the name tag with avatar, name, title, today's honour, status and
// the merc's menu, an invite's tag, the green check of a merc who is in the server,
// and the point each hangs from. Markup only; where they go is lineup-heads.tsx.

import { type CSSProperties, type ReactNode, useRef } from "react";

import { CosmeticAvatar } from "../cosmetics/profile-card";
import { HeldTitles } from "../portal/honors";
import { Glyph } from "../portal/shared";
import type { Column } from "./lineup-columns";
import { arrivalOf } from "./lineup-marks";
import { useNameFit } from "./lineup-name-fit";
import type { plateLook } from "./lineup-parts";
import { useMenu } from "./lineup-plates";
import { MercName, useMercActions } from "./lineup-profile";
import { rankScale } from "./lineup-rows";
import type { LineupMerc, LineupOpenSlot } from "./lineup-types";

export function MercTag({
	avatar,
	className,
	look,
	merc,
	ready,
	showYou,
}: {
	/** The avatar's size, in pixels: smaller in a crowd or a narrow column. */
	avatar: number;
	className: string | null;
	look: ReturnType<typeof plateLook>;
	merc: LineupMerc;
	/** Arrived on the party's match ("In the server"): the green check
	 * pinned to the tag's corner. */
	ready: boolean;
	/** Mark your own tag: only where others stand with you. */
	showYou: boolean;
}) {
	const { trigger } = useMenu(merc.key, useMercActions(merc));
	const nameRow = useRef<HTMLSpanElement>(null);
	useNameFit(nameRow, look.displayName);
	const said = [
		merc.displayName,
		look.title,
		className,
		merc.you ? "you" : null,
		merc.leader ? "party leader" : null,
		merc.status?.label,
	]
		.filter(Boolean)
		.join(", ");
	// An arrival is the green check on the tag's corner: its line does not
	// say it again. Every other status ("Slot held" too) is a word.
	const status =
		merc.status && merc.status.tone !== "ready" ? merc.status : null;
	return (
		<div
			className={[
				"sq-tag",
				merc.you ? "is-you" : "",
				merc.key === "guest" ? "is-guest" : "",
				ready ? "is-ready" : "",
				status?.tone === "away" ? "is-away" : "",
				// Readied up: the tag stands raised, in green, like an arrival's.
				status?.tone === "readied" ? "is-readied" : "",
				trigger ? "has-menu" : "",
			]
				.filter(Boolean)
				.join(" ")}
		>
			<span className="sq-tag__name" ref={nameRow}>
				<span className="sq-plate__avatar">
					<CosmeticAvatar look={look} size={avatar} />
					{merc.leader ? (
						<span className="sq-plate__crown" title="Party leader">
							<Glyph name="star" />
						</span>
					) : null}
				</span>
				<MercName look={look} merc={merc} />
			</span>
			<span className="sq-tag__line">
				{merc.you && showYou ? (
					<span aria-hidden="true" className="sq-tag__you">
						You
					</span>
				) : null}
				<HeldTitles steamId={merc.steamId} />
				{status ? (
					<span className={`sq-status is-${status.tone}`}>{status.label}</span>
				) : null}
				{merc.limitNote ? (
					<small
						className="sq-plate__limit"
						title="This merc's own ping limit keeps the party from a match"
					>
						{merc.limitNote}
					</small>
				) : null}
			</span>
			{ready && merc.status ? (
				<ReadyCheck className="sq-tag__ready" label={merc.status.label} />
			) : null}
			{trigger ? (
				trigger(`${said}. Open menu`, merc.displayName)
			) : (
				<span className="sr-only">{said}</span>
			)}
		</div>
	);
}

/** The green check of a merc who is in the server: on a tag's corner, or by
 * the head where the tags are put away. `label` is the fact it stands for. */
function ReadyCheck({
	className,
	label,
}: {
	className: string;
	label: string;
}) {
	return (
		<span className={`sq-ready ${className}`}>
			<svg viewBox="0 0 24 24">
				<title>{label}</title>
				<path d="M5 12.6l4.6 4.6L19.2 7.4" />
			</svg>
		</span>
	);
}

/** An invite still out, with its menu ("Withdraw invite"). */
export function InvitedTag({ slot }: { slot: LineupOpenSlot }) {
	const { trigger } = useMenu(slot.key, slot.actions);
	return (
		<div className={`sq-tag is-open is-pending ${trigger ? "has-menu" : ""}`}>
			<b className="sq-plate__open">Invited</b>
			{slot.note ? <small className="sq-plate__note">{slot.note}</small> : null}
			{trigger
				? trigger(
						`${slot.note ?? "Invite"}. Open menu`,
						slot.note ?? "Invite"
					)
				: null}
		</div>
	);
}

/** One place's point over the head, with its tag. The script moves it. */
export function HeadSpot({
	children,
	column,
	drawn,
	forward,
	index,
	rank,
	small,
}: {
	children: ReactNode;
	column: Column;
	/** True once the stage has drawn this place's model. */
	drawn: boolean;
	forward: boolean;
	/** The place's index in the lineup: how the stage names it. */
	index: number;
	rank: number;
	small: boolean;
}) {
	const arrival = arrivalOf(column);
	return (
		<li
			className={[
				"sq-head",
				rank === 0 ? "is-front" : "is-behind",
				forward ? "is-forward" : "",
			]
				.filter(Boolean)
				.join(" ")}
			data-column={index}
			data-drawn={drawn}
			data-kind={column.kind}
			data-size={small ? "small" : "full"}
			style={{ "--sq-s": rankScale(rank) } as CSSProperties}
		>
			{children}
			{/* By the head: shown only where the tags are put away (the ranks
			    behind on a phone, lobby.css). */}
			{arrival ? (
				<ReadyCheck className="sq-head__ready" label={arrival} />
			) : null}
		</li>
	);
}

/** The avatar on a tag, in pixels: full size, in a crowd, and in a column
 * so narrow that the name needs every pixel. */
export function avatarSize(small: boolean, narrow: boolean): number {
	if (narrow) {
		return 16;
	}
	return small ? 20 : 28;
}
