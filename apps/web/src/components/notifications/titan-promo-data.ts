// The Titan.TF strip in the announcement area: Renown is the PvE side, Titan
// the PvP, fun modes and hangout side, and each site points at the other.
// Kept apart from the Alchemy cross-promo (`xpromo`): no API, no calendar,
// just this copy, its link and the rule for when it shows. No markup here, so
// all of it can be tested on its own.

/** The off switch. Set to false to take the strip down everywhere. */
export const TITAN_PROMO_ENABLED = true;

export interface TitanPromoCopy {
	body: string;
	cta: string;
	/** The small tag at the left of the strip. */
	tag: string;
	title: string;
}

export const TITAN_PROMO_COPY: TitanPromoCopy = {
	body: "Our sister community for PvP, fun modes and hanging out.",
	cta: "Visit Titan",
	tag: "Titan.TF",
	title: "Want PvP?",
};

export const TITAN_URL = "https://titan.tf/";

/** Renown's tracking tags, in the order they appear in the link. */
export const TITAN_UTM: readonly (readonly [string, string])[] = [
	["utm_source", "renown"],
	["utm_medium", "banner"],
	["utm_campaign", "sister-community"],
];

/** The Titan link with Renown's tracking tags. */
export function titanPromoUrl(base: string = TITAN_URL): string {
	const url = new URL(base);
	for (const [name, value] of TITAN_UTM) {
		url.searchParams.set(name, value);
	}
	return url.toString();
}

/**
 * A short stamp of the copy and link. A closed strip is remembered under it,
 * so new copy shows again to people who closed the old one.
 */
export function titanPromoVersion(
	copy: TitanPromoCopy = TITAN_PROMO_COPY,
	url: string = titanPromoUrl()
): string {
	const text = [copy.tag, copy.title, copy.body, copy.cta, url].join("\n");
	// A plain string hash, kept below 2^31 so it stays exact: small, stable
	// and enough to tell two versions apart.
	let hash = 7;
	for (let index = 0; index < text.length; index += 1) {
		hash = (hash * 31 + text.charCodeAt(index)) % 2_147_483_647;
	}
	return hash.toString(36);
}

/** Where a closed strip is remembered: one key per copy version. */
export function titanPromoDismissKey(
	version: string = titanPromoVersion()
): string {
	return `renown.titan-promo.dismissed.${version}`;
}

/** What the dismiss key holds once the strip is closed. */
export const TITAN_PROMO_DISMISSED = "1";

/**
 * Shown while switched on and not closed for this copy. Signed in or not
 * makes no difference. `stored` is what the dismiss key holds, or null.
 */
export function showTitanPromo(
	enabled: boolean,
	stored: string | null
): boolean {
	return enabled && stored !== TITAN_PROMO_DISMISSED;
}

/** The mark on <html> for a strip closed in this browser (titan-promo.css). */
export const TITAN_PROMO_CLOSED_MARK = "data-titan-closed";

/**
 * A line for the top of the page (layout.tsx): when the strip was closed in
 * this browser it marks <html> before anything is drawn, so the server's
 * strip never shows and nothing moves when the page's code takes over.
 */
export function titanPromoClosedScript(
	key: string = titanPromoDismissKey()
): string {
	return `try{if(localStorage.getItem(${JSON.stringify(key)})===${JSON.stringify(TITAN_PROMO_DISMISSED)})document.documentElement.setAttribute(${JSON.stringify(TITAN_PROMO_CLOSED_MARK)},"")}catch(e){}`;
}
