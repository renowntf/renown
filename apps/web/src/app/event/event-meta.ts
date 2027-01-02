// The words of /event for search engines and link previews. After the event
// the page opens Play (renown-portal.tsx), so its address must not keep
// inviting people to an event that is over: neutral words, the site's own
// share picture in place of the event's, and no place in search results.

import { pageMeta } from "@/lib/site";

/** The page's name once the event is over. */
const OVER_TITLE = "Holiday event";

/** The page's heading and its name in the breadcrumb for search engines. */
export function eventNames(running: boolean, title: string) {
	return running
		? { crumb: "Smissmas", heading: title }
		: { crumb: OVER_TITLE, heading: OVER_TITLE };
}

/** `title` is the event's own, which the open tab uses too (portal-routes.ts). */
export function eventMeta(running: boolean, title: string) {
	return running
		? pageMeta({
				description:
					"Renown's holiday event for TF2's Mann vs. Machine: Smissmas contracts, the Santa hat and every reward the event pays. Earned in play, never sold.",
				path: "/event",
				siteCard: false,
				title,
			})
		: pageMeta({
				description:
					"No holiday event is running on Renown right now. Co-op Mann vs. Machine for TF2 with seasons, contracts and medals goes on all year.",
				noIndex: true,
				path: "/event",
				title: OVER_TITLE,
			});
}
