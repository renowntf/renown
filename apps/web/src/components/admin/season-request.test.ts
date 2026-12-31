import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";
import {
	DEFAULT_ADMIN_CONFIG,
	WORKSHOP_MAPS,
	withAdminWorkshopMap,
} from "@renown/game-data";

import { NOT_KNOWN } from "./lost-answer";
import type { VersionedConfig } from "./season-changes";
import type * as SeasonRequest from "./season-request";

// The season's save when its answer never comes (#929). The API is made up
// here; its own side is in apps/server admin-config-routes.test.ts.

const FIRST = "2026-12-01T12:00:00.000Z";
const LATER = "2026-12-01T12:05:00.000Z";

const realFetch = globalThis.fetch;
let api: typeof SeasonRequest;
/** What is stored, and the id of the save that wrote it. */
let stored: { config: VersionedConfig; saveId: string | null };
/** The ids of the saves that were sent. */
let sentIds: (string | null)[] = [];
/** What happens to a save on its way; its answer is always lost. */
let onSave: (config: VersionedConfig, saveId: string | null) => void;
/** An API from before saves had an id. */
let knowsIds = true;

const write = (config: VersionedConfig, saveId: string | null) => {
	stored = {
		// Filled in on the way back, as the real one does.
		config: { ...config, contracts: [], version: LATER },
		saveId,
	};
};

function fakeFetch(input: URL, init: RequestInit): Promise<Response> {
	const saveId = input.searchParams.get("save");
	if (init.method === "POST") {
		sentIds.push(saveId);
		onSave(JSON.parse(String(init.body)), saveId);
		return Promise.reject(new TypeError("Failed to fetch"));
	}
	const saved =
		saveId && knowsIds ? { saved: saveId === stored.saveId } : undefined;
	return Promise.resolve(Response.json({ ...stored.config, ...saved }));
}

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	globalThis.fetch = fakeFetch as unknown as typeof fetch;
	api = await import("./season-request");
});

beforeEach(() => {
	stored = {
		config: { ...DEFAULT_ADMIN_CONFIG, version: FIRST },
		saveId: null,
	};
	sentIds = [];
	onSave = write;
	knowsIds = true;
});

afterAll(() => {
	globalThis.fetch = realFetch;
});

const save = (config: VersionedConfig) =>
	api.writeConfig(config, () => Promise.resolve());

describe("A season save whose answer got lost", () => {
	test("is saved when the API knows it, whatever was filled in", async () => {
		const [map] = WORKSHOP_MAPS;
		if (!map) {
			throw new Error("No Workshop map");
		}
		const off = withAdminWorkshopMap(stored.config, map.id, false);
		for (const config of [{ ...stored.config, version: null }, off]) {
			expect(await save(config)).toEqual({
				data: { ...stored.config, saved: true },
			});
		}
	});

	test("has an id of its own each time", async () => {
		await save(stored.config);
		await save(stored.config);
		expect(new Set(sentIds).size).toBe(2);
		expect(sentIds).not.toContain(null);
	});

	test("is not known when it never arrived", async () => {
		onSave = () => undefined;
		expect(await save(stored.config)).toMatchObject({
			now: { version: FIRST },
			problem: NOT_KNOWN,
			status: 0,
		});
	});

	test("is not known when the stored one is somebody else's, with the same values", async () => {
		onSave = (config) => write(config, "somebody-else");
		expect(await save(stored.config)).toMatchObject({
			now: { version: LATER },
			problem: NOT_KNOWN,
		});
	});

	test("is not known to an API that has no ids", async () => {
		knowsIds = false;
		expect(await save(stored.config)).toMatchObject({ problem: NOT_KNOWN });
	});
});
