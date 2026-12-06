"use client";

// The tan plates on the floor of the squad lineup, one in front of each
// merc's feet: their avatar and name in their paint, their title, the
// honours they hold today, their class, ready or away in a party, the
// numbers and the MVP ribbon on the end screen. Everything about a merc is
// on their plate, in the room: there is no second list of the squad.
// In a party a plate is also the merc's menu (promote, kick, leave). An
// empty place has none: it is the steel plate on the floor, with the Invite
// plus over it (lineup-marks.tsx). Only an invite still out has one.
// The home lobby hangs the same things over each merc's head instead
// (lineup-heads.tsx); it shows these plates only in a room too low for that.

import type { HonorsAnswer, TfClassId } from "@renown/game-data";
import { levelClassLabel } from "@renown/game-data";
import Image from "next/image";
import { type CSSProperties, useEffect, useRef, useState } from "react";

import type { usePlayerLooks } from "../cosmetics/player-looks";
import { CosmeticAvatar, CosmeticName } from "../cosmetics/profile-card";
import type { CardLook, CosmeticItem } from "../cosmetics/types";
import { HeldTitles } from "../portal/honors";
import { CLASS_ICON_URLS, Glyph } from "../portal/shared";
import type { Column } from "./lineup-columns";
import { plateLook } from "./lineup-parts";
import type { LineupAction, LineupMerc, LineupOpenSlot } from "./lineup-types";

import "../../styles/squad-plates.css";
import "../../styles/squad-plate-actions.css";

/** A plate's menu: a paper slip over the plate, keys to move and Escape. */
function PlateMenu({
	actions,
	id,
	onClose,
}: {
	actions: readonly LineupAction[];
	id: string;
	onClose: (focusPlate: boolean) => void;
}) {
	const ref = useRef<HTMLDivElement>(null);
	// The lineup renders again on every poll: the menu keeps its focus.
	const close = useRef(onClose);
	close.current = onClose;
	useEffect(() => {
		ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
		function closeOutside(event: PointerEvent) {
			const plate = ref.current?.parentElement;
			if (plate && !plate.contains(event.target as Node)) {
				close.current(false);
			}
		}
		document.addEventListener("pointerdown", closeOutside);
		return () => document.removeEventListener("pointerdown", closeOutside);
	}, []);
	return (
		<div
			className="sq-menu"
			id={id}
			onKeyDown={(event) => {
				const buttons = [
					...(ref.current?.querySelectorAll<HTMLButtonElement>("button") ?? []),
				];
				const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
				if (event.key === "Escape") {
					event.preventDefault();
					onClose(true);
				} else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
					event.preventDefault();
					const step = event.key === "ArrowDown" ? 1 : -1;
					buttons[(at + step + buttons.length) % buttons.length]?.focus();
				}
			}}
			ref={ref}
			role="menu"
		>
			{actions.map((action) => (
				<button
					className={action.danger ? "is-danger" : undefined}
					disabled={action.disabled}
					key={action.key}
					onClick={() => {
						action.run();
						onClose(true);
					}}
					role="menuitem"
					type="button"
				>
					{action.label}
				</button>
			))}
		</div>
	);
}

/** A plate that stands a little to the side of its column. */
function nudgeStyle(nudge: number): CSSProperties | undefined {
	return nudge === 0 ? undefined : ({ "--sq-nx": nudge } as CSSProperties);
}

/** The see-through button over a plate (or a name tag, lineup-heads.tsx)
 * that opens its menu. */
export function useMenu(
	key: string,
	actions: readonly LineupAction[] | undefined
) {
	const [open, setOpen] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	const id = `sq-menu-${key.replace(/[^a-z0-9-]/gi, "-")}`;
	if (!actions || actions.length === 0) {
		return { menu: null, trigger: null };
	}
	return {
		menu: open ? (
			<PlateMenu
				actions={actions}
				id={id}
				onClose={(focusPlate) => {
					setOpen(false);
					if (focusPlate) {
						trigger.current?.focus();
					}
				}}
			/>
		) : null,
		trigger: (label: string) => (
			<button
				aria-controls={open ? id : undefined}
				aria-expanded={open}
				aria-haspopup="menu"
				aria-label={label}
				className="sq-plate__hit"
				onClick={() => setOpen((was) => !was)}
				ref={trigger}
				type="button"
			>
				<svg aria-hidden="true" className="sq-plate__more" viewBox="0 0 12 8">
					<path d="M1 1.5 6 6.5l5-5" />
				</svg>
			</button>
		),
	};
}

export function MercPlate({
	classId,
	compact,
	honors,
	look,
	merc,
	nudge = 0,
}: {
	classId: TfClassId | null;
	/** A narrow column: two numbers, not three, and a smaller avatar. */
	compact: boolean;
	honors: HonorsAnswer | null;
	look: CardLook;
	merc: LineupMerc;
	/** Sideways from its column, in columns (a rank behind, on the lobby). */
	nudge?: number;
}) {
	const className = classId ? levelClassLabel(classId) : null;
	const icon = classId ? CLASS_ICON_URLS[classId] : undefined;
	const stats = merc.stats?.slice(0, compact ? 2 : 3) ?? [];
	const { menu, trigger } = useMenu(merc.key, merc.actions);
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
				merc.mvp ? "is-mvp" : "",
				merc.status?.tone === "away" ? "is-away" : "",
				trigger ? "has-menu" : "",
			]
				.filter(Boolean)
				.join(" ")}
			style={nudgeStyle(nudge)}
		>
			{merc.mvp ? <span className="sq-plate__mvp">MVP</span> : null}
			<span className="sq-plate__name">
				<span className="sq-plate__avatar">
					<CosmeticAvatar look={look} size={compact ? 26 : 32} />
					{merc.leader ? (
						<span className="sq-plate__crown" title="Party leader">
							<Glyph name="star" />
						</span>
					) : null}
				</span>
				<CosmeticName look={look} />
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
					{icon ? (
						<Image
							alt=""
							className="sq-plate__emblem"
							height={15}
							src={icon}
							unoptimized
							width={20}
						/>
					) : null}
					<span className="sq-plate__class-name">
						{[className, merc.you ? "You" : null].filter(Boolean).join(" · ")}
					</span>
				</small>
				{/* Ready and "slot held" are the big check by the merc's head
				    (lineup-marks.tsx): the plate does not say it again. */}
				{merc.status &&
				merc.status.tone !== "ready" &&
				merc.status.tone !== "held" ? (
					<span className={`sq-status is-${merc.status.tone}`}>
						{merc.status.label}
					</span>
				) : null}
			</span>
			<HeldTitles honors={honors} steamId={merc.steamId} />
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
			{trigger ? trigger(`${label}. Open menu`) : null}
			{menu}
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
	const { menu, trigger } = useMenu(slot.key, slot.actions);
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
			{trigger ? trigger(`${slot.note ?? "Invite"}. Open menu`) : null}
			{menu}
		</li>
	);
}

/** The plates of one rank, in front of its mercs' feet. */
export function RankPlates({
	catalog,
	compact,
	equipped,
	honors,
	places,
	row,
}: {
	catalog: readonly CosmeticItem[];
	compact: boolean;
	equipped: ReturnType<typeof usePlayerLooks>;
	honors: HonorsAnswer | null;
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
						honors={honors}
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
