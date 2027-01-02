"use client";

// Everything else about the community fight, opened on demand: the buttons at
// the foot of the page, and the one sheet with a tab each (fight-rows.ts). On
// a wide screen the sheet is a panel down the right side of a dimmed page; on
// a phone it is the site's bottom drawer, with the tabs fixed over the rows.
// The open tab is in the address (use-fight-place.ts).

import {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaTitle,
	useCredenzaPhone,
} from "@renown/ui/components/credenza";
import { useEffect, useRef, useState } from "react";

import { useTimeZone } from "@/lib/time-zone/store";
import { ClassMark } from "../class-mark";
import { classPicture } from "../class-mark-rules";
import { useHoldTab } from "../hold-tab";
import { useTabSlide } from "../tab-slide";
import { MORE_TABS, type MoreTab } from "./fight-place";
import { type FightRow, MORE_ICON, MORE_LABEL, moreRows } from "./fight-rows";
import type { CommunityGoalEntry } from "./use-community-goals";

const TITLE = "More about this fight";

function RowMark({ row }: { row: FightRow }) {
	if (row.classId && classPicture(row.classId, 44)) {
		return <ClassMark classId={row.classId} named size={44} />;
	}
	if (row.icon) {
		return (
			// biome-ignore lint/performance/noImgElement: local icon
			<img alt="" height={44} loading="lazy" src={row.icon} width={44} />
		);
	}
	return <span className="cf-num">{row.num}</span>;
}

function Rows({ rows }: { rows: readonly FightRow[] }) {
	return (
		<ul className="cf-rows">
			{rows.map((row) => (
				<li className={row.mine ? "is-mine" : undefined} key={row.id}>
					<RowMark row={row} />
					<span>
						{row.title}
						{row.small ? <small>{row.small}</small> : null}
					</span>
					<b className={row.tone ? `is-${row.tone}` : undefined}>{row.value}</b>
				</li>
			))}
		</ul>
	);
}

function Sheet({
	onOpen,
	open,
	rows,
	tab,
	tabs,
}: {
	onOpen: (tab: MoreTab | null) => void;
	open: boolean;
	rows: ReturnType<typeof moreRows>;
	/** The tab on show; it stays while the sheet closes. */
	tab: MoreTab;
	tabs: readonly MoreTab[];
}) {
	const phone = useCredenzaPhone();
	const veil = useRef<HTMLDivElement>(null);
	const slide = useTabSlide({ ids: tabs, onPick: onOpen, value: tab });
	// The panel takes the focus while it is open, keeps Tab in it and hands
	// the focus back to what had it. The phone's drawer does all three by
	// itself.
	useHoldTab(veil, open && !phone);
	useEffect(() => {
		if (phone || !open) {
			return;
		}
		const before = document.activeElement;
		veil.current
			?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
			?.focus();
		return () => {
			if (before instanceof HTMLElement && before.isConnected) {
				before.focus();
			}
		};
	}, [phone, open]);
	const content = (
		<CredenzaContent
			className="cf-sheet"
			header={
				<div className="cf-sheet__head">
					<CredenzaTitle className="sr-only">{TITLE}</CredenzaTitle>
					<div
						aria-label={TITLE}
						className="cf-sheet__tabs"
						ref={slide.row}
						role="tablist"
					>
						{tabs.map((item) => (
							<button
								aria-selected={item === slide.open}
								data-sound="item-paper"
								key={item}
								onClick={() => onOpen(item)}
								role="tab"
								type="button"
							>
								{MORE_LABEL[item]}
							</button>
						))}
					</div>
					<CredenzaClose
						aria-label="Close"
						className={phone ? "sr-only" : "cf-sheet__close"}
					>
						<svg aria-hidden="true" viewBox="0 0 16 16">
							<path d="M4 4l8 8M12 4l-8 8" />
						</svg>
					</CredenzaClose>
				</div>
			}
			panelProps={{ "aria-label": TITLE, "aria-modal": true, role: "dialog" }}
		>
			{slide.shown.map((item) => (
				<div
					aria-label={MORE_LABEL[item]}
					className="cf-sheet__body"
					key={item}
					role="tabpanel"
					// biome-ignore lint/a11y/noNoninteractiveTabindex: a list that scrolls needs the keyboard
					tabIndex={0}
					{...slide.pane(item)}
				>
					<Rows rows={rows[item] ?? []} />
				</div>
			))}
		</CredenzaContent>
	);
	return (
		// The veil is the panel's anchor: a press on it is the Close button
		// behind the panel, not a press that also lands on the page.
		<Credenza
			anchor={veil}
			desktop="panel"
			onOpenChange={(next) => onOpen(next ? tab : null)}
			open={open}
		>
			{phone ? (
				content
			) : (
				<div className="cf-veil" hidden={!open} ref={veil}>
					<button
						aria-label="Close"
						className="cf-veil__close"
						onClick={() => onOpen(null)}
						tabIndex={-1}
						type="button"
					/>
					{content}
				</div>
			)}
		</Credenza>
	);
}

export function FightMore({
	entry,
	more,
	now,
	onOpen,
}: {
	entry: CommunityGoalEntry;
	/** The tab the address asks for. */
	more: MoreTab | null;
	now: number;
	onOpen: (tab: MoreTab | null) => void;
}) {
	const zone = useTimeZone();
	const rows = moreRows(entry, now, zone);
	const tabs = MORE_TABS.filter((item) => rows[item]);
	const open = more !== null && tabs.includes(more);
	const [last, setLast] = useState<MoreTab | null>(null);
	if (open && more !== last) {
		setLast(more);
	}
	const [first] = tabs;
	if (!first) {
		return null;
	}
	const tab = open ? more : (last ?? first);
	return (
		<>
			<nav aria-label={TITLE} className="cf-more">
				{tabs.map((item) => (
					<button
						aria-haspopup="dialog"
						data-sound="item-paper"
						key={item}
						onClick={() => onOpen(item)}
						type="button"
					>
						{/* biome-ignore lint/performance/noImgElement: local icon */}
						<img
							alt=""
							height={56}
							loading="lazy"
							src={MORE_ICON[item]}
							width={56}
						/>
						{MORE_LABEL[item]}
					</button>
				))}
			</nav>
			<Sheet onOpen={onOpen} open={open} rows={rows} tab={tab} tabs={tabs} />
		</>
	);
}
