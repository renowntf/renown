"use client";

// The bell in the header: how many notices wait unread, and the list of them
// all, newest first, with a chip per category. On a wide screen the list is
// a panel under the bell; on a phone it is the site's bottom drawer (the
// shared Credenza picks, and closes either one).

import type { RenownNotification } from "@renown/game-data";
import { NOTIFICATION_CATEGORIES } from "@renown/game-data";
import {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaTitle,
	useCredenzaPhone,
} from "@renown/ui/components/credenza";
import { leavingPage } from "@renown/ui/lib/drawer-stack";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { playSound } from "../sound";
import { useTabSlide } from "../tab-slide";
import { notificationActions, useNotifications } from "../use-notifications";
import { runNotificationAction } from "./notification-center";
import { NotificationList } from "./notification-list";
import {
	categoryCounts,
	filterByCategory,
	type NotificationFilter,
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

export function NotificationBell() {
	const router = useRouter();
	const view = useNotifications();
	const [filter, setFilter] = useState<NotificationFilter>("all");
	const root = useRef<HTMLDivElement>(null);
	const bell = useRef<HTMLButtonElement>(null);
	const phone = useCredenzaPhone();
	const open = view.listOpen;

	// The wide panel takes the focus while it is open. When it closes with the
	// focus still inside, the bell gets it back; a press elsewhere keeps its
	// own. The phone's drawer does both by itself.
	useEffect(() => {
		if (phone || !open) {
			return;
		}
		root.current?.querySelector<HTMLElement>(".nt-sheet")?.focus();
		return () => {
			if (document.activeElement === document.body) {
				bell.current?.focus();
			}
		};
	}, [phone, open]);

	// The button, Escape, a press elsewhere, the Close button and a swipe
	// down on a phone all come through here (the Credenza tells us).
	function setOpen(next: boolean) {
		if (next === open) {
			return;
		}
		notificationActions.setListOpen(next);
		playSound(next ? "panel-open" : "panel-close");
	}

	const counts = categoryCounts(view.items);
	// A chip whose last notice went falls back to All.
	const active: NotificationFilter =
		filter === "all" || counts[filter] ? filter : "all";
	const categories = NOTIFICATION_CATEGORIES.filter(
		(category) => counts[category.id]
	);
	const slide = useTabSlide<NotificationFilter>({
		ids: ["all", ...categories.map((category) => category.id)],
		onPick: setFilter,
		value: active,
	});
	if (view.status === "off" || view.status === "guest") {
		return null;
	}
	const run = (
		item: RenownNotification,
		action: Parameters<typeof runNotificationAction>[1]
	) => {
		if (action === "open") {
			setOpen(false);
		}
		runNotificationAction(item, action, (path) => {
			// On a phone the list is a drawer that closes for the page.
			leavingPage();
			router.push(path as Route);
		});
	};
	const listOf = (id: NotificationFilter) => (
		<NotificationList
			items={filterByCategory(view.items, id)}
			onDismiss={(notice) => notificationActions.dismiss([notice])}
			onRetry={notificationActions.retry}
			run={run}
			view={view}
		/>
	);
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
				onClick={() => setOpen(!open)}
				ref={bell}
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
			<Credenza
				anchor={root}
				desktop="panel"
				onOpenChange={setOpen}
				open={open}
			>
				<CredenzaContent
					className="nt-sheet"
					header={
						<>
							<header className="nt-sheet__head">
								<CredenzaTitle>Notifications</CredenzaTitle>
								<button
									className="nt-sheet__all"
									disabled={view.unread === 0}
									onClick={() => notificationActions.markAllRead()}
									type="button"
								>
									Mark all read
								</button>
								<CredenzaClose
									aria-label="Close"
									className="nt-sheet__close"
									data-sound="none"
								>
									<svg aria-hidden="true" viewBox="0 0 16 16">
										<path d="M4 4l8 8M12 4l-8 8" />
									</svg>
								</CredenzaClose>
							</header>
							{/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of chips */}
							<div
								aria-label="Show"
								className="nt-chips"
								data-tab-row=""
								ref={slide.row}
								role="group"
							>
								<button
									aria-pressed={slide.open === "all"}
									data-sound="tab"
									onClick={() => setFilter("all")}
									type="button"
								>
									All <small>{view.items.length}</small>
								</button>
								{categories.map((category) => (
									<button
										aria-pressed={slide.open === category.id}
										data-sound="tab"
										key={category.id}
										onClick={() => setFilter(category.id)}
										type="button"
									>
										{category.label} <small>{counts[category.id]}</small>
									</button>
								))}
							</div>
						</>
					}
					panelProps={{
						"aria-label": "Notifications",
						role: "dialog",
						tabIndex: -1,
					}}
				>
					{phone
						? slide.shown.map((id) => (
								<div key={id} {...slide.pane(id)}>
									{listOf(id)}
								</div>
							))
						: listOf(active)}
				</CredenzaContent>
			</Credenza>
		</div>
	);
}
