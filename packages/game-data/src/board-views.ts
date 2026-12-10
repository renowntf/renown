// The views inside a board page and the kinds each one shows (board-kinds.ts):
// the Records hub's views, the Stats sub-tabs and the level boards. A view,
// its tab and its link show only while one of its kinds has rows; a page
// whose views are all closed is closed too. Read by the site's pickers and
// by boardPathOpen (board-open.ts), so a tab and its link always agree.

import { type BoardKindId, type BoardKinds, kindsOfPage } from "./board-kinds";
import type { LevelBoardScope } from "./level-boards";

/** A view and the kinds of data it shows. */
export interface BoardView<T extends string = string> {
	id: T;
	kinds: readonly BoardKindId[];
}

/** The Records hub's views, in the order the hub lists them. Missions opens
 *  with a time: its Latest records side board alone would only repeat the
 *  Recent records view. */
export const RECORDS_VIEWS = [
	{ id: "missions", kinds: ["timer"] },
	{ id: "maps", kinds: ["runs"] },
	{ id: "ranking", kinds: ["timer"] },
	{ id: "recent", kinds: ["timerFeed"] },
	{ id: "gauntlet", kinds: ["gauntlet"] },
] as const satisfies readonly BoardView[];
export type RecordsHubView = (typeof RECORDS_VIEWS)[number]["id"];

export const RECORDS_VIEW_IDS: readonly RecordsHubView[] = RECORDS_VIEWS.map(
	(view) => view.id
);

export function isRecordsHubView(value: unknown): value is RecordsHubView {
	return (RECORDS_VIEW_IDS as readonly unknown[]).includes(value);
}

/** The Stats sub-tabs. The time trials and the wall of maps live on
 *  Records alone. Achievements shows with Stats itself. MvM stats holds the
 *  TF2 MvM scoreboard totals: yours, all mercs' and the stat boards. */
export const STATS_VIEWS = [
	{
		id: "boards",
		kinds: ["leaderboards", "levels", "weapons", "servers", "runs"],
	},
	{ id: "mvm", kinds: ["mvmStats"] },
	{ id: "achievements", kinds: kindsOfPage("stats") },
	{ id: "classes", kinds: ["levels"] },
] as const satisfies readonly BoardView[];
export type StatsSubTab = (typeof STATS_VIEWS)[number]["id"];

/** The kind of each level board: class levels or weapon levels. */
export const LEVEL_SCOPE_KINDS: Readonly<Record<LevelBoardScope, BoardKindId>> =
	{
		class: "levels",
		classes: "levels",
		quartermaster: "weapons",
		weapon: "weapons",
	};

/** True while one of the view's kinds has rows. */
export function viewOpen(view: BoardView, kinds: BoardKinds): boolean {
	return view.kinds.some((kind) => kinds[kind]);
}

/** The views that are open now, in their order. */
export function openViews<T extends string>(
	views: readonly BoardView<T>[],
	kinds: BoardKinds
): T[] {
	return views.filter((view) => viewOpen(view, kinds)).map((view) => view.id);
}

/** The option to show: the one asked for while it is open, else the first
 *  open one, else null (there is nothing to show). */
export function pickShown<T>(open: readonly T[], wanted: T): T | null {
	return open.includes(wanted) ? wanted : (open[0] ?? null);
}

/** The view to show, by its kinds (pickShown). */
export function shownView<T extends string>(
	views: readonly BoardView<T>[],
	kinds: BoardKinds,
	wanted: T
): T | null {
	return pickShown(openViews(views, kinds), wanted);
}

/** A picker earns its place with two options or more: with one, the board
 *  it leads to is all there is, and with none there is no board. */
export function pickerShown(options: readonly unknown[]): boolean {
	return options.length > 1;
}
