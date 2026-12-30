"use client";

// What the bell's list shows under its chips: the notices, or why there are
// none: they are on their way, they could not be read, or there is nothing.

import type { RenownNotification } from "@renown/game-data";
import { notificationKindInfo } from "@renown/game-data";

import type { NotificationsView } from "../use-notifications";
import { NotificationIcon } from "./notification-cards";
import type { runNotificationAction } from "./notification-center";
import { cardActions, isExpired, isRead, timeAgo } from "./notification-view";

type Run = (
	item: RenownNotification,
	action: Parameters<typeof runNotificationAction>[1]
) => void;

function Row({
	item,
	now,
	onDismiss,
	read,
	run,
}: {
	item: RenownNotification;
	now: number;
	onDismiss: (id: string) => void;
	read: boolean;
	run: Run;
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
				onClick={() => onDismiss(item.id)}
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

export function NotificationList({
	items,
	onDismiss,
	onRetry,
	run,
	view,
}: {
	/** The notices of the chosen chip. */
	items: readonly RenownNotification[];
	onDismiss: (id: string) => void;
	onRetry: () => void;
	run: Run;
	view: Pick<NotificationsView, "ledger" | "now" | "status">;
}) {
	const { ledger, now, status } = view;
	const empty = items.length === 0;
	return (
		<>
			{status === "error" ? (
				<div className="nt-empty" role="alert">
					<b>Could not load your notifications</b>
					<span>Check your connection, then try again.</span>
					<button
						className="nt-btn"
						data-sound="click"
						onClick={onRetry}
						type="button"
					>
						Try again
					</button>
				</div>
			) : null}
			{empty && status === "loading" ? (
				<p className="nt-empty" role="status">
					<span>Loading your notifications</span>
				</p>
			) : null}
			{empty && (status === "ready" || status === "closed") ? (
				<p className="nt-empty">
					<b>Nothing here, maggot!</b>
					<span>
						No offers, no invites, no medals. Get out there and earn some.
					</span>
				</p>
			) : null}
			{empty ? null : (
				<ol className="nt-list">
					{items.map((item) => (
						<Row
							item={item}
							key={item.id}
							now={now}
							onDismiss={onDismiss}
							read={isRead(item, ledger)}
							run={run}
						/>
					))}
				</ol>
			)}
		</>
	);
}
