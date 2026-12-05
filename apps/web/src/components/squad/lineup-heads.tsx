"use client";

// The name tags of the home lobby: one over each merc's head, moving with
// the head as the merc breathes or taunts (owner, 4 Dec 2026: the plates at
// the feet were to go over the heads and follow them). A tag carries what
// the plate at the feet did, less the class, which the model shows: avatar
// and name in their paint, their title, today's honours, away or queued,
// and in a party the merc's menu (promote, kick, leave). The green "ready"
// check rides the tag's corner.
//
// The stage tells where each head is on every frame it draws
// (lineup-stage.ts onHeads). Until a model stands, and with no WebGL, a tag
// hangs where the head of the traced outline is. Tags that would cover each
// other move apart (lineup-head-layout.ts): a little to the side, or up with
// a longer tail. The end screen keeps its plates on the floor
// (lineup-plates.tsx), and so does a lobby too low for tags (a phone).
//
// An open slot is a plate on the floor with nobody on it, so it has no tag.
// Only an invite still out has one ("Invited", with its menu), over its
// plate at the height the Invite plus floats at.

import type { HonorsAnswer } from "@renown/game-data";
import { levelClassLabel } from "@renown/game-data";
import {
	type CSSProperties,
	type ReactNode,
	type RefObject,
	useCallback,
	useEffect,
	useRef,
} from "react";

import type { usePlayerLooks } from "../cosmetics/player-looks";
import { CosmeticAvatar, CosmeticName } from "../cosmetics/profile-card";
import type { CosmeticItem } from "../cosmetics/types";
import { HeldTitles } from "../portal/honors";
import { Glyph } from "../portal/shared";
import {
	type HeadPlace,
	type HeadRoom,
	hangTags,
	standingHead,
	TAG_GAP,
	type TagBox,
} from "./lineup-head-layout";
import { isReady } from "./lineup-marks";
import { type Column, columnKey, plateLook } from "./lineup-parts";
import { useMenu } from "./lineup-plates";
import { type LineupPlace, rankScale } from "./lineup-rows";
import {
	CLASS_HEIGHTS,
	columnDepth,
	FORWARD_SCALE,
	type LineupStage,
	MERC_HEIGHT,
	type StageHead,
	TILT_SIN,
} from "./lineup-stage";
import type { LineupMerc, LineupOpenSlot } from "./lineup-types";

import "../../styles/squad-heads.css";

function MercTag({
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

/** How high over its plate an invite's tag hangs, in columns: where the
 * Invite plus floats (squad-invite.css .sq-invite__plus). */
const OPEN_TAG_HEIGHT = 0.6;

/** An invite still out, with its menu ("Withdraw invite"). */
function InvitedTag({ slot }: { slot: LineupOpenSlot }) {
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
function HeadSpot({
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

/** What a tag needs to find its head: the stage's answer, or the outline's. */
interface Spot {
	forward: boolean;
	place: HeadPlace;
}

/** A head that moves more than this between two frames, in pixels, was
 * stood somewhere else (a resize, a new squad): it did not breathe there. */
const HEAD_JUMP = 4;

/** The avatar on a tag, in pixels: full size, in a crowd, and in a column
 * so narrow that the name needs every pixel. */
function avatarSize(small: boolean, narrow: boolean): number {
	if (narrow) {
		return 16;
	}
	return small ? 20 : 28;
}

/** Under this column width, in pixels, everyone but you has a small tag. */
const SMALL_TAG_UNDER_PX = 170;

/** True for a head that is new, was stood somewhere else or changed hats
 * since the frame before: the tags have to be stacked again. A taunt does
 * not count, and breathing moves a head far less than this in a frame. */
function stoodElsewhere(was: StageHead | undefined, head: StageHead): boolean {
	if (!was) {
		return true;
	}
	if (head.busy) {
		return false;
	}
	return (
		Math.abs(was.x - head.x) > HEAD_JUMP ||
		Math.abs(was.y - head.y) > HEAD_JUMP ||
		Math.abs(was.crown - head.crown) > 1
	);
}

/** Whole device pixels, so the type stays sharp while the tag moves. */
function snap(value: number): number {
	const ratio =
		typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
	return Math.round(value * ratio) / ratio;
}

function putAt(node: HTMLElement, x: number, y: number) {
	node.style.transform = `translate3d(${snap(x)}px, ${snap(y)}px, 0)`;
	node.dataset.placed = "true";
}

/** The points of the layer, by the place each stands for. */
function pointsOf(layer: HTMLElement | null): Map<number, HTMLElement> {
	const points = new Map<number, HTMLElement>();
	for (const node of layer?.querySelectorAll<HTMLElement>(".sq-head") ?? []) {
		points.set(Number(node.dataset.column), node);
	}
	return points;
}

interface InvitePlus {
	box: TagBox;
	node: HTMLElement;
}

/** The plus of each empty place you can invite into (lineup-marks.tsx), in
 * the tags' own pixels, where it stands with nothing in its way. It is
 * stacked with the tags, after them: no tag covers it, and it is the plus
 * that moves, not a merc's name. */
function invitePluses(layer: HTMLElement | null): InvitePlus[] {
	const room = layer?.parentElement;
	if (!(layer && room)) {
		return [];
	}
	const origin = layer.getBoundingClientRect();
	const pluses: InvitePlus[] = [];
	for (const node of room.querySelectorAll<HTMLElement>(".sq-invite__plus")) {
		const at = node.getBoundingClientRect();
		if (at.width === 0) {
			continue;
		}
		const step = Number.parseFloat(node.style.getPropertyValue("--sq-step"));
		const slide = Number.parseFloat(node.style.getPropertyValue("--sq-slide"));
		pluses.push({
			box: {
				height: at.height,
				key: -1 - pluses.length,
				width: at.width,
				x: (at.left + at.right) / 2 - origin.left - (slide || 0),
				y: at.bottom - origin.top + (step || 0) + TAG_GAP,
			},
			node,
		});
	}
	return pluses;
}

/** A tag's box for stacking, hung over a head at `x`, `y`: the tag and the
 * "ready" check that stands out of its corner. Null for a tag put away. */
function boxOf(
	node: HTMLElement,
	key: number,
	x: number,
	y: number
): TagBox | null {
	const tag = node.querySelector<HTMLElement>(".sq-tag");
	if (!tag || tag.offsetWidth === 0) {
		return null;
	}
	const check = tag.querySelector<HTMLElement>(".sq-tag__ready");
	const out = check
		? Math.max(0, check.offsetLeft + check.offsetWidth - tag.clientWidth)
		: 0;
	const over = check ? Math.max(0, -check.offsetTop) : 0;
	return {
		height: tag.offsetHeight + over,
		key,
		width: tag.offsetWidth + out,
		x: x + out / 2,
		y,
	};
}

/** Stacks the tags and tells each point how far its tag slides and steps
 * (squad-heads.css --sq-slide, --sq-step). */
function shiftTags(
	points: ReadonlyMap<number, HTMLElement>,
	tags: (TagBox & { rank: number })[],
	yours: TagBox | null,
	pluses: readonly InvitePlus[]
) {
	// The ranks from the front, each from the left, then the Invite pluses.
	tags.sort((a, b) => a.rank - b.rank || a.key - b.key);
	const shifts = hangTags([...tags, ...pluses.map((plus) => plus.box)], yours);
	const move = (node: HTMLElement, key: number) => {
		const shift = shifts.get(key);
		node.style.setProperty("--sq-step", `${shift?.step ?? 0}px`);
		node.style.setProperty("--sq-slide", `${shift?.slide ?? 0}px`);
	};
	for (const [index, node] of points) {
		move(node, index);
	}
	for (const plus of pluses) {
		move(plus.node, plus.box.key);
	}
}

export function HeadTags({
	catalog,
	columns,
	compact,
	drawn,
	equipped,
	forwardKey,
	hero,
	honors,
	places,
	room,
	stageRef,
	stageVersion,
}: {
	catalog: readonly CosmeticItem[];
	/** The lineup's places, as it stands them. */
	columns: readonly Column[];
	/** Narrow columns: every tag is a small one. */
	compact: boolean;
	/** The places whose model stands on the stage. */
	drawn: ReadonlySet<number>;
	equipped: ReturnType<typeof usePlayerLooks>;
	forwardKey: string | null;
	/** How much taller the merc in front stands (squad-lineup HERO_SCALE). */
	hero: number;
	honors: HonorsAnswer | null;
	places: readonly LineupPlace[];
	room: HeadRoom;
	stageRef: RefObject<LineupStage | null>;
	/** Changes when the stage does. */
	stageVersion: number;
}) {
	const layer = useRef<HTMLOListElement>(null);
	/** The points by place, as of the last time the tags were hung. */
	const nodes = useRef(new Map<number, HTMLElement>());
	/** Each head's pose out of a taunt, by place: what the tags stack by. */
	const rest = useRef(new Map<number, StageHead>());

	const spots: (Spot | null)[] = columns.map((column, index) => {
		const place = places[index];
		if (!place) {
			return null;
		}
		const forward = column.kind === "merc" && column.merc.key === forwardKey;
		return {
			forward,
			place: {
				across: place.spot - (place.size - 1) / 2 + place.nudge,
				drop: columnDepth(place.spot, forward) * TILT_SIN,
				rank: place.rank,
				tall:
					column.kind === "open"
						? OPEN_TAG_HEIGHT
						: MERC_HEIGHT *
							(CLASS_HEIGHTS[column.shape] ?? 1) *
							(forward ? FORWARD_SCALE * hero : 1),
			},
		};
	});
	// What the frame listener reads: always the latest render's.
	const now = useRef({ drawn, room, spots });
	now.current = { drawn, room, spots };

	/** Hangs every tag over its head and stacks the ones in each other's
	 * way. Runs when the lineup, the room or a tag's size changes, not on
	 * every frame: a tag does not jump about while a merc taunts. */
	const settle = useCallback(() => {
		const { drawn: standing, room: size, spots: all } = now.current;
		nodes.current = pointsOf(layer.current);
		const tags: (TagBox & { rank: number })[] = [];
		let yours: TagBox | null = null;
		for (const [index, node] of nodes.current) {
			const spot = all[index];
			if (!spot) {
				continue;
			}
			// The model's head, or the head of the outline that stands in.
			const head = standing.has(index) ? rest.current.get(index) : null;
			const point = head ?? standingHead(spot.place, size);
			const crown = Math.round(head?.crown ?? 0);
			putAt(node, point.x, point.y);
			node.style.setProperty("--sq-crown", `${crown}px`);
			const box = boxOf(node, index, point.x, point.y - crown);
			if (box && spot.forward) {
				yours = box;
			} else if (box) {
				tags.push({ ...box, rank: spot.place.rank });
			}
		}
		shiftTags(nodes.current, tags, yours, invitePluses(layer.current));
	}, []);

	// Follow the heads: every frame the stage draws.
	useEffect(() => {
		const stage = stageVersion > 0 ? stageRef.current : null;
		if (!stage) {
			return;
		}
		stage.onHeads((heads) => {
			const before = rest.current;
			const next = new Map<number, StageHead>();
			let moved = heads.length !== before.size;
			for (const head of heads) {
				const was = before.get(head.column);
				// A taunting merc keeps the stand pose it had, for stacking.
				next.set(head.column, head.busy && was ? was : head);
				moved ||= stoodElsewhere(was, head);
				const node = nodes.current.get(head.column);
				if (node && now.current.drawn.has(head.column)) {
					putAt(node, head.x, head.y);
				}
			}
			rest.current = next;
			if (moved) {
				settle();
			}
		});
		return () => {
			stage.onHeads(null);
			rest.current = new Map();
		};
	}, [stageRef, stageVersion, settle]);

	// Hang them again when who stands where, the room or a tag changes.
	const layoutKey = JSON.stringify([
		spots,
		room,
		[...drawn].sort((a, b) => a - b),
		columns.map(columnKey),
		compact,
	]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: layoutKey stands for everything settle reads
	useEffect(() => {
		settle();
		const watch = new ResizeObserver(settle);
		for (const node of nodes.current.values()) {
			const tag = node.querySelector(".sq-tag");
			if (tag) {
				watch.observe(tag);
			}
		}
		return () => watch.disconnect();
	}, [layoutKey, settle]);

	const mercCount = columns.filter((column) => column.kind === "merc").length;
	// A squad with mercs in a rank behind is a crowd: every tag is a small
	// one, and only yours keeps its title and honours.
	const crowd = columns.some(
		(column, index) => column.kind === "merc" && (places[index]?.rank ?? 0) > 0
	);
	// So is everyone but you in a front rank of four or five: a full tag has
	// no room for a name in a column that narrow.
	const snug = crowd || room.column < SMALL_TAG_UNDER_PX;
	return (
		<ol
			className="sq__heads"
			data-crowd={crowd}
			data-narrow={compact}
			ref={layer}
		>
			{columns.map((column, index) => {
				const place = places[index];
				// An empty place has no tag: it is a plate on the floor, with a
				// plus over it where you can invite (lineup-marks.tsx InviteTaps).
				if (!place || (column.kind === "open" && !column.slot.pending)) {
					return null;
				}
				const forward = spots[index]?.forward ?? false;
				const small = compact || (snug && !forward);
				return (
					<HeadSpot
						column={column}
						drawn={drawn.has(index)}
						forward={forward}
						index={index}
						key={columnKey(column)}
						rank={place.rank}
						small={small}
					>
						{column.kind === "merc" ? (
							<MercTag
								avatar={avatarSize(small, compact && !forward)}
								className={
									column.classId ? levelClassLabel(column.classId) : null
								}
								honors={honors}
								look={plateLook(column.merc, equipped, catalog)}
								merc={column.merc}
								ready={isReady(column)}
								rosettes={small || crowd}
								showYou={mercCount > 1}
							/>
						) : (
							<InvitedTag slot={column.slot} />
						)}
					</HeadSpot>
				);
			})}
		</ol>
	);
}
