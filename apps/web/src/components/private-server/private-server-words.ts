// What /private says about a private server, from the API's answer.

import {
	PRIVATE_SERVER_IDLE_MINUTES,
	type PrivateServerAnswer,
	type PrivateServerPerson,
	type PrivateServerView,
} from "@renown/game-data";

import type { PrivateServerChange } from "./private-server-api";

/** While the game server still has to hear of it: it asks every 30 s. */
const SOON_MS = 4000;
const IDLE_MS = 20_000;

/** How long until the page asks again. */
export function askAgainMs(answer: PrivateServerAnswer | null): number {
	const waiting =
		(answer?.server && !answer.server.ready) ||
		answer?.invited.some((invite) => !invite.ready);
	return waiting ? SOON_MS : IDLE_MS;
}

/** Whether the host may change who is on the list of this server. */
export function takesMercs(
	server: PrivateServerView | null | undefined
): server is PrivateServerView {
	return Boolean(server) && !server?.closing;
}

/** Whether an answer shows that a change was made. */
export function changeMade(
	change: PrivateServerChange,
	{ server }: PrivateServerAnswer
): boolean {
	const open = takesMercs(server);
	if (change.path !== "/list") {
		return change.path === "/open" ? open : !open;
	}
	const listed = new Set(server?.allow.map((person) => person.steamId));
	const { add = [], remove = [] } = change.body;
	return (
		open &&
		add.every((steamId) => listed.has(steamId)) &&
		!remove.some((steamId) => listed.has(steamId))
	);
}

/** A merc by name, or by Steam ID when Renown does not know them. */
export function personName({ name, steamId }: PrivateServerPerson): string {
	return name ?? steamId;
}

/** Where the host's server stands, in one line. */
export function serverWords(server: PrivateServerView): string {
	if (server.closing) {
		return "Closing. It goes back to the public servers when the run in progress is over.";
	}
	if (!server.ready) {
		return "Getting it ready. This takes up to a minute.";
	}
	return `Only the mercs on your list can join. It closes by itself when nobody has been on it for ${PRIVATE_SERVER_IDLE_MINUTES} minutes.`;
}

/**
 * Why a server the host had is gone from the answer. `closed` is true when
 * the host closed it just now. Null when there is nothing to tell.
 */
export function goneWords(
	before: PrivateServerView | null,
	after: PrivateServerAnswer,
	closed = false
): string | null {
	if (!before || after.server) {
		return null;
	}
	if (closed || before.closing) {
		return "Your private server is closed.";
	}
	if (!before.ready) {
		return after.pass
			? "That server could not be made private. Open another one."
			: null;
	}
	return "Your private server went back to the public servers.";
}
