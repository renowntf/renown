// Birthdays in the mock API (see dev-mock-api.ts and game-data birthdays.ts).
// EXAMPLE DATA ONLY: the example merc's birthday, cake and friends are made
// up for previews. Nothing of it may reach the app.
//
//   MOCK_BIRTHDAY=today    (default) the example merc's birthday is today,
//                          the crate is waiting and three slices are in
//   MOCK_BIRTHDAY=opened   as today, with the crate opened and a whole cake
//   MOCK_BIRTHDAY=soon     the birthday is in 12 days
//   MOCK_BIRTHDAY=unset    no birthday given yet
//   MOCK_BIRTHDAY=closed   answer 404, as an API from before birthdays does
//
// One example friend has a birthday today, one in three days, one in twenty.

import type {
	Birthday,
	BirthdayFriend,
	BirthdayStatus,
	CakeSlice,
} from "../packages/game-data/src/index";
import {
	BIRTHDAY_BOOST_HOURS,
	BIRTHDAY_CHANGE_DAYS,
	CAKE_SLICES,
	CAKE_WRAPS,
	cleanBirthday,
	cleanCakeWrap,
	giftState,
	isBirthdayWeek,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import { DAY, HOUR } from "./dev-mock/time";
import { EXAMPLE_MERC } from "./dev-mock-examples";

const mode = process.env.MOCK_BIRTHDAY ?? "today";

/** The date `days` from now, as a birthday. */
function dayFromNow(days: number): Birthday {
	const at = new Date(Date.now() + days * DAY);
	return { day: at.getUTCDate(), month: at.getUTCMonth() + 1 };
}

const SLICE_NAMES = [
	"Example Heavy",
	"Example Medic",
	"Example Engie",
	"Example Scout",
	"Example Demo",
	"Example Pyro",
	"Example Sniper",
	"Example Spy",
];

function slices(count: number): CakeSlice[] {
	return SLICE_NAMES.slice(0, count).map((fromName, index) => ({
		at: new Date(Date.now() - (count - index) * HOUR).toISOString(),
		fromName,
		fromSteamId: `7656119800000010${index}`,
		// The first is on the cake already; the rest wait in their paper.
		unwrappedAt:
			index === 0 || mode === "opened"
				? new Date(Date.now() - HOUR).toISOString()
				: null,
		wrap: CAKE_WRAPS[index % CAKE_WRAPS.length] ?? null,
	}));
}

const friends: BirthdayFriend[] = [
	{
		avatar: null,
		birthday: dayFromNow(0),
		name: "Example Soldier",
		sliceSent: false,
		steamId: "76561198000000201",
	},
	{
		avatar: null,
		birthday: dayFromNow(3),
		name: "Example Medic",
		sliceSent: false,
		steamId: "76561198000000202",
	},
	{
		avatar: null,
		birthday: dayFromNow(20),
		name: "Example Spy",
		sliceSent: false,
		steamId: "76561198000000203",
	},
];

let status: BirthdayStatus = {
	birthday: mode === "unset" ? null : dayFromNow(mode === "soon" ? 12 : 0),
	boostUntil:
		mode === "opened"
			? new Date(Date.now() + 20 * HOUR).toISOString()
			: null,
	cake: slices(mode === "opened" ? CAKE_SLICES : mode === "today" ? 3 : 0),
	celebrated: mode === "opened" ? 2 : 1,
	changeableAt:
		mode === "unset"
			? null
			: new Date(Date.now() + 200 * DAY).toISOString(),
	friends,
	openedAt:
		mode === "opened" ? new Date(Date.now() - 4 * HOUR).toISOString() : null,
	show: true,
};

/** The public answer adds this for a merc who chose to show their birthday:
 *  the date and whether it is their birthday week. Nothing otherwise. */
export function mockBirthdayPublic(steamId: string): {
	birthday: Birthday | null;
	birthdayToday: boolean;
} {
	if (steamId !== EXAMPLE_MERC.steamId || mode === "closed" || !status.show) {
		return { birthday: null, birthdayToday: false };
	}
	return {
		birthday: status.birthday,
		birthdayToday: isBirthdayWeek(status.birthday),
	};
}

export async function handleMockBirthday(
	request: Request,
	signedIn: boolean
): Promise<MockAnswer | null> {
	const { pathname } = new URL(request.url);
	if (!pathname.startsWith("/api/renown/birthday")) {
		return null;
	}
	if (mode === "closed") {
		return refuse("Not in the mock API", 404);
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	const path = pathname.slice("/api/renown/birthday".length);
	if (path === "" && request.method === "PUT") {
		const body = await readJsonBody(request);
		const birthday = cleanBirthday(body);
		if (!birthday) {
			return refuse("Not a date", 400);
		}
		if (status.changeableAt && Date.parse(status.changeableAt) > Date.now()) {
			return refuse("Changed too recently", 409);
		}
		status = {
			...status,
			birthday,
			changeableAt: new Date(
				Date.now() + BIRTHDAY_CHANGE_DAYS * DAY
			).toISOString(),
			show: body.show === true,
		};
	} else if (path === "/open" && request.method === "POST") {
		if (giftState(status) !== "ready") {
			return refuse("No crate to open", 409);
		}
		status = {
			...status,
			boostUntil: new Date(
				Date.now() + BIRTHDAY_BOOST_HOURS * HOUR
			).toISOString(),
			celebrated: status.celebrated + 1,
			openedAt: new Date().toISOString(),
		};
	} else if (path === "/cake" && request.method === "POST") {
		const { steamId, wrap } = await readJsonBody(request);
		const friend = status.friends.find((entry) => entry.steamId === steamId);
		if (!(friend && isBirthdayWeek(friend.birthday)) || friend.sliceSent) {
			return refuse("Cannot send a slice", 409);
		}
		if (wrap !== undefined && !cleanCakeWrap(wrap)) {
			return refuse("Invalid friend", 400);
		}
		status = {
			...status,
			friends: status.friends.map((entry) =>
				entry === friend ? { ...entry, sliceSent: true } : entry
			),
		};
	} else if (path === "/unwrap" && request.method === "POST") {
		const { steamId } = await readJsonBody(request);
		if (!status.cake.some((slice) => slice.fromSteamId === steamId)) {
			return refuse("They have not sent you a slice", 404);
		}
		status = {
			...status,
			cake: status.cake.map((slice) =>
				slice.fromSteamId === steamId && !slice.unwrappedAt
					? { ...slice, unwrappedAt: new Date().toISOString() }
					: slice
			),
		};
	} else if (path !== "" || request.method !== "GET") {
		return refuse("Not in the mock API", 404);
	}
	return ok(status);
}
