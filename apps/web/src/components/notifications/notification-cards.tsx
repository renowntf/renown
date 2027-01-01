"use client";

// The TF2 main-menu notification, on the site: a small rounded brown plate
// slides in at the bottom right with its picture, heading, text and buttons.
// One at a time on every size (#319): notification-view.ts `frontCard` picks
// it, and "3 more" above it opens the bell's list. Sticky kinds (an invite, a
// ready match) stay until answered; news slides away after 8 seconds, held
// while hovered, and takes the news behind it along: the bell keeps it all.
// News also waits while a toast is up, so the two never pile up.

import type {
	NotificationActionId,
	RenownNotification,
} from "@renown/game-data";
import { notificationKindInfo } from "@renown/game-data";
import {
	type CSSProperties,
	type ReactNode,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import { ServerPing } from "../portal/region-ping";
import { siteNow } from "../site-clock";
import { playSound } from "../sound";
import { notificationActions, useNotifications } from "../use-notifications";
import { type LeadSlot, LeadSlotContext } from "./lead-slot";
import {
	CARD_SHOW_MS,
	cardActions,
	frontCard,
	fuseTime,
	type LeadState,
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

/** Seconds left until `expiresAt` (the API's time), ticking once a second. */
export function useSecondsLeft(expiresAt: string | null): number | null {
	const end = expiresAt ? Date.parse(expiresAt) : Number.NaN;
	const [now, setNow] = useState(siteNow);
	useEffect(() => {
		if (!Number.isFinite(end)) {
			return;
		}
		setNow(siteNow());
		const timer = window.setInterval(() => setNow(siteNow()), 1000);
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
					aria-label={`${fuseTime(secondsLeft)} left`}
				>
					<i>{fuseTime(secondsLeft)}</i>
				</span>
			) : null}
		</>
	);
}

function Card({
	cardKey,
	item,
	onAction,
	waits,
}: {
	/** This card, whichever copy of its notice it shows. */
	cardKey: string;
	item: RenownNotification;
	onAction: NotificationActionHandler;
	/** Unseen behind a toast: its clock does not run. */
	waits: boolean;
}) {
	const { sticky } = notificationKindInfo(item.kind);
	const [leaving, setLeaving] = useState(false);
	const [held, setHeld] = useState(false);
	const left = useRef(CARD_SHOW_MS);
	const secondsLeft = useSecondsLeft(item.expiresAt);
	// The API's copy of an invite brings its end, the site's own has none.
	const fuseMs = useMemo(
		() =>
			item.expiresAt
				? Math.max(1000, Date.parse(item.expiresAt) - siteNow())
				: 0,
		[item.expiresAt]
	);
	// The API's copy can take over while the card slides away.
	const shown = useRef(item.id);
	shown.current = item.id;

	function leave(after?: () => void) {
		setLeaving(true);
		window.setTimeout(() => {
			if (sticky) {
				notificationActions.closeCard(shown.current);
			} else {
				notificationActions.putNewsAway();
			}
			after?.();
		}, LEAVE_MS);
	}

	useEffect(() => {
		if (!sounded.has(cardKey)) {
			sounded.add(cardKey);
			// A found match rings in a hidden tab too: the merc waits elsewhere.
			playSound(notificationSound(item.kind), {
				background: item.kind === "queue_ready",
			});
		}
	}, [cardKey, item.kind]);

	// Not sticky: slides away after a while, the clock held while hovered.
	// biome-ignore lint/correctness/useExhaustiveDependencies: leave is stable enough
	useEffect(() => {
		if (sticky || held || leaving || waits) {
			return;
		}
		const started = Date.now();
		const timer = window.setTimeout(() => leave(), left.current);
		return () => {
			window.clearTimeout(timer);
			left.current -= Date.now() - started;
		};
	}, [sticky, held, leaving, waits]);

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
	 * The next match's card (post-match-queue.tsx), an `<li>`. It counts as
	 * the one card: through its slot (lead-slot.ts) it says when it has
	 * something to show, and hears whether it is its turn.
	 */
	lead?: ReactNode;
	onAction: NotificationActionHandler;
}) {
	const { cardKeys, cards, listOpen } = useNotifications();
	const lift = useSonnerLift();
	const [leadState, setLeadState] = useState<LeadState>(null);
	const { item, waiting } = frontCard(cards, leadState);
	const leadWaits = item !== null;
	const slot = useMemo<LeadSlot>(
		() => ({ tell: setLeadState, waits: leadWaits }),
		[leadWaits]
	);
	if (!(item || lead)) {
		return null;
	}
	const cardKey = item ? (cardKeys[item.id] ?? item.id) : "";
	const urgent = item
		? notificationKindInfo(item.kind).sticky
		: leadState === "clock";
	const behindToast = lift > 0 && !urgent;
	return (
		<section
			aria-label="New notifications"
			className="nt-stack"
			data-urgent={urgent ? "true" : undefined}
			data-waits={behindToast ? "true" : undefined}
			style={{ "--nt-lift": `${lift}px` } as CSSProperties}
		>
			{waiting > 0 && !listOpen ? (
				<button
					aria-label={`${waiting} more: open the notifications`}
					className="nt-stack__more"
					data-sound="panel-open"
					onClick={() => notificationActions.setListOpen(true)}
					type="button"
				>
					{waiting} more
				</button>
			) : null}
			<ol aria-live="polite">
				<LeadSlotContext value={slot}>{lead}</LeadSlotContext>
				{item ? (
					<Card
						cardKey={cardKey}
						item={item}
						key={cardKey}
						onAction={onAction}
						waits={behindToast}
					/>
				) : null}
			</ol>
		</section>
	);
}
