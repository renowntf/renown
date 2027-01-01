import type { TfLoadout } from "@renown/game-data";

/** The TF2 loadouts read on this page (use-tf-loadouts.ts), by Steam id. A
 * Refresh of your own (use-tf-loadout.ts) empties it. */
export const keptTfLoadouts = new Map<string, Promise<TfLoadout | null>>();
