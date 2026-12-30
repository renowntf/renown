"use client";

// The parts of the post-match plate (post-match-queue.tsx): the clock, the
// fuse, the lobby's members, the buttons, the auto-queue switch, the card's
// picture, and the end screen's hooks (the plate's height, folding as the
// page scrolls, the ready marks on the squad's name plates). Data comes from
// usePostMatch alone; nothing here fetches.

import {
	isPlaylistId,
	type PostMatchRematch,
	type PostMatchRematchMember,
	playlistById,
	rematchReadyLabel,
} from "@renown/game-data";
import {
	type CSSProperties,
	type ReactNode,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import {
	type PostMatchHandle,
	usePostMatch,
} from "@/lib/post-match/use-post-match";
import { clockCells } from "../lobby/order-dock-rules";
import { siteNow } from "../site-clock";
import type { LineupMerc } from "../squad/lineup-types";

/** The plate's colour: gold counting down, blu in the queue, green for the
 * lobby, red for Queue again, ink when nothing can run. */
export type PostMatchTone = "gold" | "blu" | "green" | "red" | "ink";

const CLOSED_KEY = "renown:post-match-card-closed";

/** The run whose card the player closed on this tab, or null. */
export function useClosedRun(): [string | null, (runId: string) => void] {
	const [closed, setClosed] = useState<string | null>(null);
	useEffect(() => {
		setClosed(window.sessionStorage.getItem(CLOSED_KEY));
	}, []);
	return [
		closed,
		(runId) => {
			window.sessionStorage.setItem(CLOSED_KEY, runId);
			setClosed(runId);
		},
	];
}

export function playlistLabel(id: string | null | undefined): string | null {
	return isPlaylistId(id) ? playlistById(id).label : null;
}

/** "0:42" from whole seconds. */
export function clockOf(seconds: number): string {
	const s = Math.max(0, Math.round(seconds));
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** A clock whose digits keep their places (lobby/order-dock-rules.ts). */
export function Clock({ text }: { text: string }) {
	return (
		<span aria-hidden="true" className="pmq-clock">
			{clockCells(text).map((cell) => (
				<span
					className={cell.digit ? "pmq-clock__digit" : undefined}
					key={cell.place}
				>
					{cell.char}
				</span>
			))}
		</span>
	);
}

/** A fuse that burns from now to `endsAt`; it starts again when the end
 * moves (the parent keys it by the end). */
export function Fuse({ endsAt }: { endsAt: string }) {
	const [ms] = useState(() => Math.max(0, Date.parse(endsAt) - siteNow()));
	return (
		<span
			aria-hidden="true"
			className="pmq-fuse"
			style={{ "--pmq-fuse": `${ms}ms` } as CSSProperties}
		/>
	);
}

function memberLine(member: PostMatchRematchMember): string {
	if (member.left) {
		return "Skipped";
	}
	if (member.stayed) {
		return member.ready
			? "Ready, still on the server"
			: "Still on the server, playing on there";
	}
	return member.ready ? "Ready" : "No answer yet";
}

/** The squad of the run with everyone's answer. As a bar (post-match-bar.css)
 * and on the card only the faces show, so each face carries its line as a
 * tooltip too, and the bar gets the count beside the faces. */
export function Members({ rematch }: { rematch: PostMatchRematch }) {
	return (
		<>
			<ul aria-label="The squad of this run" className="pmq-members">
				{rematch.members.map((member) => (
					<li
						className="pmq-member"
						data-left={member.left}
						data-ready={member.ready && !member.left}
						// Blue only until they ready up: then they are green like the rest.
						data-stayed={member.stayed && !member.ready}
						data-you={member.you}
						key={member.steamId}
						title={`${member.displayName}: ${memberLine(member)}`}
					>
						<span className="pmq-member__face">
							{member.image ? (
								// biome-ignore lint/performance/noImgElement: a small Steam avatar
								<img alt="" height={36} src={member.image} width={36} />
							) : (
								<b>{member.displayName.slice(0, 1)}</b>
							)}
						</span>
						<span className="pmq-member__name">
							{member.displayName}
							{member.you ? <small> (you)</small> : null}
							{member.leader ? <small> (leader)</small> : null}
						</span>
						<span className="pmq-member__line">{memberLine(member)}</span>
						{member.ready && !member.left ? (
							<span className="pmq-member__mark">
								<svg aria-hidden="true" viewBox="0 0 24 24">
									<path d="M5 12.6l4.6 4.6L19.2 7.4" />
								</svg>
							</span>
						) : null}
					</li>
				))}
			</ul>
			<b aria-hidden="true" className="pmq-tally">
				{rematchReadyLabel(rematch)}
			</b>
		</>
	);
}

/**
 * The end screen's squad with the lobby's ready marks: a merc who readied
 * gets the green check on their name plate, keyed as debriefLineup() keys
 * them (the Steam ID). Only for the player's latest run, while its lobby is
 * open or just formed.
 */
export function usePostMatchLineup(
	lineup: readonly LineupMerc[],
	runId: string | null
): readonly LineupMerc[] {
	const handle = usePostMatch(runId !== null);
	const latest = runId !== null && handle.state?.run?.runId === runId;
	const ready = latest ? handle.readyBySteamId : null;
	const live = handle.rematch?.state !== "closed";
	return useMemo(() => {
		if (!(ready && live)) {
			return lineup;
		}
		return lineup.map((merc) =>
			ready[merc.key] && !merc.status
				? {
						...merc,
						status: {
							label: "Ready for the next match",
							tone: "ready" as const,
						},
					}
				: merc
		);
	}, [lineup, ready, live]);
}

export function Button({
	busy,
	children,
	className,
	go,
	onClick,
	small,
	variant,
}: {
	busy: boolean;
	children: ReactNode;
	className: string;
	go?: boolean;
	onClick: () => void;
	small?: boolean;
	variant: "end" | "card";
}) {
	let look = go ? "rn-btn rn-btn--go" : "rn-btn rn-btn--red";
	if (variant === "card") {
		look = go ? "nt-btn nt-btn--go" : "nt-btn";
	} else if (small && !go) {
		look = "rn-btn rn-btn--sm";
	}
	return (
		<button
			className={`${look} ${className}`}
			data-sound="click"
			disabled={busy}
			onClick={onClick}
			type="button"
		>
			{children}
		</button>
	);
}

export function AutoToggle({ handle }: { handle: PostMatchHandle }) {
	return (
		<label className="pmq-toggle">
			<input
				aria-checked={handle.autoQueue}
				checked={handle.autoQueue}
				data-sound="click"
				disabled={handle.busy === "toggle"}
				onChange={(event) =>
					void handle.toggleAutoQueue(event.currentTarget.checked)
				}
				role="switch"
				type="checkbox"
			/>
			<span aria-hidden="true" className="pmq-toggle__track">
				<span className="pmq-toggle__knob" />
			</span>
			<span className="pmq-toggle__label">
				Auto-queue
				<span className="pmq-toggle__more"> after a run</span>
			</span>
		</label>
	);
}

/** The plate's height on the end screen, for the page around it: the
 * notification stack stands above it and the squad and report clear it. */
export function usePlateHeight(on: boolean) {
	const ref = useRef<HTMLElement | null>(null);
	useEffect(() => {
		const node = ref.current;
		if (!(on && node) || typeof ResizeObserver !== "function") {
			return;
		}
		const root = document.documentElement;
		const observer = new ResizeObserver(() => {
			root.style.setProperty("--pmq-h", `${node.offsetHeight}px`);
		});
		observer.observe(node);
		return () => {
			observer.disconnect();
			root.style.removeProperty("--pmq-h");
		};
	}, [on]);
	return ref;
}

/** The plate folds to its bar once the first screen scrolls away, so it
 * never covers the report it floats over. It never scrolls the page. */
export function useFolded(on: boolean): boolean {
	const [folded, setFolded] = useState(false);
	useEffect(() => {
		const scene = on ? document.querySelector(".db-scene") : null;
		if (!scene || typeof IntersectionObserver !== "function") {
			setFolded(false);
			return;
		}
		const observer = new IntersectionObserver(
			([entry]) => setFolded(entry ? entry.intersectionRatio < 0.35 : false),
			{ threshold: [0, 0.35, 1] }
		);
		observer.observe(scene);
		return () => observer.disconnect();
	}, [on]);
	return folded;
}

/** The card's picture when nothing counts: the next-match arrow. */
export function PlaylistMark({ tone }: { tone: PostMatchTone }) {
	return (
		<svg
			aria-hidden="true"
			className="pmq-arrow"
			data-tone={tone}
			viewBox="0 0 48 48"
		>
			<path d="M10 24h22M24 13l11 11-11 11" />
		</svg>
	);
}
