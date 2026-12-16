// The fire behind a token: the inked cel flame rising from behind the gem on
// its card, hotter each tier. Freelance gets a small blue lick, Mercenary a
// BLU fire, Commando a RED one and Elite an Australium blaze. Pointing at a
// token stokes it.

import { type Flame, mountFlame } from "./fx-flame";
import { FX_BLU, FX_GOLD, FX_RED, type FxPalette } from "./fx-palette";

interface TierFire {
	dark: boolean;
	level: number;
	palette: FxPalette;
}

const FIRES: Record<string, TierFire> = {
	commando: { dark: true, level: 1.25, palette: FX_RED },
	elite: { dark: true, level: 1.4, palette: FX_GOLD },
	freelance: { dark: false, level: 0.85, palette: FX_BLU },
	mercenary: { dark: true, level: 1.05, palette: FX_BLU },
};

/** How much a point stokes the fire. */
const STOKE = 0.35;

/**
 * Lights the fire in a token's card. The host is a layer laid over the card
 * (inset 0); art is the token's image on it. Answers null without WebGL2 or
 * with reduced motion, and the card stays as it was.
 */
export function lightTokenFire(
	host: HTMLElement,
	art: HTMLElement,
	tier: string | undefined,
	calm = false
): (() => void) | null {
	const fire = FIRES[tier ?? ""] ?? FIRES.freelance;
	if (!fire) {
		return null;
	}
	// A big coin high on a dark card (the Season 0 ladder) makes a fire too
	// big for its card: a calm one burns lower and cooler and wraps less.
	const tune = calm
		? { core: [0.95, 0.5] as [number, number], height: 0.55, level: -0.4 }
		: { core: [1.2, 0.7] as [number, number], height: 1, level: 0 };
	// The flame tops out near the card's top edge, wherever the gem sits.
	const room = () =>
		Math.max(
			24,
			((art.getBoundingClientRect().top - host.getBoundingClientRect().top) *
				0.6 +
				art.offsetHeight * 0.3) *
				tune.height
		);
	const level = fire.level + tune.level;
	const flame: Flame | null = mountFlame(host, {
		dark: fire.dark,
		fps: 30,
		height: room(),
		hole: false,
		level,
		maxDpr: 1.5,
		palette: fire.palette,
		radius: art.offsetWidth * 0.36,
		source: art,
		sourceCore: tune.core,
		speed: 0.9,
		// The flame is drawn for a card about 140 px wide: chunky, like a cartoon.
		zoom: Math.max(1, Math.min(2, 140 / Math.max(host.clientWidth, 1))),
	});
	if (!flame) {
		return null;
	}
	// The card makes room for the fire only once it is lit (fx.css).
	host.dataset.lit = "";
	const card = host.closest("button") ?? host.parentElement;
	const stoke = () => flame.set({ height: room(), level: level + STOKE });
	const settle = () => flame.set({ height: room(), level });
	card?.addEventListener("pointerenter", stoke);
	card?.addEventListener("pointerleave", settle);
	card?.addEventListener("focus", stoke);
	card?.addEventListener("blur", settle);
	return () => {
		card?.removeEventListener("pointerenter", stoke);
		card?.removeEventListener("pointerleave", settle);
		card?.removeEventListener("focus", stoke);
		card?.removeEventListener("blur", settle);
		flame.dispose();
		delete host.dataset.lit;
	};
}
