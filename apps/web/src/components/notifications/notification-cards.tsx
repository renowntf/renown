"use client";

// The TF2 main-menu notification, on the site: a small rounded brown plate
// slides in at the bottom right with its picture, heading, text and buttons.
// Three at most (one on a phone or tablet, where three would bury the
// screen); the rest wait. Sticky kinds (an invite, a ready match) stay
// until answered; the others slide away after 8 seconds, held while hovered.

import type {
	NotificationActionId,
	RenownNotification,
} from "@renown/game-data";
import { notificationKindInfo } from "@renown/game-data";
import {
	type CSSProperties,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";

import { ServerPing } from "../portal/region-ping";
import { playSound } from "../sound";
import { notificationActions, useNotifications } from "../use-notifications";
import {
	CARD_SHOW_MS,
	CARDS_SHOWN,
	cardActions,
	notificationIcon,
	notificationSound,
} from "./notification-view";

import "../../styles/notifications.css";

export type NotificationActionHandler = (
	item: RenownNotification,
	action: NotificationActionId | "open"
) => void;

/** How long the slide-out takes, in step with the CSS. */
const LEAVE_MS = 260;
/** Cards that made their sound, so a remount does not play it again. */
const sounded = new Set<string>();

/** Seconds left until `expiresAt`, ticking once a second. */
export function useSecondsLeft(expiresAt: string | null): number | null {
	const end = expiresAt ? Date.parse(expiresAt) : Number.NaN;
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		if (!Number.isFinite(end)) {
			return;
		}
		const timer = window.setInterval(() => setNow(Date.now()), 1000);
		return () => window.clearInterval(timer);
	}, [end]);
	return Number.isFinite(end)
		? Math.max(0, Math.ceil((end - now) / 1000))
		: null;
}

export function NotificationIcon({ item }: { item: RenownNotification }) {
	return (
		<span className="nt-icon" data-kind={item.kind}>
			{/* biome-ignore lint/performance/noImgElement: a small icon or a Steam avatar */}
			<img alt="" height={56} src={notificationIcon(item)} width={56} />
		</span>
	);
}

/** One card's face, without the stack's timers: the admin preview uses it. */
export function NotificationCardFace({
	item,
	onAction,
	secondsLeft = null,
}: {
	item: RenownNotification;
	onAction?: NotificationActionHandler;
	secondsLeft?: number | null;
}) {
	const actions = cardActions(item);
	const info = notificationKindInfo(item.kind);
	return (
		<>
			<NotificationIcon item={item} />
			<div className="nt-card__body">
				<b className="nt-card__title">{item.title}</b>
				{item.body ? <p className="nt-card__text">{item.body}</p> : null}
				{item.kind === "queue_ready" && item.data.location ? (
					<ServerPing
						className="nt-card__ping"
						location={item.data.location}
						pingUrl={item.data.pingUrl}
					/>
				) : null}
				{actions.length > 0 ? (
					<div className="nt-card__actions">
						{actions.map((action) => (
							<button
								className={`nt-btn ${action.id === "accept" ? "nt-btn--go" : ""}`}
								data-sound="click"
								key={action.id}
								onClick={() => onAction?.(item, action.id)}
								type="button"
							>
								{action.label}
							</button>
						))}
					</div>
				) : null}
			</div>
			{secondsLeft !== null && info.sticky ? (
				<span
					className="nt-card__fuse"
					role="img"
					aria-label={`${secondsLeft} seconds left`}
				>
					<i>{secondsLeft}s</i>
				</span>
			) : null}
		</>
	);
}

function Card({
	item,
	onAction,
}: {
	item: RenownNotification;
	onAction: NotificationActionHandler;
}) {
	const { sticky } = notificationKindInfo(item.kind);
	const [leaving, setLeaving] = useState(false);
	const [held, setHeld] = useState(false);
	const left = useRef(CARD_SHOW_MS);
	const secondsLeft = useSecondsLeft(item.expiresAt);
	const [fuseMs] = useState(() =>
		item.expiresAt ? Math.max(1000, Date.parse(item.expiresAt) - Date.now()) : 0
	);

	function leave(after?: () => void) {
		setLeaving(true);
		window.setTimeout(() => {
			notificationActions.closeCard(item.id);
			after?.();
		}, LEAVE_MS);
	}

	useEffect(() => {
		if (!sounded.has(item.id)) {
			sounded.add(item.id);
			// A found match rings in a hidden tab too: the merc waits elsewhere.
			playSound(notificationSound(item.kind), {
				background: item.kind === "queue_ready",
			});
		}
	}, [item.id, item.kind]);

	// Not sticky: slides away after a while, the clock held while hovered.
	// biome-ignore lint/correctness/useExhaustiveDependencies: leave is stable enough
	useEffect(() => {
		if (sticky || held || leaving) {
			return;
		}
		const started = Date.now();
		const timer = window.setTimeout(() => leave(), left.current);
		return () => {
			window.clearTimeout(timer);
			left.current -= Date.now() - started;
		};
	}, [sticky, held, leaving]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: leave is stable enough
	useEffect(() => {
		if (secondsLeft === 0 && !leaving) {
			leave();
		}
	}, [secondsLeft, leaving]);

	return (
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: hover and focus only hold the card's fuse; nothing is activated
		<li
			className="nt-card"
			data-category={notificationKindInfo(item.kind).category}
			data-kind={item.kind}
			data-leaving={leaving ? "true" : undefined}
			data-testid="notification-card"
			onBlur={() => setHeld(false)}
			onFocus={() => setHeld(true)}
			onMouseEnter={() => setHeld(true)}
			onMouseLeave={() => setHeld(false)}
			style={
				fuseMs > 0
					? ({ "--nt-fuse": `${fuseMs}ms` } as CSSProperties)
					: undefined
			}
		>
			{item.link ? (
				<button
					aria-label={`Open: ${item.title}`}
					className="nt-card__open"
					onClick={() => leave(() => onAction(item, "open"))}
					type="button"
				/>
			) : null}
			<NotificationCardFace
				item={item}
				onAction={(target, action) => leave(() => onAction(target, action))}
				secondsLeft={secondsLeft}
			/>
			<button
				aria-label="Close"
				className="nt-card__close"
				data-sound="panel-close"
				onClick={() => leave()}
				type="button"
			>
				<svg aria-hidden="true" viewBox="0 0 16 16">
					<path d="M4 4l8 8M12 4l-8 8" />
				</svg>
			</button>
		</li>
	);
}

/** A phone or tablet, where the lobby is one column: the stack shows one
 * card there, or it would cover Find a game. */
const PHONE = "(max-width: 1180px)";

function usePhone(): boolean {
	const [phone, setPhone] = useState(false);
	useEffect(() => {
		if (typeof window.matchMedia !== "function") {
			return;
		}
		const query = window.matchMedia(PHONE);
		const update = () => setPhone(query.matches);
		update();
		query.addEventListener("change", update);
		return () => query.removeEventListener("change", update);
	}, []);
	return phone;
}

/** How far the stack rises to clear sonner's toasts, when there are any. */
function useSonnerLift(): number {
	const [lift, setLift] = useState(0);
	useEffect(() => {
		function measure() {
			const toasts = document.querySelectorAll("[data-sonner-toast]");
			let top = window.innerHeight;
			for (const toast of toasts) {
				top = Math.min(top, toast.getBoundingClientRect().top);
			}
			setLift(toasts.length > 0 ? Math.max(0, window.innerHeight - top) : 0);
		}
		let settle: number | undefined;
		const observer = new MutationObserver(() => {
			measure();
			// Toasts slide in: measure again once they stand still.
			window.clearTimeout(settle);
			settle = window.setTimeout(measure, 450);
		});
		// Sonner's region is always there; its toasts come and go inside it.
		const region =
			document.querySelector("section[aria-label^='Notifications']") ??
			document.body;
		observer.observe(region, { childList: true, subtree: true });
		measure();
		return () => {
			observer.disconnect();
			window.clearTimeout(settle);
		};
	}, []);
	return lift;
}

export function NotificationCards({
	lead,
	onAction,
}: {
	/**
	 * A card of its own kept first in the stack (the post-match card,
	 * post-match-queue.tsx): an `<li>`, or nothing while it has nothing to say.
	 */
	lead?: ReactNode;
	onAction: NotificationActionHandler;
}) {
	const { cards } = useNotifications();
	const lift = useSonnerLift();
	const phone = usePhone();
	const shown = cards.slice(0, phone ? 1 : CARDS_SHOWN);
	const waiting = cards.length - shown.length;
	if (shown.length === 0 && !lead) {
		return null;
	}
	return (
		<section
			aria-label="New notifications"
			className="nt-stack"
			style={{ "--nt-lift": `${lift}px` } as CSSProperties}
		>
			{waiting > 0 ? (
				<p className="nt-stack__more">{waiting} more waiting</p>
			) : null}
			<ol aria-live="polite">
				{lead}
				{shown.map((item) => (
					<Card item={item} key={item.id} onAction={onAction} />
				))}
			</ol>
		</section>
	);
}
