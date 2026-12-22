import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { type Db, MongoClient, ObjectId } from "mongodb";

// The way back in for the only owner (recover-second-step.ts), run the way a
// person runs it: as a command, against a real Mongo set by TEST_MONGO_URL
// (skipped without it; the "recovery" job in ci.yml sets it). It works in its
// own database and drops it at the end. Example data only.

const url = process.env.TEST_MONGO_URL;
const OWNER = new ObjectId();
const OTHER = new ObjectId();
const OWNER_STEAM = "76561198000000001";
const OTHER_STEAM = "76561198000000002";
const WHY = "Lost their phone";

describe.skipIf(!url)("the recovery command, on a real Mongo", () => {
	const base = new URL(url ?? "mongodb://127.0.0.1:27017");
	base.pathname = `/renown_recovery_${Date.now()}`;
	const client = new MongoClient(base.href);
	const db: Db = client.db();

	async function recover(...args: string[]) {
		const command = Bun.spawn(
			[process.execPath, join(import.meta.dir, "recover-second-step.ts"), ...args],
			{
				env: {
					BETTER_AUTH_SECRET: "example-secret-of-32-characters!",
					BETTER_AUTH_URL: "http://localhost:3000",
					CORS_ORIGIN: "http://localhost:3001",
					DATABASE_URL: base.href,
					PATH: process.env.PATH ?? "",
					POLAR_ACCESS_TOKEN: "example",
					POLAR_SUCCESS_URL: "http://localhost:3001/success",
					RENOWN_WEB_URL: "http://localhost:3001",
				},
				stderr: "pipe",
				stdout: "pipe",
			}
		);
		const [out, problem, code] = await Promise.all([
			new Response(command.stdout).text(),
			new Response(command.stderr).text(),
			command.exited,
		]);
		expect({ code, problem: code === 0 ? "" : problem }).toEqual({
			code: 0,
			problem: "",
		});
		return out;
	}

	const rowsOf = async (userId: ObjectId) =>
		Object.fromEntries(
			await Promise.all(
				["twoFactor", "passkey", "session"].map(async (name) => [
					name,
					await db.collection(name).countDocuments({ userId }),
				])
			)
		);

	beforeAll(async () => {
		await client.connect();
		await db.collection("user").insertMany([
			{ _id: OWNER, name: "Owner", role: "admin", twoFactorEnabled: true },
			{ _id: OTHER, name: "Other", role: "mod", twoFactorEnabled: true },
		]);
		await db.collection("account").insertMany([
			{ accountId: OWNER_STEAM, providerId: "steam", userId: OWNER },
			{ accountId: OTHER_STEAM, providerId: "steam", userId: OTHER },
		]);
		for (const name of ["twoFactor", "passkey", "session"]) {
			await db
				.collection(name)
				.insertMany([{ userId: OWNER }, { userId: OTHER }]);
		}
	});

	afterAll(async () => {
		await db.dropDatabase();
		await client.close();
	});

	test("shows the account first and changes nothing", async () => {
		const out = await recover(OWNER_STEAM, WHY);
		expect(out).toContain("Owner (admin): authenticator on, passkeys 1");
		expect(out).toContain("Nothing changed");
		expect(await rowsOf(OWNER)).toEqual({
			passkey: 1,
			session: 1,
			twoFactor: 1,
		});
	});

	test("with --yes clears the owner only, and writes the staff log", async () => {
		expect(await recover(OWNER_STEAM, WHY, "--yes")).toContain(
			"Reset. Sign in with Steam"
		);
		expect(await rowsOf(OWNER)).toEqual({
			passkey: 0,
			session: 0,
			twoFactor: 0,
		});
		expect(await rowsOf(OTHER)).toEqual({
			passkey: 1,
			session: 1,
			twoFactor: 1,
		});
		// Still the owner: only the second step is gone.
		expect(await db.collection("user").findOne({ _id: OWNER })).toMatchObject({
			role: "admin",
			twoFactorEnabled: false,
		});
		expect(
			await db
				.collection("renown_staff_role_log")
				.findOne({ action: "reset_two_step" })
		).toMatchObject({ by: { name: "Server recovery" }, reason: WHY });
	});

	test("a second run has nothing left to do", async () => {
		expect(await recover(OWNER_STEAM, WHY, "--yes")).toContain(
			"Nothing to reset"
		);
	});
});
