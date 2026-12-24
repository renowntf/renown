// The requests the API holds open on purpose: event streams, and the game
// servers' polls for chat lines and for staff changes (up to 25 seconds).
import { endHeldChatPolls } from "./chat/chat-game";
import { closeAllStreams } from "./events/streams";
import { announceStaffChange } from "./staff-push";

/**
 * Answers all of them now: the API is stopping. A held request keeps the old
 * API up for the whole stop grace, and a deploy makes everybody wait that
 * much longer.
 */
export function endHeldRequests(): void {
	closeAllStreams();
	endHeldChatPolls();
	// A woken staff poll reads the list again and answers "not changed".
	announceStaffChange();
}
