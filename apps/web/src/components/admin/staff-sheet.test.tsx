import { beforeAll, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type * as PlayModule from "../workshop/mission-play";
import type * as QueueModule from "./review-queue";
import type * as SheetModule from "./staff-sheet";

// A sheet whose answer is on its way: no button closes it, so a refusal is
// always read. Example data only.

const nothing = () => undefined;
const CLOSED_BUTTON = /<button[^>]* disabled=""/g;
const BUTTON = /<button/g;

let play: typeof PlayModule;
let queue: typeof QueueModule;
let sheet: typeof SheetModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	sheet = await import("./staff-sheet");
	queue = await import("./review-queue");
	play = await import("../workshop/mission-play");
}, 30_000);

/** How many buttons a sheet has, and how many of them do nothing now. */
function buttons(html: string): [number, number] {
	return [
		html.match(BUTTON)?.length ?? 0,
		html.match(CLOSED_BUTTON)?.length ?? 0,
	];
}

const question = (busy: boolean) =>
	renderToStaticMarkup(
		<sheet.StaffQuestion
			act="Take down"
			busy={busy}
			look="red"
			onAct={nothing}
			onClose={nothing}
			title="Take it down?"
		/>
	);

const answer = (busy: boolean, problem: string | null = null) =>
	renderToStaticMarkup(
		<queue.AnswerCard
			accept={false}
			acceptNote=""
			busy={busy}
			name="Example Merc"
			onClose={nothing}
			onReason={nothing}
			onSubmit={nothing}
			problem={problem}
			reason="An example reason."
		/>
	);

const mission = (busy: boolean) =>
	renderToStaticMarkup(
		<play.AskSheet
			busy={busy}
			go="Start the mission"
			onClose={nothing}
			onGo={() => Promise.resolve(null)}
			title="Example mission"
		>
			<p>Takes a server.</p>
		</play.AskSheet>
	);

describe("a sheet that sent something", () => {
	test("cannot be closed before the answer came", () => {
		for (const show of [question, answer, mission]) {
			expect(buttons(show(true))).toEqual([2, 2]);
		}
	});

	test("closes again after it, with the refusal in it", () => {
		for (const show of [question, answer, mission]) {
			expect(buttons(show(false))).toEqual([2, 0]);
		}
		expect(answer(false, "Somebody else answered it.")).toContain(
			'role="alert">Somebody else answered it.</p>'
		);
	});
});
