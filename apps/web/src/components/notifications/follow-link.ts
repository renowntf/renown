// Where a notice's or an announcement's link leads.

import { leavesSite } from "../../lib/site";
import { asksForChat } from "../chat/chat-view";
import { chatActions } from "../chat/use-chat";
import { safeLink } from "./notification-view";

/** Opens a link: the chat on this page, a hash on this page, a page of the
 * site, the manual in this tab, or a third-party site in a new tab. */
export function followLink(
	link: string | null,
	navigate: (path: string) => void
) {
	const target = safeLink(link);
	if (!target) {
		return;
	}
	const url = new URL(target, window.location.origin);
	if (url.origin !== window.location.origin) {
		if (leavesSite(url.toString())) {
			window.open(url.toString(), "_blank", "noopener");
		} else {
			window.location.assign(url.toString());
		}
		return;
	}
	// The chat is on every page: it opens here, and the page stays.
	if (asksForChat(url.search)) {
		chatActions.setOpen(true);
		return;
	}
	if (
		url.pathname === window.location.pathname &&
		url.search === window.location.search
	) {
		if (url.hash) {
			window.location.hash = url.hash;
		}
		return;
	}
	navigate(`${url.pathname}${url.search}${url.hash}`);
}
