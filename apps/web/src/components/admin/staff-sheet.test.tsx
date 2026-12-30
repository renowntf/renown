import { beforeAll, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type * as PlayModule from "../workshop/mission-play";
import type * as MuteModule from "./admin-mute-sheet";
import type * as BanModule from "./admin-staff-ban-form";
import type * as AdminModule from "./admin-staff-forms";
import type * as PassModule from "./pass-sheet";
import type * as QueueModule from "./review-queue";
import type * as SheetModule from "./staff-sheet";

// A sheet whose answer is on its way: no button closes it, so a refusal is
// always read. Example data only.

const nothing = () => undefined;
const CLOSED_BUTTON = /<button[^>]* disabled=""/g;
const BUTTON = /<button/g;

let admin: typeof AdminModule;
let ban: typeof BanModule;
let mute: typeof MuteModule;
let pass: typeof PassModule;
let play: typeof PlayModule;
let queue: typeof QueueModule;
let sheet: typeof SheetModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	sheet = await import("./staff-sheet");
	queue = await import("./review-queue");
	play = await import("../workshop/mission-play");
	mute = await import("./admin-mute-sheet");
	pass = await import("./pass-sheet");
	ban = await import("./admin-staff-ban-form");
	admin = await import("./admin-staff-forms");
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

const passCard = (busy: boolean) => (
	<pass.PassCard
		busy={busy}
		days="30"
		holds={false}
		name="Example Merc"
		onClose={nothing}
		onDays={nothing}
		onReason={nothing}
		onSubmit={nothing}
		reason=""
		refusal={null}
	/>
);

const muteCard = (busy: boolean, longer: string | null = null) => (
	<mute.MuteCard
		busy={busy}
		length="60"
		onClose={nothing}
		onLength={nothing}
		onReason={nothing}
		onSubmit={nothing}
		problem={longer && "They are muted for longer already."}
		reason="Example"
		replaces={longer !== null}
		standing={longer}
		target={{ name: "Example Merc", steamId: "76561198000000002" }}
	/>
);

const passing = (busy: boolean) => renderToStaticMarkup(passCard(busy));

const banning = (busy: boolean) =>
	renderToStaticMarkup(
		<ban.StaffBanForm
			onCancel={nothing}
			onDone={nothing}
			onSaving={nothing}
			saving={busy}
			servers={[]}
		/>
	);

const adding = (busy: boolean) =>
	renderToStaticMarkup(
		<admin.StaffAdminForm
			admin={null}
			onCancel={nothing}
			onDone={nothing}
			onListed={nothing}
			onSaving={nothing}
			saving={busy}
			servers={[]}
			you={{ flags: "z", name: "Example Owner", role: "owner", steamId: null }}
		/>
	);

const SHEETS = [question, answer, mission, passing, banning, adding];

describe("a sheet that sent something", () => {
	test("cannot be closed before the answer came", () => {
		for (const show of SHEETS) {
			expect(buttons(show(true))).toEqual([2, 2]);
		}
		// The length of a mute is a button too.
		expect(buttons(renderToStaticMarkup(muteCard(true)))).toEqual([3, 3]);
	});

	test("closes again after it, with the refusal in it", () => {
		for (const show of SHEETS) {
			expect(buttons(show(false))).toEqual([2, 0]);
		}
		expect(buttons(renderToStaticMarkup(muteCard(false)))).toEqual([3, 0]);
		expect(answer(false, "Somebody else answered it.")).toContain(
			'role="alert">Somebody else answered it.</p>'
		);
	});
});

describe("the mute sheet", () => {
	test("shows a longer mute it was refused over, and asks to replace it", () => {
		const first = renderToStaticMarkup(muteCard(false));
		expect(first).toContain(">Mute Example Merc</button>");
		const standing = "Banned from chat, by Example Admin. Reason: Example";
		const refused = renderToStaticMarkup(muteCard(false, standing));
		expect(refused).toContain(standing);
		expect(refused).toContain(
			'role="alert">They are muted for longer already.'
		);
		expect(refused).toContain(">Replace it</button>");
	});
});
