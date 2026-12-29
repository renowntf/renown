import { afterEach, beforeAll, describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import {
	answer,
	fakeEntitiesModule,
	fakeSharedModule,
	forgetAnswers,
	only,
	openMercs,
} from "../board-answers-fake";
import type * as StoreModule from "../records-gate-store";
import type * as ProfileModule from "./lineup-profile";
import type { LineupAction, LineupMerc } from "./lineup-types";

// A name in the lineup leads to that merc's profile (#245). Example data only.

const MERC = "76561198000009002";
const PROFILE = `/records/player/${MERC}`;

let store: typeof StoreModule;
let profile: typeof ProfileModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	const shared = await import("../shared-answer");
	mock.module("../shared-answer", () => fakeSharedModule(shared));
	const entities = await import("../board-entities-store");
	mock.module("../board-entities-store", () => fakeEntitiesModule(entities));
	store = await import("../records-gate-store");
	profile = await import("./lineup-profile");
});

afterEach(forgetAnswers);

const KICK: LineupAction = {
	danger: true,
	key: "kick",
	label: "Kick from party",
	run: () => undefined,
};

function merc(over: Partial<LineupMerc> = {}): LineupMerc {
	return {
		classId: "medic",
		displayName: "Example Gray",
		key: "gray",
		steamId: MERC,
		...over,
	};
}

/** The merc has a profile to open. */
function withProfile() {
	answer(store.gateRead, only("timer"));
	openMercs(MERC);
}

function name(who: LineupMerc): string {
	const { MercName } = profile;
	return renderToStaticMarkup(
		<MercName look={{ displayName: who.displayName }} merc={who} />
	);
}

function menu(who: LineupMerc): string {
	function Probe() {
		const actions = profile.useMercActions(who) ?? [];
		return <>{actions.map((action) => action.label).join(", ")}</>;
	}
	return renderToStaticMarkup(<Probe />);
}

describe("a merc's name in the lineup", () => {
	test("is the link to their profile", () => {
		withProfile();
		expect(name(merc())).toContain(`href="${PROFILE}"`);
		expect(name(merc({ actions: [] }))).toContain(`href="${PROFILE}"`);
	});

	test("is plain text for a bot and for a merc with no profile", () => {
		expect(name(merc())).not.toContain("<a ");
		withProfile();
		for (const who of [
			merc({ steamId: null }),
			merc({ steamId: undefined }),
			merc({ steamId: "76561198000009003" }),
		]) {
			expect(name(who)).not.toContain("<a ");
			expect(name(who)).toContain("Example Gray");
		}
	});

	test("stays under a plate that is a menu, which has the profile instead", () => {
		withProfile();
		const led = merc({ actions: [KICK] });
		expect(name(led)).not.toContain("<a ");
		expect(menu(led)).toBe("Open profile, Kick from party");
	});

	test("a menu keeps only its own lines where there is no profile", () => {
		expect(menu(merc({ actions: [KICK] }))).toBe("Kick from party");
		withProfile();
		expect(menu(merc({ actions: [KICK], steamId: null }))).toBe(
			"Kick from party"
		);
	});

	test("a plate without a menu does not get one for the profile", () => {
		withProfile();
		expect(menu(merc())).toBe("");
		expect(menu(merc({ actions: [] }))).toBe("");
	});
});
