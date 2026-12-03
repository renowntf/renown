// The Renown x Alchemy cross-promo, as the site reads it: the API's answer for
// one surface, the local stand-in from the bundled calendar, the click report
// and the dismissed-banner key. No markup and no requests live here, so all of
// it can be tested on its own. The calendar itself and the rules for what
// shows where live in `tentpoles.ts` of @renown/game-data.

import type { ResolvedPromo, Tentpole, XpromoSurface } from "@renown/game-data";
import { promoFor, TENTPOLES, XPROMO_SURFACES } from "@renown/game-data";

import { filledText, isRecord } from "@/lib/api-read";

export const TENTPOLES_PATH = "/api/renown/tentpoles";
export const XPROMO_CLICK_PATH = "/api/renown/xpromo/click";

/** Campaign ids: tentpole ids, `season-N-start` and `evergreen`. */
const CAMPAIGN = /^[a-z0-9-]{1,64}$/;

export function isXpromoSurface(value: unknown): value is XpromoSurface {
	return XPROMO_SURFACES.includes(value as XpromoSurface);
}

/** Only web addresses: a link from the API never runs script. */
function webUrl(value: unknown): string | null {
	if (typeof value !== "string") {
		return null;
	}
	try {
		const url = new URL(value);
		return url.protocol === "https:" || url.protocol === "http:" ? value : null;
	} catch {
		return null;
	}
}

/** The API path for what one surface shows now. */
export function surfacePromoPath(surface: XpromoSurface): string {
	return `${TENTPOLES_PATH}?surface=${encodeURIComponent(surface)}`;
}

/**
 * The API's `{ promo: { campaign, loud, headline, body, cta, url } | null }`
 * for one surface. Null: the surface shows nothing now. Undefined: the answer
 * is broken, and the caller keeps the bundled calendar's promo.
 */
export function parsePromo(
	value: unknown,
	surface: XpromoSurface
): ResolvedPromo | null | undefined {
	if (!(isRecord(value) && "promo" in value)) {
		return;
	}
	const { promo } = value;
	if (promo === null) {
		return null;
	}
	if (!isRecord(promo)) {
		return;
	}
	const campaign = filledText(promo.campaign);
	const headline = filledText(promo.headline);
	const body = filledText(promo.body);
	const cta = filledText(promo.cta);
	const url = webUrl(promo.url);
	if (
		!(campaign && CAMPAIGN.test(campaign) && headline && body && cta && url) ||
		typeof promo.loud !== "boolean"
	) {
		return;
	}
	return {
		campaign,
		copy: { body, cta, headline, surfaces: [surface], url },
		loud: promo.loud,
	};
}

/** What a surface shows without the API: the calendar bundled in the site. */
export function localPromo(
	surface: XpromoSurface,
	now: Date = new Date(),
	tentpoles: readonly Tentpole[] = TENTPOLES
): ResolvedPromo | null {
	return promoFor(surface, tentpoles, now);
}

/** The click report, sent as text so a beacon needs no preflight. */
export function xpromoClickBody(
	surface: XpromoSurface,
	campaign: string
): string {
	return JSON.stringify({ campaign, surface });
}

/** Where a closed banner is remembered: one key per campaign. */
export function xpromoDismissKey(campaign: string): string {
	return `renown.xpromo.dismissed.${campaign}`;
}
