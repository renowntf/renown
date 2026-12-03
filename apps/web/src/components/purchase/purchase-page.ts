// The page around a receipt: the button that was pressed (where the slip
// feeds out), the backpack or loadout tab on screen (where the icon flies),
// and the small knocks they get.

export function isOnScreen(element: Element): boolean {
	const rect = element.getBoundingClientRect();
	return (
		rect.width > 0 &&
		rect.height > 0 &&
		rect.bottom > 0 &&
		rect.right > 0 &&
		rect.top < window.innerHeight &&
		rect.left < window.innerWidth &&
		window.getComputedStyle(element).visibility !== "hidden"
	);
}

// The last button pressed, so a buy that only learns of its success after a
// fetch can still print from the button that started it.
let lastPressed: { at: number; element: Element } | null = null;
const PRESS_MEMORY_MS = 30_000;

if (typeof window !== "undefined") {
	const remember = (event: Event) => {
		const target = event.target;
		const element =
			target instanceof Element
				? target.closest("button, a, [role='button']")
				: null;
		if (element) {
			lastPressed = { at: performance.now(), element };
		}
	};
	window.addEventListener("pointerdown", remember, {
		capture: true,
		passive: true,
	});
	window.addEventListener(
		"keydown",
		(event) => {
			if (event.key === "Enter" || event.key === " ") {
				remember(event);
			}
		},
		{ capture: true }
	);
}

/** `from` while it is on the page, else the last button pressed lately. */
export function pressedElement(
	from: Element | null | undefined
): Element | null {
	if (from?.isConnected) {
		return from;
	}
	if (
		lastPressed?.element.isConnected &&
		performance.now() - lastPressed.at < PRESS_MEMORY_MS
	) {
		return lastPressed.element;
	}
	return null;
}

const TARGETS = {
	backpack: [
		'[data-purchase-target="backpack"]',
		'[data-testid="dock-inventory"] .rn-dock__icon',
		'[data-testid="tab-inventory"]',
	],
	loadout: [
		'[data-purchase-target="loadout"]',
		'[data-testid="dock-loadout"] .rn-dock__icon',
		'[data-testid="tab-loadout"]',
	],
} as const;

/** The backpack (or loadout) tab on screen, if one is. */
export function findTarget(kind: "backpack" | "loadout"): Element | null {
	for (const selector of TARGETS[kind]) {
		for (const element of document.querySelectorAll(selector)) {
			if (isOnScreen(element)) {
				return element;
			}
		}
	}
	return null;
}

/** A short pop, as the icon lands. */
export function bump(element: Element | null) {
	element?.animate(
		[
			{ transform: "scale(1)" },
			{ transform: "scale(1.22)" },
			{ transform: "scale(0.96)" },
			{ transform: "scale(1)" },
		],
		{ duration: 300, easing: "ease-out" }
	);
}

/** A small knock, as if the stamp hit the counter. */
export function jolt(element: Element | null) {
	element?.animate(
		[
			{ transform: "none" },
			{ transform: "translateY(3px)" },
			{ transform: "translate(-1px, -1px)" },
			{ transform: "none" },
		],
		{ duration: 180, easing: "ease-out" }
	);
}
