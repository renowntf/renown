"use client";

// The bell in the header: how many notices wait unread, and the list of them
// all, newest first, with a chip per category. On a phone the list is a sheet
// from the bottom, the width of the screen.

import type { RenownNotification } from "@renown/game-data";
import {
	NOTIFICATION_CATEGORIES,
	notificationKindInfo,
} from "@renown/game-data";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { playSound } from "../sound";
import { notificationActions, useNotifications } from "../use-notifications";
import { NotificationIcon } from "./notification-cards";
import { runNotificationAction } from "./notification-center";
import {
	cardActions,
	categoryCounts,
	filterByCategory,
	isExpired,
	isRead,
	type NotificationFilter,
	timeAgo,
} from "./notification-view";

import "../../styles/notifications.css";
import "../../styles/notifications-list.css";

function BellIcon() {
	return (
		<svg aria-hidden="true" viewBox="0 0 24 24">
			<path d="M12 3.2c-3.3 0-5.6 2.5-5.6 5.8v3.6L4.6 16v1.4h14.8V16l-1.8-3.4V9c0-3.3-2.3-5.8-5.6-5.8z" />
			<path d="M9.6 18.6a2.4 2.4 0 0 0 4.8 0z" />
		</svg>
	);
}

function Row({
	item,
	now,
	read,
	run,
}: {
	item: RenownNotification;
	now: number;
	read: boolean;
	run: (
		item: RenownNotification,
		action: Parameters<typeof runNotificationAction>[1]
	) => void;
}) {
	const { actionable } = notificationKindInfo(item.kind);
	const actions =
		actionable && !isExpired(item, now)
			? cardActions(item).filter((a) => a.id !== "view")
			: [];
	return (
		<li
			className="nt-row"
			data-kind={item.kind}
			data-read={read ? "true" : undefined}
		>
			<button
				className="nt-row__open"
				data-sound="click"
				onClick={() => run(item, "open")}
				type="button"
			>
				<NotificationIcon item={item} />
				<span className="nt-row__text">
					<b>{item.title}</b>
					{item.body ? <span>{item.body}</span> : null}
					<small>{timeAgo(item.createdAt, now)}</small>
				</span>
				{read ? null : (
					<i aria-label="Unread" className="nt-row__dot" role="img" />
				)}
			</button>
			{actions.length > 0 ? (
				<div className="nt-row__actions">
					{actions.map((action) => (
						<button
							className={`nt-btn ${action.id === "accept" ? "nt-btn--go" : ""}`}
							data-sound="click"
							key={action.id}
							onClick={() => run(item, action.id)}
							type="button"
						>
							{action.label}
						</button>
					))}
				</div>
			) : null}
			<button
				aria-label={`Dismiss: ${item.title}`}
				className="nt-row__dismiss"
				data-sound="panel-close"
				onClick={() => notificationActions.dismiss([item.id])}
				title="Dismiss"
				type="button"
			>
				<svg aria-hidden="true" viewBox="0 0 16 16">
					<path d="M4 4l8 8M12 4l-8 8" />
				</svg>
			</button>
		</li>
	);
}

export function NotificationBell() {
	const router = useRouter();
	const view = useNotifications();
	const [filter, setFilter] = useState<NotificationFilter>("all");
	const [now, setNow] = useState(() => Date.now());
	const root = useRef<HTMLDivElement>(null);
	const open = view.listOpen;

	function close() {
		notificationActions.setListOpen(false);
		playSound("panel-close");
	}

	// Escape or a click elsewhere closes the list.
	// biome-ignore lint/correctness/useExhaustiveDependencies: close is stable enough
	useEffect(() => {
		if (!open) {
			return;
		}
		setNow(Date.now());
		const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
		const onPointer = (event: PointerEvent) => {
			if (root.current && !root.current.contains(event.target as Node)) {
				close();
			}
		};
		document.addEventListener("keydown", onKey);
		document.addEventListener("pointerdown", onPointer);
		return () => {
			document.removeEventListener("keydown", onKey);
			document.removeEventListener("pointerdown", onPointer);
		};
	}, [open]);

	if (view.status === "off" || view.status === "guest") {
		return null;
	}
	const counts = categoryCounts(view.items);
	// A chip whose last notice went falls back to All.
	const active: NotificationFilter =
		filter === "all" || counts[filter] ? filter : "all";
	const shown = filterByCategory(view.items, active);
	const run = (
		item: RenownNotification,
		action: Parameters<typeof runNotificationAction>[1]
	) => {
		if (action === "open") {
			close();
		}
		runNotificationAction(item, action, (path) => router.push(path as Route));
	};
	return (
		<div className="nt-bell" ref={root}>
			<button
				aria-expanded={open}
				aria-haspopup="dialog"
				aria-label={
					view.unread > 0
						? `Notifications, ${view.unread} unread`
						: "Notifications"
				}
				className="nt-bell__button"
				data-sound="none"
				data-testid="notification-bell"
				onClick={() => {
					notificationActions.setListOpen(!open);
					playSound(open ? "panel-close" : "panel-open");
				}}
				title="Notifications"
				type="button"
			>
				<BellIcon />
				{view.unread > 0 ? (
					<span className="rn-count nt-bell__count">
						{view.unread > 99 ? "99+" : view.unread}
					</span>
				) : null}
			</button>
			{open ? (
				<>
					<button
						aria-label="Close notifications"
						className="nt-sheet__scrim"
						onClick={close}
						type="button"
					/>
					<div aria-label="Notifications" className="nt-sheet" role="dialog">
						<header className="nt-sheet__head">
							<h2>Notifications</h2>
							<button
								className="nt-sheet__all"
								disabled={view.unread === 0}
								onClick={() => notificationActions.markAllRead()}
								type="button"
							>
								Mark all read
							</button>
							<button
								aria-label="Close"
								className="nt-sheet__close"
								onClick={close}
								type="button"
							>
								<svg aria-hidden="true" viewBox="0 0 16 16">
									<path d="M4 4l8 8M12 4l-8 8" />
								</svg>
							</button>
						</header>
						{/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of chips */}
						<div aria-label="Show" className="nt-chips" role="group">
							<button
								aria-pressed={active === "all"}
								data-sound="tab"
								onClick={() => setFilter("all")}
								type="button"
							>
								All <small>{view.items.length}</small>
							</button>
							{NOTIFICATION_CATEGORIES.filter(
								(category) => counts[category.id]
							).map((category) => (
								<button
									aria-pressed={active === category.id}
									data-sound="tab"
									key={category.id}
									onClick={() => setFilter(category.id)}
									type="button"
								>
									{category.label} <small>{counts[category.id]}</small>
								</button>
							))}
						</div>
						{shown.length > 0 ? (
							<ol className="nt-list">
								{shown.map((item) => (
									<Row
										item={item}
										key={item.id}
										now={now}
										read={isRead(item, view.ledger)}
										run={run}
									/>
								))}
							</ol>
						) : (
							<p className="nt-empty">
								<b>Nothing here, maggot!</b>
								<span>
									No offers, no invites, no medals. Get out there and earn some.
								</span>
							</p>
						)}
					</div>
				</>
			) : null}
		</div>
	);
}
