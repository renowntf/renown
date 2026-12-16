// Which links stay in the tab. renown.tf, its field manual (docs.renown.tf)
// and every other renown.tf host are one product, and Titan.TF's sites
// (titan.tf, Attack on Teufort on aot.titan.tf, Alchemy) are ours too, as
// AOT's own rule has it: a link between any of them opens in the same tab, so
// Back works both ways. Only a third-party site (GitHub, Discord, Steam) may
// open a new tab. Every link that
// could leave the page asks here, on the site (apps/web) and in the manual
// (apps/fumadocs), so no own link gets target="_blank". No imports: the
// manual uses this file without the rest of the package.

/** Our own domains; every host under one is ours too. */
export const OWN_DOMAINS = ["renown.tf", "titan.tf"] as const;

const SCHEME = /^([a-z][a-z\d+.-]*):/i;
const TRAILING_DOT = /\.$/;

/** The props a new-tab link carries. */
export const NEW_TAB = {
	rel: "noopener noreferrer",
	target: "_blank",
} as const;

export type LinkTargetProps = typeof NEW_TAB | Record<string, never>;

function hostOf(origin: string): string | null {
	try {
		return new URL(origin).hostname.toLowerCase();
	} catch {
		return null;
	}
}

/** True for our domains, any host under one, and any extra host given (a
 * staging site's or the manual's own address, from its build settings). */
export function isOwnHost(
	host: string,
	alsoOwn: readonly string[] = []
): boolean {
	const name = host.toLowerCase().replace(TRAILING_DOT, "");
	if (OWN_DOMAINS.some((own) => name === own || name.endsWith(`.${own}`))) {
		return true;
	}
	return alsoOwn.some((origin) => hostOf(origin) === name);
}

/**
 * True only for a web address on another site's host. A path, a hash, a
 * query, any address of ours and any address with a non-web scheme
 * (mailto:, steam:) stay in the tab.
 */
export function opensNewTab(
	href: string | null | undefined,
	alsoOwn: readonly string[] = []
): boolean {
	const link = (href ?? "").trim();
	if (link === "") {
		return false;
	}
	const absolute = link.startsWith("//") ? `https:${link}` : link;
	const scheme = SCHEME.exec(absolute)?.[1]?.toLowerCase();
	if (scheme !== "http" && scheme !== "https") {
		return false;
	}
	const host = hostOf(absolute);
	return host !== null && !isOwnHost(host, alsoOwn);
}

/** The target and rel a link takes: none for our own sites, a new tab with
 * no opener for a third-party site. Spread onto the anchor. */
export function linkTargetProps(
	href: string | null | undefined,
	alsoOwn: readonly string[] = []
): LinkTargetProps {
	return opensNewTab(href, alsoOwn) ? NEW_TAB : {};
}
