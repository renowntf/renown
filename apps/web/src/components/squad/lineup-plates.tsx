"use client";

// The tan plates on the floor of the squad lineup, one in front of each
// merc's feet: their avatar and name in their paint, their title, the
// honour they hold today, their class, their status in a party (away, in the queue, in the server), the
// numbers and the MVP ribbon on the end screen. Everything about a merc is
// on their plate, in the room: there is no second list of the squad.
// A name leads to the merc's profile (lineup-profile.tsx). In a party a
// plate is also the merc's menu (profile, promote, kick, leave). An
// empty place has none: it is the steel plate on the floor, with the Invite
// plus over it (lineup-marks.tsx). Only an invite still out has one.
// The home lobby hangs the same things over each merc's head instead
// (lineup-heads.tsx); it shows these plates only in a room too low for that.

import type { TfClassId } from "@renown/game-data";
import { levelClassLabel } from "@renown/game-data";
import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerItem,
	DropDrawerTrigger,
	useDropDrawerMode,
} from "@renown/ui/components/drop-drawer";
import { type CSSProperties, useRef, useState } from "react";

import { ClassMark } from "../class-mark";
import type { usePlayerLooks } from "../cosmetics/player-looks";
import { CosmeticAvatar } from "../cosmetics/profile-card";
import type { CardLook, CosmeticItem } from "../cosmetics/types";
import { HeldTitles } from "../portal/honors";
import { Glyph } from "../portal/shared";
import type { Column } from "./lineup-columns";
import { useNameFit } from "./lineup-name-fit";
import { plateLook } from "./lineup-parts";
import { MercName, useMercActions } from "./lineup-profile";
import type { LineupAction, LineupMerc, LineupOpenSlot } from "./lineup-types";

import "../../styles/squad-plates.css";
import "../../styles/squad-plate-actions.css";
import "../../styles/squad-ready-plate.css";

/** A plate that stands a little to the side of its column. */
function nudgeStyle(nudge: number): CSSProperties | undefined {
	return nudge === 0 ? undefined : ({ "--sq-nx": nudge } as CSSProperties);
}

/** Whose menu it is, over its lines. In a crowd the slip lies over another
 * merc's tag, and "Kick from party" must not look like theirs. The phone's
 * drawer has the name as its title already, and a screen reader hears it as
 * the menu's own name. */
function MenuOwner({ name }: { name: string }) {
	return useDropDrawerMode() === "menu" ? (
		<div aria-hidden="true" className="sq-menu__owner">
			{name}
		</div>
	) : null;
}

/** The see-through button over a plate (or a name tag, lineup-tags.tsx)
 * that opens its menu: a paper slip over the plate on a wide screen, the
 * bottom drawer on a phone (@renown/ui DropDrawer, which brings the arrow
 * keys, Escape and the press outside). `title` names the menu: whose it is. */
export function useMenu(
	key: string,
	actions: readonly LineupAction[] | undefined
) {
	const [open, setOpen] = useState(false);
	// A crowded lineup has smaller slips (squad-plate-actions.css). The slip
	// is drawn outside the lineup, so it asks its button which one it is in.
	const [small, setSmall] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	if (!actions || actions.length === 0) {
		return { trigger: null };
	}
	return {
		trigger: (label: string, title: string) => (
			<DropDrawer
				key={key}
				onOpenChange={(next) => {
					setSmall(
						Boolean(
							trigger.current?.closest(
								'.sq[data-size="wide"], .sq-head[data-size="small"]'
							)
						)
					);
					setOpen(next);
				}}
				open={open}
			>
				<DropDrawerTrigger
					aria-label={label}
					className="sq-plate__hit"
					ref={trigger}
				>
					<svg aria-hidden="true" className="sq-plate__more" viewBox="0 0 12 8">
						<path d="M1 1.5 6 6.5l5-5" />
					</svg>
				</DropDrawerTrigger>
				<DropDrawerContent
					align="center"
					className={small ? "sq-menu sq-menu--small" : "sq-menu"}
					drawerClassName="rn-drawer--menu"
					label={title}
					side="top"
					sideOffset={8}
				>
					<MenuOwner name={title} />
					{actions.map((action) => (
						<DropDrawerItem
							className={action.danger ? "is-danger" : undefined}
							disabled={action.disabled}
							key={action.key}
							onClick={action.run}
						>
							{action.label}
						</DropDrawerItem>
					))}
				</DropDrawerContent>
			</DropDrawer>
		),
	};
}

export function MercPlate({
	classId,
	compact,
	look,
	merc,
	nudge = 0,
}: {
	classId: TfClassId | null;
	/** A narrow column: two numbers, not three, and a smaller avatar. */
	compact: boolean;
	look: CardLook;
	merc: LineupMerc;
	/** Sideways from its column, in columns (a rank behind, on the lobby). */
	nudge?: number;
}) {
	const className = classId ? levelClassLabel(classId) : null;
	const stats = merc.stats?.slice(0, compact ? 2 : 3) ?? [];
	const { trigger } = useMenu(merc.key, useMercActions(merc));
	const nameRow = useRef<HTMLSpanElement>(null);
	useNameFit(nameRow, look.displayName);
	const label = [
		merc.displayName,
		look.title,
		className,
		merc.you ? "you" : null,
		merc.leader ? "party leader" : null,
		merc.status?.label,
	]
		.filter(Boolean)
		.join(", ");
	return (
		<li
			className={[
				"sq-plate",
				merc.you ? "is-you" : "",
				merc.key === "guest" ? "is-guest" : "",
				merc.mvp ? "is-mvp" : "",
				merc.status?.tone === "away" ? "is-away" : "",
				// Readied up or in the server: the plate stands raised, in green.
				merc.status?.tone === "ready" || merc.status?.tone === "readied"
					? "is-ready"
					: "",
				trigger ? "has-menu" : "",
			]
				.filter(Boolean)
				.join(" ")}
			style={nudgeStyle(nudge)}
		>
			{merc.mvp ? <span className="sq-plate__mvp">MVP</span> : null}
			<span className="sq-plate__name" ref={nameRow}>
				<span className="sq-plate__avatar">
					<CosmeticAvatar look={look} size={compact ? 26 : 32} />
					{merc.leader ? (
						<span className="sq-plate__crown" title="Party leader">
							<Glyph name="star" />
						</span>
					) : null}
				</span>
				<MercName look={look} merc={merc} />
				{merc.limitNote ? (
					<small
						className="sq-plate__limit"
						title="This merc's own ping limit keeps the party from a match"
					>
						{merc.limitNote}
					</small>
				) : null}
			</span>
			<span className="sq-plate__line">
				<small className="sq-plate__class">
					{classId ? (
						<ClassMark
							className="sq-plate__emblem"
							classId={classId}
							named
							size={20}
						/>
					) : null}
					<span className="sq-plate__class-name">
						{[className, merc.you ? "You" : null].filter(Boolean).join(" · ")}
					</span>
				</small>
				<HeldTitles steamId={merc.steamId} />
				{/* An arrival is the big check by the merc's head
				    (lineup-marks.tsx): the plate does not say it again. Every
				    other status ("Slot held" too) is a word. */}
				{merc.status && merc.status.tone !== "ready" ? (
					<span className={`sq-status is-${merc.status.tone}`}>
						{merc.status.label}
					</span>
				) : null}
			</span>
			{stats.length > 0 ? (
				<dl className="sq-stats">
					{stats.map((stat) => (
						<div key={stat.label}>
							<dt>{stat.label}</dt>
							<dd>{stat.value}</dd>
						</div>
					))}
				</dl>
			) : null}
			{merc.ribbon ? <em className="sq-plate__ribbon">{merc.ribbon}</em> : null}
			{trigger ? trigger(`${label}. Open menu`, merc.displayName) : null}
		</li>
	);
}

export function OpenPlate({
	nudge = 0,
	slot,
}: {
	nudge?: number;
	slot: LineupOpenSlot;
}) {
	const { trigger } = useMenu(slot.key, slot.actions);
	// An empty place has no name plate: the steel plate on the floor says it,
	// with the Invite plus over it where you can invite (lineup-marks.tsx
	// InviteTaps). The place in the row stays.
	if (!slot.pending) {
		return (
			<li
				aria-hidden="true"
				className="sq-plate is-open is-empty"
				style={nudgeStyle(nudge)}
			/>
		);
	}
	return (
		<li
			className={`sq-plate is-open is-pending ${trigger ? "has-menu" : ""}`}
			style={nudgeStyle(nudge)}
		>
			<b className="sq-plate__open">Invited</b>
			{slot.note ? <small className="sq-plate__note">{slot.note}</small> : null}
			{trigger
				? trigger(
						`${slot.note ?? "Invite"}. Open menu`,
						slot.note ?? "Invite"
					)
				: null}
		</li>
	);
}

/** The plates of one rank, in front of its mercs' feet. */
export function RankPlates({
	catalog,
	compact,
	equipped,
	places,
	row,
}: {
	catalog: readonly CosmeticItem[];
	compact: boolean;
	equipped: ReturnType<typeof usePlayerLooks>;
	/** Every place of the lineup, for the sideways step of each. */
	places: readonly ({ nudge: number } | undefined)[];
	/** The rank's columns with their index in the lineup. */
	row: readonly { column: Column; index: number }[];
}) {
	return (
		<ol className="sq__plates">
			{row.map(({ column, index }) =>
				column.kind === "open" ? (
					<OpenPlate
						key={column.slot.key}
						nudge={places[index]?.nudge}
						slot={column.slot}
					/>
				) : (
					<MercPlate
						classId={column.classId}
						compact={compact}
						key={column.merc.key}
						look={plateLook(column.merc, equipped, catalog)}
						merc={column.merc}
						nudge={places[index]?.nudge}
					/>
				)
			)}
		</ol>
	);
}
