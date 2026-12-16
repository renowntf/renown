"use client";

// The fire layer in a token's card. Put it first in the card: it fills the
// card and burns behind the token's image, found with art (by default the
// card's own image).

import { useEffect, useRef } from "react";

import "../../styles/fx/token-fire.css";
import { lightTokenFire } from "./token-fire";

const OWN_ART = ":scope > img, :scope > svg";

export function TokenFire({
	art: find = OWN_ART,
	calm = false,
	tier,
}: {
	art?: string;
	/** A lower, cooler fire, for a big coin high on its card. */
	calm?: boolean;
	tier?: string;
}) {
	const ref = useRef<HTMLSpanElement>(null);

	useEffect(() => {
		const host = ref.current;
		const art = host?.parentElement?.querySelector<HTMLElement>(find);
		if (!(host && art)) {
			return;
		}
		let out: (() => void) | null = null;
		let gone = false;
		const light = () => {
			if (!gone) {
				out = lightTokenFire(host, art, tier, calm);
			}
		};
		// The fire is sized to the gem: wait for the picture.
		if (art instanceof HTMLImageElement && !art.complete) {
			art.addEventListener("load", light, { once: true });
		} else {
			light();
		}
		return () => {
			gone = true;
			art.removeEventListener("load", light);
			out?.();
		};
	}, [calm, find, tier]);

	return <span aria-hidden="true" className="fx-fire" ref={ref} />;
}
