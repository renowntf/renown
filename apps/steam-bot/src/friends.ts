// The bot account's friend list, as steam-user tells it. The list comes some
// time after the sign-in, and is not to be trusted once the connection is
// lost: until the next one is here, nobody can be called "not a friend".

/** EFriendRelationship. */
const FRIEND = 3;
const REQUEST_RECIPIENT = 2;

interface SteamId {
	getSteamID64(): string;
}

/** What this file reads of steam-user. */
export interface FriendSource {
	myFriends?: Record<string, number>;
	on(event: "friendsList" | "disconnected" | "error", listener: () => void): unknown;
	on(
		event: "friendRelationship",
		listener: (steamId: SteamId, relation: number) => void
	): unknown;
}

export interface Friends {
	isFriend(steamId: string): boolean;
	isKnown(): boolean;
}

/** Follows the list. `onRequest` hears every friend request: the ones that
 * waited while the bot was away, and each new one. */
export function followFriends(
	steam: FriendSource,
	onRequest: (steamId: string) => void
): Friends {
	let known = false;
	const lose = () => {
		known = false;
	};
	steam.on("friendsList", () => {
		known = true;
		for (const [steamId, relation] of Object.entries(steam.myFriends ?? {})) {
			if (relation === REQUEST_RECIPIENT) {
				onRequest(steamId);
			}
		}
	});
	steam.on("friendRelationship", (steamId, relation) => {
		if (relation === REQUEST_RECIPIENT) {
			onRequest(steamId.getSteamID64());
		}
	});
	steam.on("disconnected", lose);
	steam.on("error", lose);
	return {
		isFriend: (steamId) => steam.myFriends?.[steamId] === FRIEND,
		isKnown: () => known,
	};
}
