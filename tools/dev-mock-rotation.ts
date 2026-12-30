// Daily orders and weekly operations in the mock API (see dev-mock-api.ts and
// apps/web/src/components/contract-rotation.ts). EXAMPLE DATA ONLY: the pool,
// goals, pay and the example merc's progress below are made up for previews.
// Engineering owns the real rotation and payout rules and the real API;
// nothing here may reach the app or packages/game-data.
//
// The orders are picked by a random number seeded with the UTC date, so they
// change at 00:00 UTC and stay the same all day; the operations are seeded
// with the week (from Tuesday 00:00 UTC). Signed in, the example merc has one
// order done, one half done, a free reroll and one Contract Reroll; two
// operations done and the rest on the way.
//
//   MOCK_ROTATION=open    (default) as above
//   MOCK_ROTATION=live    the half-done order gains progress on every GET, so
//                         after a few minutes it stamps COMPLETE (medal sound)
//   MOCK_ROTATION=spent   no rerolls left today
//   MOCK_ROTATION=done    every order and operation done, weekly star earned
//   MOCK_ROTATION=closed  answer 404, as an API from before the rotation does
//
// Tracking (POST /api/renown/contracts/track) keeps at most three open
// contracts, as the real API does; the example merc starts with two tracked,
// or none with MOCK_TRACKED=off.
//
// The parts: dev-mock-rotation-pool.ts (the example pool and pay) and
// dev-mock-rotation-board.ts (drawing the day's and the week's boards).

import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import { DAY, HOUR, MINUTE } from "./dev-mock/time";
import {
	dailyOrders,
	dateKey,
	dayStart,
	replacement,
	weeklyOperations,
	weeklyReplacement,
	weekStart,
} from "./dev-mock-rotation-board";
import { type MockContract, STAR_REWARD } from "./dev-mock-rotation-pool";

const mode = process.env.MOCK_ROTATION ?? "open";

interface DayState {
	day: string;
	freeReroll: boolean;
	/** The half-done order: the one MOCK_ROTATION=live moves on. */
	halfId: string;
	orders: MockContract[];
	rerollItems: number;
	rerolls: number;
}

let today: DayState | null = null;
let trackedIds: string[] | null = null;
/** Rerolled operations: the new one by the old one's id. The ids carry the
 * week, so a new week starts without them. */
const swapped = new Map<string, MockContract>();

function done(contract: MockContract, at: number): MockContract {
	return {
		...contract,
		completedAt: new Date(at).toISOString(),
		progress: contract.goal,
	};
}

/** Today's board for the example merc: one done, one half done. */
function dayState(now: number): DayState {
	const day = dateKey(now);
	if (today?.day === day) {
		return today;
	}
	const start = dayStart(now);
	const finishedAt = Math.min(now, Math.max(start + MINUTE, now - 40 * MINUTE));
	const fresh = dailyOrders(day);
	// Half done needs a goal above 1: a single tank is done or not.
	const half =
		fresh.slice(1).find((contract) => contract.goal > 1) ?? fresh[1];
	const orders = fresh.map((contract, index) => {
		if (mode === "done" || index === 0) {
			return done(contract, finishedAt);
		}
		if (contract === half) {
			return { ...contract, progress: Math.floor(contract.goal / 2) };
		}
		return contract;
	});
	today = {
		day,
		freeReroll: mode !== "spent",
		halfId: half?.id ?? "",
		orders,
		rerollItems: mode === "spent" ? 0 : 1,
		rerolls: 0,
	};
	return today;
}

/** This week for the example merc: two done, the rest on the way. */
function weekBoard(now: number, signedIn: boolean) {
	const week = dateKey(weekStart(now));
	const operations = weeklyOperations(week);
	const shares = [1, 1, 0.7, 0.4, 0.2, 0, 0];
	const finishedAt = Math.min(
		now,
		Math.max(weekStart(now) + HOUR, now - 26 * HOUR)
	);
	const contracts = operations.map((contract, index) => {
		if (!signedIn) {
			return contract;
		}
		const instead = swapped.get(contract.id);
		if (instead) {
			return instead;
		}
		const share = mode === "done" ? 1 : (shares[index] ?? 0);
		if (share >= 1) {
			return done(contract, finishedAt);
		}
		return { ...contract, progress: Math.floor(contract.goal * share) };
	});
	return {
		bonus: {
			completed: signedIn && contracts.every((contract) => contract.progress >= contract.goal),
			reward: STAR_REWARD,
		},
		contracts,
		resetsAt: new Date(weekStart(now) + 7 * DAY).toISOString(),
	};
}

type Board = { contracts: MockContract[] };

const isOpen = (contract: MockContract) => contract.progress < contract.goal;

/** The example merc's tracked contracts: the first open order and operation. */
function trackedNow(daily: Board, weekly: Board): string[] {
	trackedIds ??=
		process.env.MOCK_TRACKED === "off"
			? []
			: [daily, weekly].flatMap(
					(board) => board.contracts.find(isOpen)?.id ?? []
				);
	return trackedIds;
}

/** A board as answered: `tracked` on the contracts the merc tracks. */
function withTracked<T extends Board>(board: T, ids: string[]): T {
	return {
		...board,
		contracts: board.contracts.map((contract) =>
			ids.includes(contract.id) ? { ...contract, tracked: true } : contract
		),
	};
}

function track(contractId: string, tracked: boolean, now: number): MockAnswer {
	const { daily, weekly } = rotation(true, now);
	const open = [...daily.contracts, ...weekly.contracts].filter(isOpen);
	const kept = trackedNow(daily, weekly).filter(
		(id) => id !== contractId && open.some((contract) => contract.id === id)
	);
	if (tracked && !open.some((contract) => contract.id === contractId)) {
		return refuse("That contract is not on your board.", 404);
	}
	if (tracked && kept.length >= 3) {
		return refuse("You can track 3 contracts. Stop tracking one first.", 409);
	}
	trackedIds = tracked ? [...kept, contractId] : kept;
	return ok({ tracked: trackedIds });
}

function rerollsLeft(state: DayState): number {
	return (state.freeReroll ? 1 : 0) + state.rerollItems;
}

/** Swaps a weekly operation: always for a Contract Reroll, once a week. */
function rerollOperation(contractId: string, now: number): MockAnswer {
	const state = dayState(now);
	const { contracts } = weekBoard(now, true);
	const old = contracts.find((contract) => contract.id === contractId);
	if (!old) {
		return refuse("That operation is not on this week's board.", 404);
	}
	if (!isOpen(old)) {
		return refuse("That operation is already complete.", 409);
	}
	if ([...swapped.values()].includes(old)) {
		return refuse("You rerolled that operation already.", 409);
	}
	if (state.rerollItems <= 0) {
		return refuse("A weekly operation takes a Contract Reroll.", 409);
	}
	state.rerollItems -= 1;
	state.rerolls += 1;
	const contract = weeklyReplacement(
		dateKey(weekStart(now)),
		contracts,
		state.rerolls
	);
	swapped.set(contractId, contract);
	return ok({ contract, rerollsLeft: rerollsLeft(state) });
}

function rotation(signedIn: boolean, now: number) {
	const resetsAt = new Date(dayStart(now) + DAY).toISOString();
	if (!signedIn) {
		// Signed out: today's orders, read only, nobody's progress.
		return {
			daily: { contracts: dailyOrders(dateKey(now)), rerollsLeft: 0, resetsAt },
			weekly: weekBoard(now, false),
		};
	}
	const state = dayState(now);
	if (mode === "live") {
		// The half-done order moves on a little on every ask.
		state.orders = state.orders.map((contract) => {
			if (contract.id !== state.halfId || contract.completedAt) {
				return contract;
			}
			const progress = Math.min(
				contract.goal,
				contract.progress + Math.max(1, Math.ceil(contract.goal * 0.15))
			);
			return progress >= contract.goal ? done(contract, now) : { ...contract, progress };
		});
	}
	const daily = {
		contracts: state.orders,
		freeReroll: state.freeReroll,
		rerollItems: state.rerollItems,
		rerollsLeft: rerollsLeft(state),
		resetsAt,
	};
	const weekly = weekBoard(now, true);
	const ids = trackedNow(daily, weekly);
	return { daily: withTracked(daily, ids), weekly: withTracked(weekly, ids) };
}

export async function handleMockRotation(
	request: Request,
	signedIn: boolean
): Promise<MockAnswer | null> {
	const { pathname } = new URL(request.url);
	if (
		pathname !== "/api/renown/contracts/rotation" &&
		pathname !== "/api/renown/contracts/reroll" &&
		pathname !== "/api/renown/contracts/track"
	) {
		return null;
	}
	if (mode === "closed") {
		return refuse("Not in the mock API", 404);
	}
	const now = Date.now();
	if (pathname === "/api/renown/contracts/rotation") {
		return ok(rotation(signedIn, now));
	}
	if (request.method !== "POST") {
		return refuse("Use POST", 405);
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	const body = await readJsonBody(request);
	const contractId = typeof body.contractId === "string" ? body.contractId : "";
	if (!contractId) {
		return refuse("Say which order to reroll.", 400);
	}
	if (pathname === "/api/renown/contracts/track") {
		return track(contractId, body.tracked === true, now);
	}
	if (contractId.startsWith("weekly-")) {
		return rerollOperation(contractId, now);
	}
	const state = dayState(now);
	const index = state.orders.findIndex((contract) => contract.id === contractId);
	const old = state.orders[index];
	if (!old) {
		return refuse("That order is not on today's board.", 404);
	}
	if (old.completedAt || old.progress >= old.goal) {
		return refuse("That order is already complete.", 409);
	}
	if (rerollsLeft(state) <= 0) {
		return refuse("No rerolls left today.", 409);
	}
	if (state.freeReroll) {
		state.freeReroll = false;
	} else {
		state.rerollItems -= 1;
	}
	state.rerolls += 1;
	const contract = replacement(state.day, state.orders, state.rerolls);
	state.orders = state.orders.map((entry, at) => (at === index ? contract : entry));
	return ok({ contract, rerollsLeft: rerollsLeft(state) });
}
