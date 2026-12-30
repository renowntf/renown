import { beforeEach, expect, test } from "bun:test";
import { type Db, ObjectId } from "mongodb";

import { keepFinishedApps } from "./second-step-tidy";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { crash, interruptedDb } from "./test-helpers/interrupted-db";

// An account keeps its finished authenticator, and only that one. Example
// data only.

const ada = new ObjectId();
const ben = new ObjectId();
const cat = new ObjectId();

const database = createFakeMongoClient();
const db = database as unknown as Db;

const apps = () => database.documents("twoFactor").map(({ _id }) => _id);
const marks = () =>
	database.documents("user").map((user) => user.twoFactorEnabled ?? false);

beforeEach(() => {
	database.clear();
	database.seed("user", [{ _id: ada }, { _id: ben }, { _id: cat }]);
});

test("the finished one stays, whichever was stored first", async () => {
	database.seed("twoFactor", [
		{ _id: "ada-unfinished", userId: ada, verified: false },
		{ _id: "ada-finished", secret: "example", userId: ada, verified: true },
		{ _id: "ben-finished", userId: ben, verified: true },
		{ _id: "ben-unfinished", userId: ben, verified: false },
	]);

	expect(await keepFinishedApps(db)).toBe(2);

	expect(database.documents("twoFactor")).toEqual([
		{ _id: "ada-finished", secret: "example", userId: ada, verified: true },
		{ _id: "ben-finished", userId: ben, verified: true },
	]);
	expect(marks()).toEqual([true, true, false]);
	expect(await keepFinishedApps(db)).toBe(0);
});

test("a row from before `verified` was stored counts as finished", async () => {
	database.seed("twoFactor", [
		{ _id: "unfinished", userId: ada, verified: false },
		{ _id: "finished", userId: ada },
	]);

	expect(await keepFinishedApps(db)).toBe(1);
	expect(apps()).toEqual(["finished"]);
});

test("accounts with one authenticator are left alone", async () => {
	database.seed("twoFactor", [
		{ _id: "ada-unfinished", userId: ada, verified: false },
		{ _id: "ben-finished", userId: ben, verified: true },
	]);

	expect(await keepFinishedApps(db)).toBe(0);

	expect(apps()).toEqual(["ada-unfinished", "ben-finished"]);
	expect(marks()).toEqual([false, false, false]);
});

test("a run that stops halfway is finished by the next one", async () => {
	database.seed("twoFactor", [
		{ _id: "ada-unfinished", userId: ada, verified: false },
		{ _id: "ada-finished", userId: ada, verified: true },
		{ _id: "ben-unfinished", userId: ben, verified: false },
		{ _id: "ben-finished", userId: ben, verified: true },
	]);

	await expect(
		keepFinishedApps(interruptedDb(database, "user", 2, crash))
	).rejects.toThrow("Example crash");
	expect(apps()).toEqual(["ada-finished", "ben-unfinished", "ben-finished"]);

	expect(await keepFinishedApps(db)).toBe(1);
	expect(apps()).toEqual(["ada-finished", "ben-finished"]);
	expect(marks()).toEqual([true, true, false]);
});
