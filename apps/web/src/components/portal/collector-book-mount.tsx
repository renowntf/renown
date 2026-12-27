"use client";

// One item's mount on a page of the Collector's Book, the set of mounts it
// sits in, and the info box that opens over it (in the bottom drawer after
// a tap on a phone).

import type { CSSProperties, ReactNode } from "react";

import { TokenFire } from "../fx/token-fire-layer";
import { InfoTip } from "../info-tip";
import { NewMark } from "../shell/new-mark";
import { newMarkProps } from "../shell/new-marks-touch";
import { ItemArt } from "./collector-book-art";
import { countOwned, mountNumber, tone } from "./collector-book-helpers";
import type { BookItem, BookSet } from "./collector-book-types";
import { formatNumber, Meter } from "./shared";
import type { SlotTips, TipHow } from "./slot-tip";

export function Mount({
	caption = false,
	fresh = false,
	item,
	onHide,
	onOpen,
	onShow,
	thing = item.id,
	tipId,
}: {
	/** Print the item's name under its mount. */
	caption?: boolean;
	/** Collected since the player last looked: it wears the game's "!". */
	fresh?: boolean;
	item: BookItem;
	onHide: () => void;
	/** Open the item's own page, for items that have one (robots). */
	onOpen?: (item: BookItem) => void;
	onShow: (id: string, cell: HTMLElement, how?: TipHow) => void;
	/** The item's name as a new thing (new-things.ts). */
	thing?: string;
	tipId: string | null;
}) {
	return (
		<button
			aria-describedby={tipId === item.id ? "cb-tip" : undefined}
			aria-label={`${item.label}, ${item.kind}, ${bookState(item)}`}
			className={`cb-mount ${item.owned ? "is-got" : "is-missing"}`}
			data-sound={item.owned ? item.sound : undefined}
			data-tier={item.tier}
			onBlur={onHide}
			onClick={(event) => {
				if (item.robot && onOpen) {
					onHide();
					onOpen(item);
					return;
				}
				// A tap opens the box (the bottom drawer on a phone) and a second
				// tap puts it away. The mouse has it open already from pointing,
				// and keeps it.
				const pointer = (event.nativeEvent as PointerEvent).pointerType;
				if (pointer === "mouse") {
					onShow(item.id, event.currentTarget);
				} else if (tipId === item.id) {
					onHide();
				} else {
					onShow(item.id, event.currentTarget, "tap");
				}
			}}
			onFocus={(event) => {
				if (event.currentTarget.matches(":focus-visible")) {
					onShow(item.id, event.currentTarget);
				}
			}}
			onPointerEnter={(event) => {
				if (event.pointerType !== "touch") {
					onShow(item.id, event.currentTarget);
				}
			}}
			onPointerLeave={(event) => {
				if (event.pointerType !== "touch") {
					onHide();
				}
			}}
			style={
				item.tier && item.image
					? ({
							...tone(item.tone),
							"--art": `url("${item.image}")`,
						} as CSSProperties)
					: tone(item.tone)
			}
			type="button"
			{...newMarkProps(fresh, thing)}
		>
			<span className="cb-mount__card">
				{item.owned && item.tier ? <TokenFire tier={item.tier} /> : null}
				{fresh ? <NewMark thing /> : null}
				<ItemArt item={item} />
				{item.owned ? null : <i aria-hidden="true">{mountNumber(item)}</i>}
				{item.owned && item.count && item.count > 1 ? (
					<em aria-hidden="true">x{formatNumber(item.count)}</em>
				) : null}
			</span>
			{caption ? <span className="cb-mount__name">{item.label}</span> : null}
		</button>
	);
}

/** A mount's state in words. */
function bookState(item: BookItem): string {
	return item.owned ? "collected" : "not collected";
}

/** What follows "Collected": how often an enemy was met and destroyed, or
 * how many of an item the player holds. */
function tally(item: BookItem): string {
	if (item.robot || item.boss) {
		return item.progressText ? ` · ${item.progressText}` : "";
	}
	return item.count && item.count > 1
		? ` · you hold ${formatNumber(item.count)}`
		: "";
}

export function SetBlock({
	children,
	fresh = false,
	set,
}: {
	children: ReactNode;
	/** The set holds a new item: its title wears the game's "!". */
	fresh?: boolean;
	set: BookSet;
}) {
	return (
		<section className="cb-set">
			<header className="cb-set__head">
				<h4>
					{set.title}
					{fresh ? <NewMark className="rn-new--section" /> : null}
				</h4>
				<span>
					{countOwned(set.items)} of {set.items.length}
				</span>
			</header>
			{children}
		</section>
	);
}

/** The info box of the item pointed at or tapped. */
export function MountTip({
	authenticated,
	item,
	tips,
}: {
	authenticated: boolean;
	item: BookItem;
	tips: SlotTips;
}) {
	return (
		<InfoTip
			className={`cb-tip ${item.owned ? "" : "is-missing"}`}
			id="cb-tip"
			style={tone(item.tone)}
			tips={tips}
			title={item.label}
		>
			<span>{item.kind}</span>
			<p>{item.detail}</p>
			{item.owned ? (
				<em className="cb-tip__state">Collected{tally(item)}</em>
			) : (
				<>
					<em className="cb-tip__state">
						No. {mountNumber(item)} · {bookState(item)}
					</em>
					<p className="cb-tip__how">{item.how}</p>
					{authenticated && item.progress ? (
						<span className="cb-tip__meter">
							<Meter max={item.progress.goal} value={item.progress.value} />
							<small>
								{item.progressText ??
									`${formatNumber(item.progress.value)} of ${formatNumber(item.progress.goal)}`}
							</small>
						</span>
					) : null}
				</>
			)}
		</InfoTip>
	);
}
