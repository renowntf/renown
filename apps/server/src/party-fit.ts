import type {
	PartyPlaylistId,
	PlaylistState,
	QueueSelection,
	ResolvedSelection,
} from "@renown/game-data";
import { entryPlaylistId, partyFit } from "@renown/game-data";

// Big Squad: which playlists a party of this size can queue for today. A
// party of 7 to 10 fits only a window that runs Big Squad (6 seats without
// it, Blitz never more than 6). The site greys the others out; this is the
// API's own check, so a party never waits for seats it cannot get.

export type FittedSelection =
	| {
			entryIds: readonly string[];
			ok: true;
			playlistIds: readonly PartyPlaylistId[];
	  }
	| { ok: false; reason: string };

/**
 * Whether two picks queue for the same: the same missions in any order, the
 * same kind of pick, and the same answer on games in progress (missing means
 * on).
 */
export function sameSelection(a: QueueSelection, b: QueueSelection): boolean {
	const ids = new Set(a.entryIds);
	const others = new Set(b.entryIds);
	return (
		a.pick === b.pick &&
		(a.joinInProgress !== false) === (b.joinInProgress !== false) &&
		ids.size === others.size &&
		[...ids].every((id) => others.has(id))
	);
}

/**
 * The resolved selection without the playlists the party does not fit
 * today, or the reason it fits none of them.
 */
export function fitSelection(
	wanted: Pick<ResolvedSelection, "entryIds" | "playlistIds">,
	states: readonly PlaylistState[],
	partySize: number
): FittedSelection {
	let reason: string | null = null;
	const playlistIds = wanted.playlistIds.filter((playlistId) => {
		const state = states.find((entry) => entry.playlist.id === playlistId);
		if (!state) {
			return false;
		}
		const fit = partyFit(
			{
				label: state.playlist.label,
				maxPlayers: state.playlist.maxPlayers,
				minPlayers: state.playlist.minPlayers,
				modifiers: state.current.modifiers,
			},
			partySize
		);
		// "Blitz: up to 6 mercs; your party has 7."
		reason ??= fit.reason
			? `${state.playlist.label}: ${fit.reason.charAt(0).toLowerCase()}${fit.reason.slice(1)}.`
			: null;
		return fit.ok;
	});
	if (playlistIds.length === 0) {
		return {
			ok: false,
			reason: reason ?? "None of the picked missions can be queued now.",
		};
	}
	const entryIds = wanted.entryIds.filter((id) => {
		const playlistId = entryPlaylistId(id);
		return playlistId !== undefined && playlistIds.includes(playlistId);
	});
	return { entryIds, ok: true, playlistIds };
}
