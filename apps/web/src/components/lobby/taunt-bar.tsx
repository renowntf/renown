"use client";

// The taunt bar of the home lobby, after TF2's own taunt menu: G opens a row
// of eight slots, a number picks one, and your merc plays it where it stands.
// The button says the same for a mouse and for a phone; it and the key wait
// until your merc stands there in 3D, as an outline cannot taunt. While the bar is
// open it owns the number keys, so they pick a taunt, not a screen. An empty
// slot opens the Loadout's Taunts shelf, where the bar is set; the button
// under the bar opens the try-on panel (taunt-shop.tsx). While the Catalog
// lists no taunt there is no panel and nothing to fill a slot with, so empty
// slots are not listed (shownTauntSlots). On a wide screen the bar is a
// dropdown under the button; on a phone it is the site's bottom drawer, with
// a row a thumb can hit for each slot (@renown/ui DropDrawer).
//
// A taunt of one class shows only while your merc is that class: on any
// other its slot reads empty, and it keeps its place for when you switch.
// In a party the others see your taunt, and you see theirs
// (use-party-taunts.ts).

import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerItem,
	DropDrawerTrigger,
	useDropDrawerMode,
} from "@renown/ui/components/drop-drawer";
import { useEffect, useState } from "react";

import { useMyCosmetics } from "../cosmetics/my-cosmetics";
import { tauntsOwned } from "../cosmetics/types";
import { openLoadout } from "../portal/store-nav";
import { playSound } from "../sound";
import { useMercStanding } from "../squad/lineup-taunt";
import {
	lobbyTauntSlots,
	shownTauntSlots,
	tauntSlotOfKey,
} from "./taunt-bar-slots";
import type { LobbyTaunt } from "./taunts";
import { usePartyTaunts } from "./use-party-taunts";
import { useTauntBar } from "./use-taunt-bar";

/** What is over the bar while it is open; its own drawer is a sheet too. */
const DIALOG = "dialog[open]";
/** Any sheet over the page: G does not open the bar under it. */
const ANY_SHEET = 'dialog[open], [aria-modal="true"]';

function isTyping(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable ||
			target.matches("input, textarea, select, [role='textbox']"))
	);
}

/** What a slot's row says: its taunt, or what an empty slot can do. */
function slotName(taunt: LobbyTaunt | null, canAdd: boolean): string {
	if (taunt) {
		return taunt.name;
	}
	return canAdd ? "Add a taunt" : "Empty";
}

export function TauntBar({
	authenticated,
	classId,
	mercKey,
	onOpenShop,
}: {
	authenticated: boolean;
	/** Your merc's class as the lineup has it; null shows every taunt. */
	classId: string | null;
	/** Your merc's key in the squad lineup. */
	mercKey: string;
	/** Opens the try-on panel. With it (the lobby, while the Catalog lists a
	 * taunt) an empty slot opens the Loadout's Taunts shelf; without it (no
	 * Catalog taunts, or the end screen) empty slots are not listed. */
	onOpenShop?: () => void;
}) {
	const [open, setOpen] = useState(false);
	const { answer: mine } = useMyCosmetics(authenticated);
	const save = useTauntBar();
	const standing = useMercStanding(mercKey);
	const taunt = usePartyTaunts({ classId, mercKey });
	const slots = lobbyTauntSlots(
		tauntsOwned(mine.status === "ready" ? mine.data : null),
		save,
		classId
	);

	function play(picked: LobbyTaunt) {
		playSound("panel-close");
		taunt(picked);
		setOpen(false);
	}

	function openShop() {
		setOpen(false);
		onOpenShop?.();
	}

	/** An empty slot is filled on the Loadout's Taunts shelf. */
	function openTauntShelf() {
		setOpen(false);
		openLoadout("taunts");
	}

	useEffect(() => {
		function onKey(event: KeyboardEvent) {
			if (
				event.ctrlKey ||
				event.altKey ||
				event.metaKey ||
				isTyping(event.target) ||
				document.querySelector(open ? DIALOG : ANY_SHEET)
			) {
				return;
			}
			if (event.key.toLowerCase() === "g" && (standing || open)) {
				event.preventDefault();
				setOpen((was) => !was);
				return;
			}
			// Escape, a press outside and a swipe down are the menu's own.
			if (!open) {
				return;
			}
			const slot = tauntSlotOfKey(event.key);
			const picked = slot === null ? null : slots[slot];
			if (slot !== null) {
				event.preventDefault();
				event.stopPropagation();
			}
			if (picked) {
				play(picked);
			}
		}
		// Ahead of the frame's own keys, so an open bar gets the numbers.
		window.addEventListener("keydown", onKey, true);
		return () => window.removeEventListener("keydown", onKey, true);
	});

	return (
		<DropDrawer onOpenChange={setOpen} open={open}>
			<DropDrawerTrigger
				aria-haspopup="menu"
				className="rn-btn rn-btn--sm lb__taunt"
				data-standing={standing}
			>
				<span>
					<kbd className="rn-key">G</kbd> Taunt
				</span>
			</DropDrawerTrigger>
			{/* Under the button in the lobby; over it, centred, on the end
			    screen, where the squad is above. On a phone, the drawer. */}
			<DropDrawerContent
				align={onOpenShop ? "start" : "center"}
				alignOffset={onOpenShop ? -15 : 0}
				className="lb-taunts"
				drawerClassName="rn-drawer--menu lb-taunts--drawer"
				label="Taunts"
				side={onOpenShop ? "bottom" : "top"}
				sideOffset={12}
			>
				<ol role="none">
					{shownTauntSlots(slots, Boolean(onOpenShop)).map(
						({ slot, taunt: placed }) => (
							<li key={slot} role="none">
								<DropDrawerItem
									className={placed ? "" : "is-empty"}
									disabled={!(placed || onOpenShop)}
									onClick={() => (placed ? play(placed) : openTauntShelf())}
								>
									<kbd className="rn-key">{slot + 1}</kbd>
									<b>{slotName(placed, Boolean(onOpenShop))}</b>
								</DropDrawerItem>
							</li>
						)
					)}
				</ol>
				{onOpenShop ? <TryOnRow onClick={openShop} /> : null}
			</DropDrawerContent>
		</DropDrawer>
	);
}

/** The way to the try-on panel: a button under the slots in the dropdown, a
 * row like the others in the phone's drawer. */
function TryOnRow({ onClick }: { onClick: () => void }) {
	const drawer = useDropDrawerMode() === "drawer";
	return (
		<DropDrawerItem
			className={
				drawer ? "lb-taunts__more" : "rn-btn rn-btn--sm lb-taunts__more"
			}
			onClick={onClick}
		>
			Try on taunts
		</DropDrawerItem>
	);
}
