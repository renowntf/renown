// Where the stills of the robots' heads are served from, by the name of the
// look. It lives apart from robot-head-stills.ts, which works that name out
// of a robot's loadout and so needs the whole robot roster: the chat and the
// profile effects, on every page, only need an address.

/** Where the stills are served from. */
export const ROBOT_HEAD_STILLS_URL = "/assets/renown/robots/heads";

/** The stills' sizes in pixels, square: `list` for rows and tiles (up to 64
 * CSS pixels on a phone's screen), `large` for a head on its own. */
export const ROBOT_HEAD_STILL_PX = { large: 512, list: 192 } as const;
export type RobotHeadStillSize = keyof typeof ROBOT_HEAD_STILL_PX;

/** The still of a look. */
export function robotHeadStillUrl(
	look: string,
	size: RobotHeadStillSize = "list"
): string {
	return size === "large"
		? `${ROBOT_HEAD_STILLS_URL}/large/${look}.webp`
		: `${ROBOT_HEAD_STILLS_URL}/${look}.webp`;
}
