"use client";

// Opening a crate, the way Team Fortress 2 does it: the Mann Co. crate
// rattles, the padlock pops, the boards fly off in a flash of the best
// item's quality colour, and the item cards rise one by one with the quality
// stamped on and the name typed in place. Unusuals get their particle swirl.
// Every crate on the site opens through this, so they all look and sound
// the same. The styles are in styles/unbox.css.
//
// Two parts:
// - UnboxReveal: the full unbox, in a dialog over the page (this file; its
//   steps in use-unbox-steps.ts, its crate and cards in crate-art.tsx and
//   item-card.tsx).
// - UnboxMiniCrate: the same crate, small, for a slot in a loot grid (the
//   mission debrief), which opens in place (unbox-mini-crate.tsx).
//
// The items, qualities and sounds are in unbox-items.ts; every name the other
// screens use is exported from here.

import type { CSSProperties, KeyboardEvent, ReactNode } from "react";
import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

import { CrateArt } from "./crate-art";
import { ItemCard } from "./item-card";
import {
	bestOf,
	isRare,
	qualityWordOf,
	toneOf,
	type UnboxCrate,
	type UnboxItem,
} from "./unbox-items";
import { useUnboxSteps } from "./use-unbox-steps";

import "../../styles/unbox.css";

export {
	UNBOX_QUALITIES,
	type UnboxCrate,
	type UnboxItem,
	type UnboxQuality,
	type UnboxSound,
} from "./unbox-items";
export {
	MINI_SHAKE_MS,
	MINI_SHAKE_RARE_MS,
	UnboxMiniCrate,
} from "./unbox-mini-crate";

export interface UnboxRevealProps {
	/** Buttons of your own, in place of Keep and Open another. */
	actions?: ReactNode;
	/** Label of the second button; shown only with `onAgain`. */
	againLabel?: string;
	crate: UnboxCrate;
	/** Above the heading once the items are out. */
	eyebrow?: string;
	/** Keep rattling past the usual shake, while the server decides. */
	holding?: boolean;
	items: readonly UnboxItem[];
	keepLabel?: string;
	/** A line under the cards. */
	note?: ReactNode;
	/** "Open another": the parent remounts the reveal (a new `key`). */
	onAgain?: () => void;
	/** Once every card is out. */
	onDone?: () => void;
	/** Keep, Escape, or the backdrop once it is done. Closes the reveal. */
	onKeep: () => void;
	/** The heading once the items are out. */
	title?: string;
}

const FOCUSABLE =
	'button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])';

export function UnboxReveal({
	actions,
	againLabel = "Open another",
	crate,
	eyebrow,
	holding = false,
	items,
	keepLabel = "Keep",
	note,
	onAgain,
	onDone,
	onKeep,
	title = "You unboxed:",
}: UnboxRevealProps) {
	const titleId = useId();
	const { dealt, phase, skip } = useUnboxSteps(items, holding);
	const panel = useRef<HTMLDivElement>(null);
	const keep = useRef<HTMLButtonElement>(null);
	const best = bestOf(items);
	const rare = best ? isRare(best) : false;
	const flash = best ? toneOf(best) : "var(--q-unique)";
	const callbacks = useRef({ onDone, onKeep });
	callbacks.current = { onDone, onKeep };

	useEffect(() => {
		if (phase === "done") {
			callbacks.current.onDone?.();
			keep.current?.focus({ preventScroll: true });
		}
	}, [phase]);

	// A dialog: the page stays put behind it, focus stays inside it and goes
	// back where it was when it closes.
	useEffect(() => {
		const before = document.activeElement;
		const root = document.documentElement;
		const overflow = root.style.overflow;
		root.style.overflow = "hidden";
		panel.current?.focus({ preventScroll: true });
		return () => {
			root.style.overflow = overflow;
			if (before instanceof HTMLElement) {
				before.focus({ preventScroll: true });
			}
		};
	}, []);

	const done = phase === "done";
	const canSkip = !(done || holding);

	function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
		if (event.key === "Escape") {
			event.preventDefault();
			if (done) {
				callbacks.current.onKeep();
			} else {
				skip();
			}
			return;
		}
		if (event.key !== "Tab" || !panel.current) {
			return;
		}
		const stops = Array.from(
			panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)
		);
		const first = stops[0];
		const last = stops[stops.length - 1];
		if (!(first && last)) {
			event.preventDefault();
			return;
		}
		if (event.shiftKey && document.activeElement === first) {
			event.preventDefault();
			last.focus();
		} else if (
			!event.shiftKey &&
			(document.activeElement === last ||
				document.activeElement === panel.current)
		) {
			event.preventDefault();
			first.focus();
		}
	}

	const out = phase === "deal" || done;
	const many = items.length > 1;
	const heading = out ? title : crate.label;
	const kicker = out
		? (eyebrow ?? (many ? "Unlocked items" : "Unlocked item"))
		: phase === "burst"
			? "Unlocked"
			: "Unlocking";

	const dialog = (
		<div
			className="ub"
			data-many={many}
			data-phase={phase}
			data-rare={rare}
			onPointerDown={(event) => {
				if (event.target === event.currentTarget && done) {
					callbacks.current.onKeep();
				}
			}}
		>
			{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: a modal dialog takes its own keys: Escape skips or keeps, Tab stays inside */}
			<div
				aria-labelledby={titleId}
				aria-modal="true"
				className="ub-panel"
				onKeyDown={onKeyDown}
				ref={panel}
				role="dialog"
				style={{ "--quality": flash } as CSSProperties}
				tabIndex={-1}
			>
				<header className="ub-head">
					<p className="ub-head__kicker">{kicker}</p>
					<h2 id={titleId}>{heading}</h2>
					{canSkip ? (
						<button
							className="rn-btn rn-btn--sm ub-skip"
							data-sound="click"
							onClick={skip}
							type="button"
						>
							Skip
						</button>
					) : null}
				</header>

				<div className="ub-stage" data-many={many}>
					{rare && out ? (
						<span aria-hidden="true" className="ub-stage__rays" />
					) : null}
					<div className="ub-stage__crate" data-gone={out}>
						<CrateArt crate={crate} />
					</div>
					<ul
						aria-label={many ? "What was inside" : undefined}
						className="ub-cards"
						data-count={Math.min(items.length, 5)}
					>
						{items.map((item, index) => (
							<ItemCard
								dealt={index < dealt}
								index={index}
								item={item}
								key={item.key ?? `${item.name}-${index}`}
							/>
						))}
					</ul>
				</div>

				<footer className="ub-foot" data-shown={done}>
					{note ? <p className="ub-foot__note">{note}</p> : null}
					<div className="ub-foot__actions">
						{actions ?? (
							<>
								{onAgain ? (
									<button
										className="rn-btn"
										data-sound="none"
										disabled={!done}
										onClick={onAgain}
										type="button"
									>
										{againLabel}
									</button>
								) : null}
								<button
									className="rn-btn rn-btn--go"
									data-sound="item-pick"
									disabled={!done}
									onClick={() => callbacks.current.onKeep()}
									ref={keep}
									type="button"
								>
									{keepLabel}
								</button>
							</>
						)}
					</div>
				</footer>
				<p aria-live="polite" className="ub-sr">
					{done
						? `${title} ${items
								.map(
									(item) =>
										`${qualityWordOf(item)} ${item.name}${item.count && item.count > 1 ? ` x${item.count}` : ""}`
								)
								.join(", ")}`
						: ""}
				</p>
			</div>
		</div>
	);

	return typeof document === "undefined"
		? null
		: createPortal(dialog, document.body);
}
