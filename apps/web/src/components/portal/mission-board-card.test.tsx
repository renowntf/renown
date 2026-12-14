import { beforeAll, describe, expect, test } from "bun:test";
import { getPlaylistStates } from "@renown/game-data";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { boardRows } from "../board-view";
import type { BoardPicks, Card as CardType } from "./mission-board-card";

// Jia Wei, 13 Dec 2026: clicking a map stamp in the mission picker chose it
// and closed the sheet, and with nothing ticked the queue then drew that
// mission, so a click queued the map. A stamp with a usable Queue tick now
// flips that tick and stays on the board, and the stamp and its box always
// agree. Example data only: a fixed day of the schedule.

let Card: typeof CardType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ Card } = await import("./mission-board-card"));
}, 30_000);

const ROWS = boardRows(
	getPlaylistStates(new Date("2026-12-09T08:00:00.000Z")),
	[],
	new Set()
);
const ROW = ROWS[0];
if (!ROW) {
	throw new Error("The example day has no missions");
}
const ID = ROW.entry.id;

function picksFor(
	over: Partial<BoardPicks>,
	toggles: [string, boolean][]
): BoardPicks {
	return {
		atLimit: false,
		available: [ID],
		ids: [],
		locked: false,
		mark: () => null,
		onToggle: (entryId, on) => toggles.push([entryId, on]),
		onToggleMany: () => undefined,
		outgrown: [],
		shut: new Map(),
		want: null,
		wanters: () => [],
		...over,
	};
}

/** The stamp's button: the first child of the card's list item. */
function stamp(element: ReactElement): ReactElement<{
	"aria-pressed": boolean;
	className: string;
	onClick: () => void;
}> {
	const { children } = (element as ReactElement<{ children: unknown[] }>).props;
	return children[0] as ReturnType<typeof stamp>;
}

function card(chosen: boolean, picks: BoardPicks | null, chose: string[]) {
	return (Card as (props: Parameters<typeof Card>[0]) => ReactElement)({
		chosen,
		flat: false,
		now: 0,
		onChoose: (entryId) => chose.push(entryId),
		picks,
		row: ROW as NonNullable<typeof ROW>,
	});
}

describe("a stamp click on the mission board", () => {
	test("with a usable tick it ticks, and does not choose or close", () => {
		const toggles: [string, boolean][] = [];
		const chose: string[] = [];
		stamp(card(false, picksFor({}, toggles), chose)).props.onClick();
		expect(toggles).toEqual([[ID, true]]);
		expect(chose).toEqual([]);
	});

	test("on a ticked stamp it unticks", () => {
		const toggles: [string, boolean][] = [];
		const chose: string[] = [];
		stamp(card(false, picksFor({ ids: [ID] }, toggles), chose)).props.onClick();
		expect(toggles).toEqual([[ID, false]]);
		expect(chose).toEqual([]);
	});

	test("the stamp's pressed look follows the tick, not the chosen mission", () => {
		const ticked = stamp(card(false, picksFor({ ids: [ID] }, []), []));
		expect(ticked.props["aria-pressed"]).toBe(true);
		expect(ticked.props.className).toContain("is-on");
		const chosenOnly = stamp(card(true, picksFor({}, []), []));
		expect(chosenOnly.props["aria-pressed"]).toBe(false);
		expect(chosenOnly.props.className).not.toContain("is-on");
	});

	test("locked (a member, or in the queue) it only shows the mission", () => {
		const toggles: [string, boolean][] = [];
		const chose: string[] = [];
		const element = card(true, picksFor({ locked: true }, toggles), chose);
		expect(stamp(element).props["aria-pressed"]).toBe(true);
		stamp(element).props.onClick();
		expect(toggles).toEqual([]);
		expect(chose).toEqual([ID]);
	});

	test("too small for the party, or without a queue, it only shows the mission", () => {
		for (const picks of [picksFor({ available: [] }, []), null]) {
			const chose: string[] = [];
			stamp(card(false, picks, chose)).props.onClick();
			expect(chose).toEqual([ID]);
		}
	});

	test("the card still renders its Queue box", () => {
		const html = renderToStaticMarkup(
			card(false, picksFor({ ids: [ID] }, []), [])
		);
		expect(html).toContain('aria-pressed="true"');
		expect(html).toContain('type="checkbox"');
		expect(html).toContain("checked");
	});
});
