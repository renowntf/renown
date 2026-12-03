// The Smissmas palette: an ink outline, flat RED, green and gold, the cream of
// the Mann Co. paper and a brass rim. Shared by the emblems (smissmas-art.tsx)
// and the medals, stamps and rewards (smissmas-medals.tsx).

import type { SmissmasEmblem } from "@renown/game-data";

export const CREAM = "#f6ecd2";
export const INK = "#2a1a12";
export const RED = "#b8383b";
export const RED_DARK = "#7e2527";
export const GREEN = "#4c6b22";
export const GREEN_DARK = "#2f4516";
export const GOLD = "#e7b53b";
export const GOLD_DARK = "#a97a1f";
export const BRASS = ["#f3d58a", "#c08a2e", "#6f4713"] as const;

/** Emblems that read better on a RED ground than on the green one. */
const ON_RED: ReadonlySet<SmissmasEmblem> = new Set(["tree", "snowflake"]);

/** The ground and its shade an emblem sits on. */
export function groundOf(emblem: SmissmasEmblem): readonly [string, string] {
	return ON_RED.has(emblem) ? [RED, RED_DARK] : [GREEN, GREEN_DARK];
}
