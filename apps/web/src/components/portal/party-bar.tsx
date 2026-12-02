"use client";

// The party bar on the Play screen, the way TF2's main menu shows a party:
// six places in a row, the leader marked, an empty place is a "+" that opens
// the friends list. Invites not answered yet stand in their places as ghosts.
// The leader can promote or kick from a member's menu.

import type {
	PartyMember,
	PartyPending,
	PartyStatus,
	PlaylistState,
} from "@renown/game-data";
import { PARTY_MAX_MEMBERS, resolveSelection } from "@renown/game-data";
import { useEffect, useRef, useState } from "react";

import {
	isPartyLeader,
	type PartySlot,
	partyMembers,
	partySlots,
	pickableIds,
	pickGroups,
	queueSummary,
} from "../party-view";
import type { PartyState } from "../use-party";
import { PartyFriends } from "./party-friends";
import { Face } from "./party-parts";
import { PartyPicker } from "./party-picker";
import { Glyph } from "./shared";

import "../../styles/party.css";

type MenuItem = {
	danger?: boolean;
	key: string;
	label: string;
	run: () => void;
};

function memberMenu(
	member: PartyMember,
	status: PartyStatus,
	party: PartyState
): readonly MenuItem[] {
	const leader = isPartyLeader(status);
	if (member.you) {
		return status.party && status.party.members.length > 1
			? [
					{
						danger: true,
						key: "leave",
						label: "Leave party",
						run: () => void party.leave(),
					},
				]
			: [];
	}
	if (!leader) {
		return [];
	}
	return [
		{
			key: `promote:${member.steamId}`,
			label: "Make party leader",
			run: () => void party.promote(member.steamId),
		},
		{
			danger: true,
			key: `kick:${member.steamId}`,
			label: "Kick from party",
			run: () => void party.kick(member.steamId),
		},
	];
}

function pendingMenu(
	pending: PartyPending,
	status: PartyStatus,
	party: PartyState
): readonly MenuItem[] {
	return isPartyLeader(status)
		? [
				{
					danger: true,
					key: `kick:${pending.steamId}`,
					label: "Withdraw invite",
					run: () => void party.kick(pending.steamId),
				},
			]
		: [];
}

function SlotMenu({
	id,
	items,
	onClose,
	party,
}: {
	id: string;
	items: readonly MenuItem[];
	onClose: (focusSlot: boolean) => void;
	party: PartyState;
}) {
	const ref = useRef<HTMLDivElement>(null);
	// The bar renders again on every poll: the menu keeps its focus.
	const close = useRef(onClose);
	close.current = onClose;
	useEffect(() => {
		ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
		function closeOutside(event: PointerEvent) {
			const slot = ref.current?.parentElement;
			if (slot && !slot.contains(event.target as Node)) {
				close.current(false);
			}
		}
		document.addEventListener("pointerdown", closeOutside);
		return () => document.removeEventListener("pointerdown", closeOutside);
	}, []);
	return (
		<div
			className="pt-menu"
			id={id}
			onKeyDown={(event) => {
				const buttons = [
					...(ref.current?.querySelectorAll<HTMLButtonElement>("button") ?? []),
				];
				const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
				if (event.key === "Escape") {
					event.preventDefault();
					onClose(true);
				} else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
					event.preventDefault();
					const step = event.key === "ArrowDown" ? 1 : -1;
					buttons[(at + step + buttons.length) % buttons.length]?.focus();
				}
			}}
			ref={ref}
			role="menu"
		>
			{items.map((item) => (
				<button
					className={item.danger ? "is-danger" : undefined}
					disabled={party.busy(item.key)}
					key={item.key}
					onClick={() => {
						item.run();
						onClose(true);
					}}
					role="menuitem"
					type="button"
				>
					{item.label}
				</button>
			))}
		</div>
	);
}

function SlotFace({ slot }: { slot: PartySlot }) {
	if (slot.kind === "empty") {
		return (
			<>
				<span aria-hidden="true" className="pt-slot__plus">
					+
				</span>
				<span className="pt-slot__name">Invite</span>
			</>
		);
	}
	const person = slot.kind === "member" ? slot.member : slot.pending;
	return (
		<>
			<Face image={person.image} name={person.displayName} size={56} />
			{slot.kind === "member" && slot.member.leader ? (
				<span className="pt-slot__crown" title="Party leader">
					<Glyph name="star" />
				</span>
			) : null}
			<span className="pt-slot__name">{person.displayName}</span>
			<span className="pt-slot__note">
				{slot.kind === "pending" ? "Invited" : null}
				{slot.kind === "member" && slot.member.you ? "You" : null}
				{slot.kind === "member" && !slot.member.you && slot.member.away
					? "Away"
					: null}
			</span>
		</>
	);
}

function slotLabel(slot: PartySlot): string {
	if (slot.kind === "empty") {
		return "Empty slot. Invite a friend";
	}
	if (slot.kind === "pending") {
		return `${slot.pending.displayName}, invited`;
	}
	const member = slot.member;
	return [
		member.displayName,
		member.you ? "you" : "",
		member.leader ? "party leader" : "",
		member.away ? "away" : "",
	]
		.filter(Boolean)
		.join(", ");
}

export function PartyBar({
	party,
	playlists,
	queueInSheet,
}: {
	party: PartyState;
	playlists: readonly PlaylistState[];
	/** False while the order sheet shows enlisting instead of the queue. */
	queueInSheet: boolean;
}) {
	const [menuFor, setMenuFor] = useState<string | null>(null);
	const slotRefs = useRef(new Map<string, HTMLButtonElement>());
	const status = party.status;
	if (!status) {
		return null;
	}
	const { hiddenInvites, slots } = partySlots(status);
	const members = partyMembers(status);
	const groups = pickGroups(playlists);
	const available = pickableIds(groups);
	const resolved = resolveSelection(
		party.selection,
		available,
		members.map((member) => member.cleared)
	);
	const summary = queueSummary(party.selection, resolved, available.length);
	const queued = status.queue !== null;
	const leader = isPartyLeader(status);

	function closeMenu(key: string, focusSlot: boolean) {
		setMenuFor(null);
		if (focusSlot) {
			slotRefs.current.get(key)?.focus();
		}
	}

	return (
		<section aria-label="Your party" className="pt-bar">
			<div className="pt-bar__head">
				<p className="pt-bar__title">
					Party
					<small>
						{members.length} of {PARTY_MAX_MEMBERS} mercs
						{hiddenInvites > 0 ? ` · ${hiddenInvites} more invited` : ""}
					</small>
				</p>
				<div className="pt-bar__tools">
					<button
						className="rn-btn rn-btn--sm rn-btn--blu"
						onClick={() => party.openPanel("friends")}
						type="button"
					>
						Invite friends
					</button>
					{status.party && status.party.members.length > 1 ? (
						<button
							className="rn-textlink pt-bar__leave"
							disabled={party.busy("leave")}
							onClick={() => void party.leave()}
							type="button"
						>
							Leave party
						</button>
					) : null}
				</div>
			</div>

			<ul className="pt-slots">
				{slots.map((slot) => {
					const key =
						slot.kind === "member"
							? slot.member.steamId
							: slot.kind === "pending"
								? `pending:${slot.pending.steamId}`
								: `empty:${slot.index}`;
					const className = [
						"pt-slot",
						`pt-slot--${slot.kind}`,
						slot.kind === "member" && slot.member.away ? "is-away" : "",
						slot.kind === "member" && slot.member.you ? "is-you" : "",
					]
						.filter(Boolean)
						.join(" ");
					if (slot.kind === "empty") {
						return (
							<li key={key}>
								<button
									aria-label={slotLabel(slot)}
									className={className}
									onClick={() => party.openPanel("friends")}
									type="button"
								>
									<SlotFace slot={slot} />
								</button>
							</li>
						);
					}
					const items =
						slot.kind === "member"
							? memberMenu(slot.member, status, party)
							: pendingMenu(slot.pending, status, party);
					if (items.length === 0) {
						return (
							<li key={key}>
								<div
									aria-label={slotLabel(slot)}
									className={className}
									role="img"
								>
									<SlotFace slot={slot} />
								</div>
							</li>
						);
					}
					const menuId = `pt-menu-${key.replace(/[^a-z0-9-]/gi, "-")}`;
					return (
						<li className="pt-slots__menu" key={key}>
							<button
								aria-controls={menuFor === key ? menuId : undefined}
								aria-expanded={menuFor === key}
								aria-haspopup="menu"
								aria-label={slotLabel(slot)}
								className={className}
								onClick={() => setMenuFor(menuFor === key ? null : key)}
								ref={(node) => {
									if (node) {
										slotRefs.current.set(key, node);
									} else {
										slotRefs.current.delete(key);
									}
								}}
								type="button"
							>
								<SlotFace slot={slot} />
							</button>
							{menuFor === key ? (
								<SlotMenu
									id={menuId}
									items={items}
									onClose={(focusSlot) => closeMenu(key, focusSlot)}
									party={party}
								/>
							) : null}
						</li>
					);
				})}
			</ul>

			<div className="pt-bar__plan">
				<div>
					<span>Missions</span>
					<b>{summary.title}</b>
					<small>{summary.detail}</small>
				</div>
				<button
					className="rn-btn rn-btn--sm"
					onClick={() => party.openPanel("picker")}
					type="button"
				>
					{leader && !queued ? "Pick missions" : "See missions"}
				</button>
				{queueInSheet ? null : (
					<button
						className="rn-btn pt-bar__queue"
						disabled
						title="The queue opens with the servers"
						type="button"
					>
						Find a game
						<small>The queue opens with the servers</small>
					</button>
				)}
			</div>
		</section>
	);
}

/** The friends list and the mission picker, when one is open. */
export function PartyPanels({
	party,
	playlists,
}: {
	party: PartyState;
	playlists: readonly PlaylistState[];
}) {
	if (!party.status) {
		return null;
	}
	if (party.panel === "friends") {
		return <PartyFriends party={party} status={party.status} />;
	}
	if (party.panel === "picker") {
		return (
			<PartyPicker party={party} playlists={playlists} status={party.status} />
		);
	}
	return null;
}
