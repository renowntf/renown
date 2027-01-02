"use client";

// Small parts every Records screen shares: links that stay inside the
// portal, track chips, rank title tags, times, deltas, squads and the split
// chart.

import type {
	SeasonConfig,
	TimerIndex,
	TimerRunDetail,
	TimerSquadMember,
	TimerTrack,
} from "@renown/game-data";
import {
	formatRunTime,
	formatTimeDelta,
	holdsRunTime,
	TIMER_TRACK_LABELS,
} from "@renown/game-data";
import {
	type CSSProperties,
	createContext,
	type MouseEvent,
	type ReactNode,
	type RefCallback,
	useContext,
} from "react";

import { useWayIn } from "../board-gate";
import { NameInPaint } from "../cosmetics/name-in-paint";
import { CosmeticAvatar } from "../cosmetics/profile-card";
import { type CardLook, isLightPaint, paintColorOf } from "../cosmetics/types";
import { eliteXpWords, recordsHref, tierById, tierInk } from "../timer-view";
import type { TimerLoad } from "../use-timer";
import { Glyph, type GlyphName } from "./shared";

/** Moves to another records address without leaving the portal. With no
 * portal around it there is nothing to move, and a link is an ordinary link. */
export const RecordsNav = createContext<((href: string) => void) | null>(null);

/** The click handler of a records link. A plain click stays in the portal;
 * a middle click or a modified click opens the address as usual. */
function useRecordsClick(href: string) {
	const navigate = useContext(RecordsNav);
	return (event: MouseEvent<HTMLAnchorElement>) => {
		if (
			navigate === null ||
			event.defaultPrevented ||
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		) {
			return;
		}
		event.preventDefault();
		navigate(href);
	};
}

/** A link to a records screen. While the screen it leads to is closed (no
 * rows on its boards, its map, mission or merc), its words stay as plain
 * text and nothing leads there (board-gate.tsx). A link drawn as a button
 * (`action`) is left out whole instead, so no dead button stays. */
export function RecordsLink({
	action = false,
	children,
	className,
	href,
	label,
}: {
	action?: boolean;
	children: ReactNode;
	className?: string;
	href: string;
	label?: string;
}) {
	const open = useRecordsClick(href);
	if (!useWayIn(href)) {
		return action ? null : <span className={className}>{children}</span>;
	}
	return (
		<a aria-label={label} className={className} href={href} onClick={open}>
			{children}
		</a>
	);
}

const TRACK_GLYPHS: Readonly<Record<TimerTrack, GlyphName>> = {
	blitz: "blitz",
	elite: "elite",
	mission: "missions",
};

/** Full mission, Blitz or Elite Ops, with the playlist's own glyph. */
export function TrackChip({ track }: { track: TimerTrack }) {
	return (
		<span className="rc-track" data-track={track}>
			<Glyph name={TRACK_GLYPHS[track]} />
			{TIMER_TRACK_LABELS[track]}
		</span>
	);
}

/** What a run faster than five stars paid each merc in from the start. */
export function EliteXpNote({ run }: { run: TimerRunDetail }) {
	const words = eliteXpWords(run);
	return words ? <span>{words}</span> : null;
}

/** A rank title, drawn in its TF2 item quality colour. */
export function TierTag({ tierId }: { tierId: string }) {
	const tier = tierById(tierId);
	return (
		<span
			className="rc-tier"
			data-tier={tier.id}
			style={
				{
					"--tier": tier.color,
					"--tier-ink": tierInk(tier.color),
				} as CSSProperties
			}
		>
			{tier.label}
		</span>
	);
}

/** A time as a stopwatch shows it: the thousandths smaller than the rest. */
export function RunTime({ ms }: { ms: number }) {
	const text = formatRunTime(ms);
	const dot = text.lastIndexOf(".");
	return (
		<span className="rc-time">
			{text.slice(0, dot)}
			<span className="rc-time__ms">{text.slice(dot)}</span>
		</span>
	);
}

/** Ahead in green, behind in red, even in plain ink. */
export function Delta({ ms }: { ms: number | null }) {
	if (ms === null) {
		return <span className="rc-delta">None</span>;
	}
	let sign = "even";
	if (ms < 0) {
		sign = "ahead";
	} else if (ms > 0) {
		sign = "behind";
	}
	return (
		<span className="rc-delta" data-sign={sign}>
			{formatTimeDelta(ms)}
		</span>
	);
}

/** The place on a board, as the coin every ranked row hangs from. Gold,
 * silver and bronze for the first three. */
export function PlaceCoin({ place }: { place: number }) {
	return (
		<span className="rn-row__pos" data-rank={place}>
			{place}
		</span>
	);
}

/** The squad of a run: names, with mercs who joined late marked. */
export function SquadNames({
	faces = false,
	linked = false,
	looks,
	squad,
	you,
}: {
	/** Small cosmetic avatars before the names (needs `looks`). */
	faces?: boolean;
	linked?: boolean;
	/** Each merc's cosmetics, by Steam id: names take their paint. */
	looks?: ReadonlyMap<string, CardLook>;
	squad: readonly TimerSquadMember[];
	you?: string | null;
}) {
	const finishers = squad.filter(holdsRunTime);
	const late = squad.filter((member) => !member.fromStart).length;
	const afk = squad.length - finishers.length - late;
	const paint = (steamId: string) => {
		const look = looks?.get(steamId);
		const color = look ? paintColorOf(look) : undefined;
		return color
			? { "data-light": isLightPaint(color) || undefined, style: { color } }
			: undefined;
	};
	const painted = (member: TimerSquadMember) => (
		<span {...paint(member.steamId)}>
			<NameInPaint
				look={looks?.get(member.steamId)}
				name={member.displayName}
			/>
		</span>
	);
	// A light name stands on a dark tag: no comma hangs beside one.
	const tagged = (member: TimerSquadMember | undefined) =>
		Boolean(member && paint(member.steamId)?.["data-light"]);
	const comma = (index: number) =>
		tagged(finishers[index]) || tagged(finishers[index - 1]) ? (
			<>
				<span className="rc-squad__comma">,</span>{" "}
			</>
		) : (
			", "
		);
	return (
		<span className="rc-squad">
			{faces && looks && finishers.length > 0 ? (
				<span aria-hidden="true" className="lk-faces">
					{finishers.slice(0, 6).map((member) => {
						const look = looks.get(member.steamId);
						return look ? (
							<CosmeticAvatar key={member.steamId} look={look} size={22} />
						) : null;
					})}
				</span>
			) : null}
			{finishers.map((member, index) => (
				<span
					className={member.steamId === you ? "is-you" : undefined}
					key={member.steamId}
				>
					{index > 0 ? comma(index) : null}
					{linked ? (
						<RecordsLink
							href={recordsHref({ kind: "player", steamId: member.steamId })}
						>
							{painted(member)}
						</RecordsLink>
					) : (
						painted(member)
					)}
				</span>
			))}
			{finishers.length === 0 ? "Unknown squad" : null}
			{late > 0 ? (
				<>
					{" "}
					<em className="rc-whole">+{late} joined late</em>
				</>
			) : null}
			{afk > 0 ? <em> +{afk} AFK</em> : null}
		</span>
	);
}

/** The running gap to the record, wave by wave: above the line is ahead
 * (green), below is behind (red). */
export function DeltaChart({
	deltas,
	startWave,
}: {
	deltas: readonly (number | null)[];
	startWave: number;
}) {
	const points = deltas.flatMap((delta, index) =>
		delta === null ? [] : [{ delta, wave: startWave + index }]
	);
	if (points.length === 0) {
		return null;
	}
	const width = 360;
	const height = 150;
	const padX = 26;
	const padTop = 24;
	const padBottom = 26;
	// The scale runs from the furthest ahead to the furthest behind, with
	// the record's line always in view.
	const ahead = Math.max(0, ...points.map((point) => -point.delta));
	const behind = Math.max(0, ...points.map((point) => point.delta));
	const span = Math.max(1000, ahead + behind);
	const scale = (height - padTop - padBottom) / span;
	const zero = padTop + ahead * scale;
	const step = points.length > 1 ? (width - padX * 2) / (points.length - 1) : 0;
	const coords = points.map((point, index) => ({
		...point,
		x: points.length > 1 ? padX + index * step : width / 2,
		y: zero + point.delta * scale,
	}));
	const line = coords.map((point) => `${point.x},${point.y}`).join(" ");
	const [first] = coords;
	const last = coords.at(-1);
	const area =
		first && last ? `${first.x},${zero} ${line} ${last.x},${zero}` : "";
	const worst = points.reduce((most, point) =>
		Math.abs(point.delta) > Math.abs(most.delta) ? point : most
	);
	return (
		<figure className="rc-chart">
			<svg
				aria-label={`Gap to the record by wave. Largest gap ${formatTimeDelta(worst.delta)} at wave ${worst.wave}.`}
				role="img"
				viewBox={`0 0 ${width} ${height}`}
			>
				<defs>
					<clipPath id="rc-chart-ahead">
						<rect height={zero} width={width} x="0" y="0" />
					</clipPath>
					<clipPath id="rc-chart-behind">
						<rect height={height - zero} width={width} x="0" y={zero} />
					</clipPath>
				</defs>
				{ahead > 0 ? (
					<text className="rc-chart__note" x="4" y="14">
						Ahead {formatTimeDelta(-ahead)}
					</text>
				) : null}
				{behind > 0 ? (
					<text className="rc-chart__note" x="4" y={height - padBottom - 4}>
						Behind {formatTimeDelta(behind)}
					</text>
				) : null}
				<polygon
					className="rc-chart__ahead"
					clipPath="url(#rc-chart-ahead)"
					points={area}
				/>
				<polygon
					className="rc-chart__behind"
					clipPath="url(#rc-chart-behind)"
					points={area}
				/>
				<line
					className="rc-chart__zero"
					x1={padX - 10}
					x2={width - padX + 10}
					y1={zero}
					y2={zero}
				/>
				<polyline className="rc-chart__line" points={line} />
				{coords.map((point) => {
					let sign = "even";
					if (point.delta < 0) {
						sign = "ahead";
					} else if (point.delta > 0) {
						sign = "behind";
					}
					return (
						<g key={point.wave}>
							<circle
								className="rc-chart__dot"
								cx={point.x}
								cy={point.y}
								data-sign={sign}
								r="5"
							/>
							<text
								className="rc-chart__wave"
								textAnchor="middle"
								x={point.x}
								y={height - 6}
							>
								{point.wave}
							</text>
						</g>
					);
				})}
			</svg>
			<figcaption>Gap to the record after each wave</figcaption>
		</figure>
	);
}

export interface RecordsShared {
	authenticated: boolean;
	index: TimerLoad<TimerIndex> & {
		previous: TimerIndex | null;
		retry: () => void;
	};
	/** The signed-in merc's Steam id, when the site knows it. */
	mySteamId: string | null;
	now: number;
	/** The running season (the snapshot's season config), to name a period. */
	season: Pick<SeasonConfig, "id" | "label">;
	/** The current season id: the API's, or the site's own before it answers. */
	seasonId: string;
}

/** A tab or a switch that is a link, so each choice has its own address.
 * A choice that leads to a closed screen is left out, unless the caller
 * knows that it has rows (`held`). */
export function RecordsTab({
	held = false,
	href,
	label,
	on,
}: {
	held?: boolean;
	href: string;
	label: string;
	on: boolean;
}) {
	const open = useRecordsClick(href);
	const wayIn = useWayIn(href);
	if (!(wayIn || held)) {
		return null;
	}
	return (
		<a
			aria-selected={on}
			className={on ? "rc-pick is-on" : "rc-pick"}
			href={href}
			onClick={open}
			role="tab"
		>
			{label}
		</a>
	);
}

/** The hub's views in one row that scrolls sideways where they do not all
 * fit, with the open one in view. */
export function RecordsTabs({
	children,
	row,
}: {
	children: ReactNode;
	/** From useTabSlide, which also moves the views. */
	row: RefCallback<HTMLElement>;
}) {
	return (
		<div
			aria-label="Records"
			className="rn-picks rc-views"
			ref={row}
			role="tablist"
		>
			{children}
		</div>
	);
}

/** Previous and next page, with where you are. */
export function Pager({
	onPage,
	page,
	pages,
}: {
	onPage: (page: number) => void;
	page: number;
	pages: number;
}) {
	if (pages <= 1) {
		return null;
	}
	return (
		<nav aria-label="Pages" className="rc-pager">
			<button
				className="rn-btn rn-btn--sm"
				disabled={page <= 1}
				onClick={() => onPage(page - 1)}
				type="button"
			>
				Previous
			</button>
			<span>
				Page {page} of {pages}
			</span>
			<button
				className="rn-btn rn-btn--sm"
				disabled={page >= pages}
				onClick={() => onPage(page + 1)}
				type="button"
			>
				Next
			</button>
		</nav>
	);
}
