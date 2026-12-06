"use client";

// What hangs over a merc's head in the home lobby (lineup-heads.tsx places
// it): the name tag with avatar, name, title, honours, status and the merc's
// menu, an invite's tag, the green "ready" check, and the point each hangs
// from. Markup only; where they go is lineup-heads.tsx.

import type { HonorsAnswer } from "@renown/game-data";
import type { CSSProperties, ReactNode } from "react";

import { CosmeticAvatar, CosmeticName } from "../cosmetics/profile-card";
import { HeldTitles } from "../portal/honors";
import { Glyph } from "../portal/shared";
import { isReady } from "./lineup-marks";
import type { Column } from "./lineup-columns";
import type { plateLook } from "./lineup-parts";
import { useMenu } from "./lineup-plates";
import { rankScale } from "./lineup-rows";
import type { LineupMerc, LineupOpenSlot } from "./lineup-types";

export function MercTag({
	avatar,
	className,
	honors,
	look,
	merc,
	ready,
	rosettes,
	showYou,
}: {
	/** The avatar's size, in pixels: smaller in a crowd or a narrow column. */
	avatar: number;
	className: string | null;
	honors: HonorsAnswer | null;
	look: ReturnType<typeof plateLook>;
	merc: LineupMerc;
	/** Ready: the green check pinned to the tag's corner. */
	ready: boolean;
	/** Honours as rosettes alone, their titles left to the tooltip. */
	rosettes: boolean;
	/** Mark your own tag: only where others stand with you. */
	showYou: boolean;
}) {
	const { menu, trigger } = useMenu(merc.key, merc.actions);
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
	// Ready and "slot held" are the green check on the tag's corner: its
	// line does not say it again.
	const status =
		merc.status && merc.status.tone !== "ready" && merc.status.tone !== "held"
			? merc.status
			: null;
	return (
		<div
			className={[
				"sq-tag",
				merc.you ? "is-you" : "",
				ready ? "is-ready" : "",
				status?.tone === "away" ? "is-away" : "",
				trigger ? "has-menu" : "",
			]
				.filter(Boolean)
				.join(" ")}
		>
			<span className="sq-tag__name">
				<span className="sq-plate__avatar">
					<CosmeticAvatar look={look} size={avatar} />
					{merc.leader ? (
						<span className="sq-plate__crown" title="Party leader">
							<Glyph name="star" />
						</span>
					) : null}
				</span>
				<CosmeticName look={look} />
			</span>
			<span className="sq-tag__line">
				{merc.you && showYou ? (
					<span aria-hidden="true" className="sq-tag__you">
						You
					</span>
				) : null}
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
				<HeldTitles compact={rosettes} honors={honors} steamId={merc.steamId} />
			</span>
			{ready ? <ReadyCheck className="sq-tag__ready" /> : null}
			{trigger ? (
				trigger(`${said}. Open menu`)
			) : (
				<span className="sr-only">{said}</span>
			)}
			{menu}
		</div>
	);
}

/** The green "ready" check: on a tag's corner, or by the head where the
 * tags are put away. */
function ReadyCheck({ className }: { className: string }) {
	return (
		<span className={`sq-ready ${className}`}>
			<svg viewBox="0 0 24 24">
				<title>Ready</title>
				<path d="M5 12.6l4.6 4.6L19.2 7.4" />
			</svg>
		</span>
	);
}

/** An invite still out, with its menu ("Withdraw invite"). */
export function InvitedTag({ slot }: { slot: LineupOpenSlot }) {
	const { menu, trigger } = useMenu(slot.key, slot.actions);
	return (
		<div className={`sq-tag is-open is-pending ${trigger ? "has-menu" : ""}`}>
			<b className="sq-plate__open">Invited</b>
			{slot.note ? <small className="sq-plate__note">{slot.note}</small> : null}
			{trigger ? trigger(`${slot.note ?? "Invite"}. Open menu`) : null}
			{menu}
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
			{isReady(column) ? <ReadyCheck className="sq-head__ready" /> : null}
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
