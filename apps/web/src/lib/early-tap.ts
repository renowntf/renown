// A press on a button before the site's code has woken the page. React
// answers one by waking the whole page in a single go, which held a mid-range
// phone for up to a second with nothing drawn; and a press before React was
// there at all came to nothing. So an inline script at the top of every page
// (app/layout.tsx) keeps such a press: the button lights up at once
// (styles/base/buttons.css), the page wakes at its own pace, and
// providers.tsx then hands the press to the button.
//
// Only buttons. A link works without the site's code, and so does typing.

/** On a button that was pressed and waits for the page. */
export const EARLY_MARK = "data-early";

/** What the script uses of a pressed thing. */
export interface EarlyTarget {
	closest?: (selector: string) => EarlyTarget | null;
	dispatchEvent: (event: Event) => boolean;
	isConnected?: boolean;
	removeAttribute: (name: string) => void;
	setAttribute: (name: string, value: string) => void;
}

/** What the script uses of the page's window. */
export interface EarlyWindow {
	addEventListener: (
		type: string,
		listener: (event: Event) => void,
		options: { capture: boolean; passive?: boolean }
	) => void;
	removeEventListener: (
		type: string,
		listener: (event: Event) => void,
		options: { capture: boolean }
	) => void;
	/** Gives the kept press to its button. Gone once the page is awake. */
	renownAwake?: () => void;
}

/**
 * Keeps a press on a button until the page is awake. Uses nothing outside
 * its own body and its arguments: its text is the inline script
 * (earlyTapScript).
 */
export function keepEarlyTap(win: EarlyWindow, mark: string): void {
	const presses = [
		"pointerdown",
		"touchstart",
		"mousedown",
		"pointerup",
		"touchend",
		"mouseup",
	];
	const kinds = [...presses, "pointercancel", "click"];
	/** The button pressed last, and its press from finger down to click. */
	let button: EarlyTarget | null = null;
	let kept: { event: Event; target: EarlyTarget }[] = [];
	let clicked = false;
	const forget = () => {
		button?.removeAttribute(mark);
		button = null;
		kept = [];
		clicked = false;
	};
	const keep = (event: Event) => {
		const target = event.target as EarlyTarget | null;
		const pressed = target?.closest?.('button, [role="button"]') ?? null;
		if (event.type === "pointercancel") {
			// The finger scrolls the page after all.
			if (!clicked) {
				forget();
			}
			return;
		}
		if (!(target && pressed)) {
			// A finger that only scrolls does not wake the page in one go either.
			if (event.type !== "click") {
				event.stopPropagation();
			}
			return;
		}
		event.stopPropagation();
		if (event.type === "pointerdown" || pressed !== button) {
			forget();
			button = pressed;
		}
		if (!event.type.startsWith("touch")) {
			kept.push({ event, target });
		}
		if (event.type === "click") {
			clicked = true;
			pressed.setAttribute(mark, "");
			// The kept press sends the form, so this one must not: twice is worse.
			event.preventDefault();
		}
	};
	for (const kind of kinds) {
		win.addEventListener(kind, keep, {
			capture: true,
			passive: kind !== "click",
		});
	}
	win.renownAwake = () => {
		win.renownAwake = undefined;
		for (const kind of kinds) {
			win.removeEventListener(kind, keep, { capture: true });
		}
		const press = clicked && button?.isConnected ? kept : [];
		forget();
		for (const { event, target } of press) {
			const Kind = event.constructor as typeof Event;
			target.dispatchEvent(new Kind(event.type, event));
		}
	};
}

/** The inline script that keeps early presses. */
export function earlyTapScript(): string {
	return `(${keepEarlyTap.toString()})(window,${JSON.stringify(EARLY_MARK)});`;
}

/** The page is awake: from here on its own code answers every press. */
export function wakePage(): void {
	(window as unknown as EarlyWindow).renownAwake?.();
}
