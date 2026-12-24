import { CHAT_EVENTS, chatName, chatSourceTag } from "@renown/game-data";
import type { Db } from "mongodb";

import type { StoredServerHeartbeat } from "../domain";
import { eventBus } from "../events";
import { readServerAccess } from "../server-access-store";
import {
	type ChatLineWithLook,
	type ChatLook,
	readChatAfter,
} from "./chat-store";

// The game servers' side of the global chat (routes/chat-game.ts): a line
// as a game server shows it, and the one request each server holds open for
// the lines the others write. A held request is not a poll on a timer: it
// answers the moment a line is written (the event bus tells it), or empty
// after `holdMs`, and the server then asks again.

/**
 * A chat line as a game server prints it: one row of plain text, and the
 * writer's look when their server sent one.
 */
export interface ChatGameLine extends ChatLook {
	id: string;
	/** The writer's name; empty for a system line. */
	name: string;
	/** "Web" or the name of the server it was written on. */
	source: string;
	system: boolean;
	text: string;
}

export interface ChatGamePage {
	/** The id to send as `after` with the next request. */
	last: string;
	lines: ChatGameLine[];
}

/** Lines one answer carries at most; the rest come with the next request. */
const PAGE = 20;

export const chatGameTuning = {
	/** How long a request is held with nothing to say. */
	holdMs: 25_000,
};

/** The held request of each server, by server id: how to end it. */
const held = new Map<string, () => void>();

/** How many requests are held now (tests). */
export function heldChatPolls(): number {
	return held.size;
}

/**
 * Answers every held request now, empty: the API is stopping. Otherwise one
 * held request keeps the old API up for the whole stop grace, and a deploy
 * makes everybody wait that much longer.
 */
export function endHeldChatPolls(): void {
	for (const end of [...held.values()]) {
		end();
	}
}

/** What a line from a private server shows in place of its name. */
const PRIVATE_SERVER = "Private server";

/**
 * The name and map a line from a game server shows: as its heartbeat stored
 * them, or nothing of either for a private server, which the site leaves
 * out of every list (server-access-store.ts).
 */
export async function chatServerPlace(
	db: Db,
	serverId: string
): Promise<{ label: string; map: string }> {
	const [server, access] = await Promise.all([
		db
			.collection<StoredServerHeartbeat>("renown_server_heartbeats")
			.findOne({ serverId }, { projection: { label: 1, map: 1 } }),
		readServerAccess(db, serverId),
	]);
	if (access.private) {
		return { label: PRIVATE_SERVER, map: "" };
	}
	return {
		label: chatName(server?.label ?? "", serverId),
		map: typeof server?.map === "string" ? server.map : "",
	};
}

/** In-game chat has no line breaks: they become spaces. */
export function chatGameLine(line: ChatLineWithLook): ChatGameLine {
	return {
		...line.look,
		id: line.id,
		name: line.author?.name ?? "",
		source: chatSourceTag(line.source),
		system: line.kind === "system",
		text: line.text.replace(/\s+/g, " ").trim(),
	};
}

/**
 * The lines after `after` for one game server, its own left out. With none
 * to give, the request is held until a line is written, `holdMs` passed,
 * the server hung up (`signal`), or the same server asked again.
 */
export async function holdChatPoll(
	db: Db,
	serverId: string,
	after: string,
	signal: AbortSignal
): Promise<ChatGamePage> {
	let over = signal.aborted;
	let written = false;
	let wake = () => {};
	const end = () => {
		over = true;
		wake();
	};
	// One held request per server: a new one ends the one before it.
	held.get(serverId)?.();
	held.set(serverId, end);
	const timer = setTimeout(end, chatGameTuning.holdMs);
	signal.addEventListener("abort", end, { once: true });
	// Not counted as a reader of the chat: it is a server, not a merc.
	const subscription = eventBus().subscribe(
		["chat"],
		(event) => {
			if (event.type === CHAT_EVENTS.line) {
				written = true;
				wake();
			}
		},
		{ uncounted: true }
	);
	try {
		let last = after;
		for (;;) {
			written = false;
			const page = await readChatAfter(db, last, serverId, PAGE);
			last = page.last;
			if (page.lines.length > 0 || over) {
				return { last, lines: page.lines.map(chatGameLine) };
			}
			if (!written) {
				await new Promise<void>((resolve) => {
					wake = resolve;
				});
			}
		}
	} finally {
		clearTimeout(timer);
		signal.removeEventListener("abort", end);
		subscription.unsubscribe();
		if (held.get(serverId) === end) {
			held.delete(serverId);
		}
	}
}
