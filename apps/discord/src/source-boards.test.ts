import { describe, expect, test } from "bun:test";
import { NO_BOARD_KINDS, RECORDS_GATE_PATH } from "@renown/game-data";

import type { BoardQuery } from "./data";
import {
	BOARD_KIND,
	boardPath,
	NO_SUCH_BOARD,
	readBoard,
} from "./source-boards";
import type { ApiReader } from "./source-read";

// The board reads over the API's public routes, behind the data gate. The
// reader below stands in for the API: example answers only.

interface FakeApi {
	read: ApiReader;
	asked: string[];
}

function fakeApi(
	kinds: Partial<Record<string, boolean>>,
	boards: Record<string, { status: number; body: unknown }>
): FakeApi {
	const asked: string[] = [];
	return {
		asked,
		async read(path) {
			asked.push(path);
			if (path === RECORDS_GATE_PATH) {
				return {
					body: { kinds: { ...NO_BOARD_KINDS, ...kinds }, open: true },
					status: 200,
				};
			}
			return boards[path] ?? { body: { error: "Not found" }, status: 404 };
		},
	};
}

const career: BoardQuery = { board: "career" };
const careerSg: BoardQuery = { board: "career", country: "SG" };

const entries = [
	{
		country: "SG",
		displayName: "Example Ada",
		rank: 1,
		steamId: "76561198000007001",
		unit: "level",
		value: 90,
	},
	{
		country: null,
		displayName: "Example Cid",
		rank: 2,
		unit: "level",
		value: 80,
	},
	{
		country: "SG",
		displayName: "Example Dee",
		rank: 3,
		unit: "level",
		value: 70,
	},
];

describe("readBoard", () => {
	test("every board id names a kind the gate answers for", () => {
		for (const kind of Object.values(BOARD_KIND)) {
			expect(Object.hasOwn(NO_BOARD_KINDS, kind)).toBe(true);
		}
	});

	test("a kind the gate keeps closed is not read: no rows, so not offered", async () => {
		const api = fakeApi({ leaderboards: false }, {});
		expect(await readBoard(api.read, careerSg)).toEqual({
			kind: "ok",
			rows: [],
			title: "Career level",
		});
		expect(api.asked).toEqual([RECORDS_GATE_PATH]);
	});

	test("an unreadable gate answers 'try again', never an ungated board", async () => {
		const api: ApiReader = async (path) =>
			path === RECORDS_GATE_PATH
				? { body: null, status: 503 }
				: { body: { entries }, status: 200 };
		expect(await readBoard(api, career)).toEqual({ kind: "unavailable" });
	});

	test("a country board is the API's own country filter, checked once more", async () => {
		const api = fakeApi(
			{ leaderboards: true },
			{
				[boardPath(careerSg)]: {
					body: { country: "SG", entries, scope: "career" },
					status: 200,
				},
			}
		);
		const answer = await readBoard(api.read, careerSg);
		expect(api.asked).toEqual([
			RECORDS_GATE_PATH,
			"/api/renown/leaderboards?scope=career&country=SG",
		]);
		expect(
			answer.kind === "ok" && answer.rows.map((row) => row.displayName)
		).toEqual(["Example Ada", "Example Dee"]);
	});

	test("an answer whose entries carry no country is never passed off as a country's", async () => {
		const plain = entries.map(({ country: _country, ...rest }) => rest);
		const api = fakeApi(
			{ leaderboards: true },
			{
				[boardPath(careerSg)]: {
					body: { entries: plain, scope: "career" },
					status: 200,
				},
			}
		);
		expect(await readBoard(api.read, careerSg)).toEqual({
			kind: "unavailable",
		});
	});

	test("the worldwide board keeps every row, top 10", async () => {
		const many = Array.from({ length: 12 }, (_, index) => ({
			...entries[1],
			displayName: `Example ${index}`,
			rank: index + 1,
		}));
		const api = fakeApi(
			{ leaderboards: true },
			{ [boardPath(career)]: { body: { entries: many }, status: 200 } }
		);
		const answer = await readBoard(api.read, career);
		expect(answer.kind === "ok" && answer.rows).toHaveLength(10);
	});

	test("a filter the API refuses is no such board", async () => {
		const query: BoardQuery = { board: "weapon", weaponId: "no-such-gun" };
		const api = fakeApi({ weapons: true }, {});
		expect(await readBoard(api.read, query)).toEqual({
			kind: "closed",
			reason: NO_SUCH_BOARD,
		});
	});

	test("timed clears read the timer board behind the timer kind", async () => {
		const query: BoardQuery = {
			board: "clear",
			country: "SG",
			missionId: "mvm_example",
		};
		const rows = [
			{
				place: 1,
				squad: [
					{
						country: "SG",
						displayName: "Example Ada",
						steamId: "76561198000007001",
					},
					{
						country: "SG",
						displayName: "Example Dee",
						steamId: "76561198000007003",
					},
				],
				timeMs: 754_321,
			},
		];
		const closed = fakeApi({ leaderboards: true }, {});
		expect(await readBoard(closed.read, query)).toMatchObject({
			kind: "ok",
			rows: [],
		});
		const api = fakeApi(
			{ timer: true },
			{ [boardPath(query)]: { body: { rows }, status: 200 } }
		);
		expect(boardPath(query)).toBe(
			"/api/renown/timer/board?missionId=mvm_example&track=mission&limit=10&country=SG"
		);
		const answer = await readBoard(api.read, query);
		expect(answer.kind === "ok" && answer.rows[0]).toMatchObject({
			displayName: "Example Ada, Example Dee",
			note: "2 mercs",
			unit: "ms",
			value: 754_321,
		});
	});
});
