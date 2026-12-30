// The visit counters on the live site's pages. Our own checks open those pages
// many times a day, and none of that is a merc: every browser a tool opens on
// the live site gets NO_COUNTERS, so the counters' scripts never load there.
// Not site-speed.ts: a page without them is lighter than the one it measures.
//
// The name starts with site-shots because the Site shots workflow copies only
// those files; the Push check workflow lists this one by name.

const HOSTS = ["static.cloudflareinsights.com", "data.amajor.ai"];

/** For Chrome's --host-resolver-rules. Chrome listens to one such flag only,
 * the last: a browser with rules of its own takes these in the same flag. */
export const NO_COUNTERS = HOSTS.map((host) => `MAP ${host} ~NOTFOUND`).join(", ");

/** Whether an address is a counter's: that it did not load is no fault. */
export function isCounter(url) {
	return HOSTS.some((host) => url.startsWith(`https://${host}/`));
}
