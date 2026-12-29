// The addresses of the Mission workshop. Each mission has a short one: its
// page for everyone, and its editor for the maker. No markup, no browser.

const ID_LETTERS = "abcdefghijklmnopqrstuvwxyz0123456789";
const ID_LENGTH = 12;

/** A shared mission's own page. */
export function sharedMissionHref(id: string): string {
	return `/workshop/${id}`;
}

/** The maker's editor for a mission. */
export function missionEditHref(id: string): string {
	return `/workshop/edit/${id}`;
}

/** An id for a new mission (PLAYER_MISSION_ID in game-data). The browser
 * makes it, so a save sent twice makes one mission and not two. */
export function newMissionId(): string {
	let id = "";
	while (id.length < ID_LENGTH) {
		for (const byte of crypto.getRandomValues(new Uint8Array(ID_LENGTH))) {
			// 252 is the last multiple of 36 in a byte: every letter as likely.
			if (byte < 252 && id.length < ID_LENGTH) {
				id += ID_LETTERS[byte % ID_LETTERS.length];
			}
		}
	}
	return id;
}
