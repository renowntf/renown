/**
 * Frame protection for every renown.tf page. No page of the site may load
 * inside another site's frame: the session cookie is SameSite=None (it is
 * shared with api.renown.tf), so a framed page would act as the signed-in
 * player, and one-press actions (the Discord link on /account/discord, among
 * others) could be clickjacked. Nothing legitimate frames the site; list a
 * host in frame-ancestors here if that ever changes.
 *
 * Sent by next.config.ts headers() on every address.
 */
export const FRAME_HEADERS = [
	{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
	{ key: "X-Frame-Options", value: "SAMEORIGIN" },
] as const;

/** The headers() rule: every address of the web app. */
export const FRAME_HEADERS_RULE = {
	headers: [...FRAME_HEADERS],
	source: "/:path*",
};
