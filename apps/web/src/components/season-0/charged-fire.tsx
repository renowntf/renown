"use client";

// The charged robots' fire on the Season 0 page: the inked cel flame of the
// token cards (fx-flame.ts, from Aura Clash UI, MIT) rising out of each card's
// top, bigger and hotter with each charge. Overcharged burns BLU, Megacharged
// Australium gold and Chaos a purple curse with a spell-green core. Pointing
// at a card stokes its fire. Without WebGL2, with reduced motion or in low
// performance mode the drawn fire (charged-flame.tsx) shows instead.

import { useEffect, useRef } from "react";

import { type Flame, mountFlame } from "../fx/fx-flame";
import { FX_BLU, FX_CURSE, FX_GOLD, type FxPalette } from "../fx/fx-palette";
import type { ChargedTierId } from "./charged-facts";

interface TierFire {
	/** Share of the robot render the fire wraps: across, down. */
	core: [number, number];
	/** Scales how far the flame rises above the render. */
	height: number;
	level: number;
	palette: FxPalette;
}

const FIRES: Partial<Record<ChargedTierId, TierFire>> = {
	chaos: { core: [1.4, 0.95], height: 0.9, level: 1.55, palette: FX_CURSE },
	megacharged: {
		core: [1.3, 0.95],
		height: 0.75,
		level: 1.3,
		palette: FX_GOLD,
	},
	overcharged: {
		core: [1.15, 0.95],
		height: 0.5,
		level: 0.85,
		palette: FX_BLU,
	},
};

/** How much pointing at a card stokes its fire. */
const STOKE = 0.3;

/** Lights the fire behind the robot. Answers null when no flame can burn. */
function lightChargedFire(
	host: HTMLElement,
	render: HTMLElement,
	tier: ChargedTierId
): (() => void) | null {
	const fire = FIRES[tier];
	if (!fire) {
		return null;
	}
	const room = () =>
		Math.max(
			24,
			((render.getBoundingClientRect().top - host.getBoundingClientRect().top) *
				0.6 +
				render.offsetHeight * 0.3) *
				fire.height
		);
	const flame: Flame | null = mountFlame(host, {
		dark: true,
		fps: 30,
		height: room(),
		hole: false,
		level: fire.level,
		maxDpr: 1.5,
		palette: fire.palette,
		radius: render.offsetWidth * 0.36,
		source: render,
		sourceCore: fire.core,
		speed: 0.9,
		zoom: 1.3,
	});
	if (!flame) {
		return null;
	}
	// The drawn fire steps aside once this one burns (charged.css).
	const art = host.parentElement;
	art?.setAttribute("data-lit", "");
	const card = host.closest("li");
	const stoke = () => flame.set({ height: room(), level: fire.level + STOKE });
	const settle = () => flame.set({ height: room(), level: fire.level });
	card?.addEventListener("pointerenter", stoke);
	card?.addEventListener("pointerleave", settle);
	return () => {
		card?.removeEventListener("pointerenter", stoke);
		card?.removeEventListener("pointerleave", settle);
		flame.dispose();
		art?.removeAttribute("data-lit");
	};
}

/** The fire layer in a charged card's art, first in it, behind the robot. */
export function ChargedFire({ tier }: { tier: ChargedTierId }) {
	const ref = useRef<HTMLSpanElement>(null);

	useEffect(() => {
		const host = ref.current;
		const render = host?.parentElement?.querySelector<HTMLElement>("img");
		if (!(host && render)) {
			return;
		}
		let out: (() => void) | null = null;
		let gone = false;
		const light = () => {
			if (!gone) {
				out = lightChargedFire(host, render, tier);
			}
		};
		// The fire is sized to the robot: wait for the picture.
		if (render instanceof HTMLImageElement && !render.complete) {
			render.addEventListener("load", light, { once: true });
		} else {
			light();
		}
		return () => {
			gone = true;
			render.removeEventListener("load", light);
			out?.();
		};
	}, [tier]);

	return <span aria-hidden="true" className="s0-charged__fire" ref={ref} />;
}
