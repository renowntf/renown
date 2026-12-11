"use client";

// Gives the whole site its menu sounds from one place. It listens at the
// document, finds the control under the pointer and plays the sound that fits
// it, so screens do not have to wire sounds one button at a time.
//
// A control picks its own sound with `data-sound` (for a click) and
// `data-sound-hover`; "none" keeps it silent, for a control whose handler
// plays something itself. Without those, the rules below decide by where the
// control is on the page.

import { useEffect } from "react";

import { isSoundId, playSound, type SoundId, unlockSound } from "./sound";
import { setSoundMuted, useSoundSettings } from "./sound-settings";

const CONTROLS =
	'button, a[href], [role="tab"], [role="button"], summary, select, [data-sound], [data-sound-hover]';

const DISABLED = ':disabled, [aria-disabled="true"]';

/** First match wins. Like TF2: main tabs slide a panel and the backpack
 * rattles the item. The Contracts tab slides like the rest: the ConTracker
 * makes its own burst of static when its screen powers on
 * (portal/contracker-power.ts), and a second one from the tab would cut it. */
const CLICK_RULES: readonly (readonly [string, SoundId | null])[] = [
	// The big Play button: joining makes its own sound.
	[".rn-btn--xl", null],
	['a[href^="steam://"]', "join"],
	['[data-testid="tab-pass"], [data-testid="dock-pass"]', "panel-open"],
	[".rn-tabs a, .rn-dock button, .rn-logo", "panel-open"],
	[".fm-pin, .pl-card", "node"],
	[".bp-cell--badges", "item-medal"],
	[".bp-cell--spells", "item-paper"],
	[".bp-cell--tokens", "item-token"],
	[".bp-cell", "item-pick"],
	[".ps-back__close, .ps__head .rn-btn", "panel-close"],
	// The masthead's Pass opens the Pass tab.
	[".rn-mast__pass", "panel-open"],
	[".rn-chip", "medal"],
	[".ct-clear", "release"],
	[".ct-list__rows .rn-row", "folder-open"],
	[".rn-btn--go", "cart"],
	[".rn-offer, .pl-more", "panel-open"],
	['[role="tab"], .rn-picks button, [aria-pressed]', "tab"],
];

const HOVER_RULES: readonly (readonly [string, SoundId | null])[] = [
	[".bp-cell", "item-hover"],
];

const QUACKS: readonly SoundId[] = ["quack", "quack-2", "quack-3"];

/** A hover sound at most this often, so a sweep across a row is a patter and
 * not a buzz. */
const HOVER_GAP_MS = 55;

function soundFor(
	control: Element,
	attribute: "data-sound" | "data-sound-hover",
	rules: readonly (readonly [string, SoundId | null])[],
	fallback: SoundId
): SoundId | null {
	const own = control.getAttribute(attribute);
	if (own === "none") {
		return null;
	}
	if (own === "quack") {
		return QUACKS[Math.floor(Math.random() * QUACKS.length)] ?? "quack";
	}
	if (isSoundId(own)) {
		return own;
	}
	for (const [selector, id] of rules) {
		if (control.matches(selector)) {
			return id;
		}
	}
	return fallback;
}

function controlAt(target: EventTarget | null): Element | null {
	return target instanceof Element ? target.closest(CONTROLS) : null;
}

/** Mounted once, in the providers. Renders nothing. */
export function SoundBoard() {
	useEffect(() => {
		let hovered: Element | null = null;
		let lastHover = 0;

		function onPointerDown(event: PointerEvent) {
			unlockSound();
			// Some browsers send no click for a disabled button, only this.
			const control = controlAt(event.target);
			if (control?.matches(DISABLED)) {
				playSound("locked");
			}
		}
		function onKeyDown() {
			unlockSound();
		}
		function onPointerOver(event: PointerEvent) {
			if (event.pointerType !== "mouse") {
				return;
			}
			const control = controlAt(event.target);
			if (!control || control === hovered) {
				return;
			}
			hovered = control;
			if (control.matches(DISABLED)) {
				return;
			}
			const now = performance.now();
			if (now - lastHover < HOVER_GAP_MS) {
				return;
			}
			const id = soundFor(control, "data-sound-hover", HOVER_RULES, "hover");
			if (id) {
				lastHover = now;
				playSound(id);
			}
		}
		function onPointerOut(event: PointerEvent) {
			if (
				hovered &&
				!(
					event.relatedTarget instanceof Node &&
					hovered.contains(event.relatedTarget)
				)
			) {
				hovered = null;
			}
		}
		function onClick(event: MouseEvent) {
			const control = controlAt(event.target);
			if (!control || control.matches(DISABLED)) {
				return;
			}
			const id = soundFor(control, "data-sound", CLICK_RULES, "click");
			if (id) {
				playSound(id);
			}
		}

		document.addEventListener("pointerdown", onPointerDown, true);
		document.addEventListener("keydown", onKeyDown, true);
		document.addEventListener("pointerover", onPointerOver, true);
		document.addEventListener("pointerout", onPointerOut, true);
		document.addEventListener("click", onClick, true);
		return () => {
			document.removeEventListener("pointerdown", onPointerDown, true);
			document.removeEventListener("keydown", onKeyDown, true);
			document.removeEventListener("pointerover", onPointerOver, true);
			document.removeEventListener("pointerout", onPointerOut, true);
			document.removeEventListener("click", onClick, true);
		};
	}, []);
	return null;
}

/** The speaker in the header: sound on or off, kept on this device. */
export function SoundToggle() {
	const { muted } = useSoundSettings();
	return (
		<button
			aria-label={
				muted ? "Sound is off. Turn sound on" : "Sound is on. Turn sound off"
			}
			aria-pressed={!muted}
			className={`rn-sound ${muted ? "is-off" : ""}`}
			data-sound="none"
			data-testid="sound-toggle"
			onClick={() => {
				setSoundMuted(!muted);
				if (muted) {
					unlockSound();
					playSound("panel-open");
				}
			}}
			title={muted ? "Sound off" : "Sound on"}
			type="button"
		>
			<svg aria-hidden="true" viewBox="0 0 24 24">
				<path d="M3 9h4.2L13 4.2v15.6L7.2 15H3z" />
				{muted ? (
					<path
						className="rn-sound__mark"
						d="M16.2 9.2l5 5.6M21.2 9.2l-5 5.6"
					/>
				) : (
					<path
						className="rn-sound__mark"
						d="M16 8.6c1.5 1.9 1.5 4.9 0 6.8M18.7 6c3 3.4 3 8.6 0 12"
					/>
				)}
			</svg>
		</button>
	);
}
