"use client";

// Live announcements from the admins, as strips: blue for news, gold for an
// event, red for a warning, hazard tape for maintenance. Each can be put
// away; that is sent as a dismiss, so it stays away.
// Under a screen's title one strip shows at a time, the most pressing first
// (announcement-queue.ts), and a stepper at its end goes to the next. The
// Titan.TF strip (titan-promo.tsx) is last in line: it shows there only when
// no announcement is left. Which strip is on show is marked here; hiding the
// rest is the stylesheet's work, so the lobby's Today list, which is not that
// place, still shows them all as cards.

import type { Announcement, AnnouncementSeverity } from "@renown/game-data";
import { ANNOUNCEMENT_ID_PREFIX } from "@renown/game-data";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { type Ref, useEffect, useRef, useState } from "react";

import type { NotificationsView } from "../use-notifications";
import { notificationActions, useNotifications } from "../use-notifications";
import {
	afterClosing,
	announcementQueue,
	nextInQueue,
	queuePlace,
} from "./announcement-queue";
import { followLink } from "./notification-center";
import { TitanPromoStrip, useTitanPromo } from "./titan-promo";

import "../../styles/notifications.css";
import "../../styles/notifications-list.css";
import "../../styles/notifications-queue.css";

export const SEVERITY_LABELS: Readonly<Record<AnnouncementSeverity, string>> = {
	event: "Event",
	info: "News",
	maintenance: "Maintenance",
	warning: "Warning",
};

type AnnouncementId = NotificationsView["announcements"][number]["id"];

/** The stepper at a strip's end: its place in the queue, and the way on. */
function StripPager({
	at,
	count,
	onNext,
	pagerRef,
}: {
	/** The strip's place, from 0. */
	at: number;
	count: number;
	onNext?: () => void;
	pagerRef?: Ref<HTMLButtonElement>;
}) {
	const where = `${at + 1} of ${count}`;
	const next =
		at + 1 === count ? "Back to the first notice" : "Show the next notice";
	return (
		<button
			aria-label={`Notice ${where}. ${next}`}
			className="nt-banner__pager"
			data-sound="tab"
			data-testid="announcement-next"
			onClick={onNext}
			ref={pagerRef}
			title={next}
			type="button"
		>
			<span>{where}</span>
			<svg aria-hidden="true" viewBox="0 0 16 16">
				<path d="M6 3l5 5-5 5" />
			</svg>
		</button>
	);
}

/**
 * One strip. The admin page shows it as a preview, without the buttons' work.
 * Where one strip shows at a time, `current` marks the one on show and
 * `place` gives it the stepper.
 */
export function AnnouncementStrip({
	announcement,
	current = false,
	onDismiss,
	onNext,
	onOpen,
	pagerRef,
	place,
}: {
	announcement: Pick<Announcement, "body" | "link" | "severity" | "title">;
	current?: boolean;
	onDismiss?: () => void;
	/** Steps to the next waiting strip. */
	onNext?: () => void;
	onOpen?: () => void;
	pagerRef?: Ref<HTMLButtonElement>;
	/** Where it stands among the waiting strips, from 0, when several wait. */
	place?: { at: number; count: number };
}) {
	// A phone shows the title on one row; the arrow opens the rest
	// (notifications-queue.css). Wider screens always show it all.
	const [open, setOpen] = useState(false);
	return (
		<div
			className="nt-banner__strip"
			data-current={current ? "true" : undefined}
			data-open={open ? "true" : undefined}
			data-severity={announcement.severity}
		>
			<span className="nt-banner__tag">
				{SEVERITY_LABELS[announcement.severity]}
			</span>
			<p className="nt-banner__text">
				<b>{announcement.title}</b>
				{announcement.body ? <span>{announcement.body}</span> : null}
			</p>
			{announcement.link ? (
				<button
					className="nt-btn"
					data-sound="click"
					onClick={onOpen}
					type="button"
				>
					Read more
				</button>
			) : null}
			{place ? (
				<StripPager
					at={place.at}
					count={place.count}
					onNext={onNext}
					pagerRef={pagerRef}
				/>
			) : null}
			<button
				aria-expanded={open}
				aria-label={`Whole notice: ${announcement.title}`}
				className="nt-banner__more"
				data-sound="tab"
				data-testid="announcement-more"
				onClick={() => setOpen(!open)}
				type="button"
			>
				<svg aria-hidden="true" viewBox="0 0 16 16">
					<path d="M3 6l5 5 5-5" />
				</svg>
			</button>
			<button
				aria-label={`Dismiss: ${announcement.title}`}
				className="nt-banner__close"
				data-sound="panel-close"
				onClick={onDismiss}
				title="Dismiss"
				type="button"
			>
				<svg aria-hidden="true" viewBox="0 0 16 16">
					<path d="M4 4l8 8M12 4l-8 8" />
				</svg>
			</button>
		</div>
	);
}

export function AnnouncementBanner() {
	const router = useRouter();
	const { announcements } = useNotifications();
	const titan = useTitanPromo();
	// The strip the player stepped to. Null is the front of the queue.
	const [shownId, setShownId] = useState<AnnouncementId | null>(null);
	const pager = useRef<HTMLButtonElement>(null);
	const stepped = useRef(false);
	// Stepping hides the strip that held the pressed button, so the keyboard
	// would lose its place: hand it to the same button on the strip now shown.
	useEffect(() => {
		if (stepped.current) {
			stepped.current = false;
			pager.current?.focus();
		}
	});
	if (announcements.length === 0 && !titan.open) {
		return null;
	}
	const queue = announcementQueue(announcements);
	const shown = queuePlace(queue, shownId);
	return (
		<section
			aria-label="Announcements"
			className="nt-banner"
			data-testid="announcements"
		>
			{announcements.map((announcement) => {
				const id = `${ANNOUNCEMENT_ID_PREFIX}${announcement.id}`;
				const at = queue.indexOf(announcement);
				const current = at === shown;
				return (
					<AnnouncementStrip
						announcement={announcement}
						current={current}
						key={announcement.id}
						onDismiss={() => {
							// Closing the strip on show brings up the one after it.
							if (current) {
								setShownId(afterClosing(queue, at));
							}
							notificationActions.dismiss([id]);
						}}
						onNext={() => {
							stepped.current = true;
							setShownId(nextInQueue(queue, at));
						}}
						onOpen={() => {
							notificationActions.markRead([id]);
							followLink(announcement.link, (path) =>
								router.push(path as Route)
							);
						}}
						pagerRef={current ? pager : undefined}
						place={queue.length > 1 ? { at, count: queue.length } : undefined}
					/>
				);
			})}
			{titan.open ? (
				<TitanPromoStrip
					current={announcements.length === 0}
					onDismiss={titan.close}
				/>
			) : null}
		</section>
	);
}
