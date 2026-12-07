"use client";

// The taunt bar of the home lobby, after TF2's own taunt menu: G opens a row
// of eight slots, a number picks one, and your merc plays it where it stands.
// The button says the same for a mouse and for a phone. While the bar is
// open it owns the number keys, so they pick a taunt, not a screen. An empty
// slot opens the Loadout's Taunts shelf, where the bar is set; the button
// under the bar opens the try-on panel (taunt-shop.tsx).
//
// A taunt of one class shows only while your merc is that class: on any
// other its slot reads empty, and it keeps its place for when you switch.

import { useEffect, useState } from "react";

import { useMyCosmetics } from "../cosmetics/my-cosmetics";
import { openLoadout } from "../portal/store-nav";
import { playSound } from "../sound";
import { playLineupTaunt } from "../squad/lineup-taunt";
import { lobbyTauntSlots, tauntSlotOfKey } from "./taunt-bar-slots";
import type { LobbyTaunt } from "./taunts";
import { useTauntBar } from "./use-taunt-bar";

function isTyping(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable ||
			target.matches("input, textarea, select, [role='textbox']"))
	);
}

/** Plays a taunt on a merc of the lobby, by the merc's key in the lineup. */
export function playLobbyTaunt(mercKey: string, taunt: LobbyTaunt) {
	playLineupTaunt({
		file: taunt.file,
		loops: taunt.loops,
		mercKey,
		seconds: taunt.seconds,
	});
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
	/** Opens the try-on panel. With it (the lobby) an empty slot opens the
	 * Loadout's Taunts shelf; without it (the end screen) it is just empty. */
	onOpenShop?: () => void;
}) {
	const [open, setOpen] = useState(false);
	const { answer: mine } = useMyCosmetics(authenticated);
	const save = useTauntBar();
	const slots = lobbyTauntSlots(
		mine.status === "ready" ? mine.data.owned : [],
		save,
		classId
	);

	function play(taunt: LobbyTaunt) {
		playSound("panel-close");
		playLobbyTaunt(mercKey, taunt);
		setOpen(false);
	}

	function openShop() {
		setOpen(false);
		onOpenShop?.();
	}

	useEffect(() => {
		function onKey(event: KeyboardEvent) {
			if (
				event.ctrlKey ||
				event.altKey ||
				event.metaKey ||
				isTyping(event.target) ||
				document.querySelector("dialog[open]")
			) {
				return;
			}
			if (event.key.toLowerCase() === "g") {
				event.preventDefault();
				setOpen((was) => !was);
				return;
			}
			if (!open) {
				return;
			}
			if (event.key === "Escape") {
				event.preventDefault();
				event.stopPropagation();
				setOpen(false);
				return;
			}
			const slot = tauntSlotOfKey(event.key);
			const taunt = slot === null ? null : slots[slot];
			if (slot !== null) {
				event.preventDefault();
				event.stopPropagation();
			}
			if (taunt) {
				play(taunt);
			}
		}
		// Ahead of the frame's own keys, so an open bar gets the numbers.
		window.addEventListener("keydown", onKey, true);
		return () => window.removeEventListener("keydown", onKey, true);
	});

	return (
		<>
			<button
				aria-expanded={open}
				aria-haspopup="menu"
				className="rn-btn rn-btn--sm lb__taunt"
				onClick={() => setOpen((was) => !was)}
				type="button"
			>
				<span>
					<kbd className="rn-key">G</kbd> Taunt
				</span>
			</button>
			{open ? (
				<div aria-label="Taunts" className="lb-taunts" role="menu">
					<ol>
						{slots.map((taunt, slot) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: slots are places, not items
							<li key={slot}>
								<button
									className={taunt ? "" : "is-empty"}
									disabled={!(taunt || onOpenShop)}
									onClick={() => {
										if (taunt) {
											play(taunt);
										} else {
											setOpen(false);
											openLoadout("taunts");
										}
									}}
									role="menuitem"
									type="button"
								>
									<kbd className="rn-key">{slot + 1}</kbd>
									<b>
										{taunt ? taunt.name : onOpenShop ? "Add a taunt" : "Empty"}
									</b>
								</button>
							</li>
						))}
					</ol>
					{onOpenShop ? (
						<button
							className="rn-btn rn-btn--sm lb-taunts__more"
							onClick={openShop}
							role="menuitem"
							type="button"
						>
							Try on taunts
						</button>
					) : null}
				</div>
			) : null}
		</>
	);
}
