// Two-step sign-in for staff, from start to end: the real API on a real
// Mongo, the real site, and a real browser at 1440 and 390, light and dark.
//
//   TEST_MONGO_URL=mongodb://127.0.0.1:27017 \
//     bun tools/staff-step-check.ts [folder for pictures]
//
// It starts the API and the site by itself. Needs Chrome (CHROME=<path> when
// it is not in the usual place). Example data only.

import { type ChildProcess, spawn } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { sleep } from "bun";
import { totpCode, totpStep } from "../packages/auth/src/lib/second-step-totp";
import { secretOf } from "./authenticator";
import { type Phone, type Screen, startPhone } from "./phone-browser";
import { walkTimeZones } from "./time-zone-walk";

const ROOT = resolve(import.meta.dir, "..");
const { MongoClient, ObjectId } = createRequire(
	join(ROOT, "apps/server/package.json")
)("mongodb") as typeof import("mongodb");

const mongo = process.env.TEST_MONGO_URL;
if (!mongo) {
	throw new Error("Set TEST_MONGO_URL to a Mongo this may write to");
}
const pictures = resolve(process.argv[2] ?? "staff-step-pictures");
const DATABASE_URL = `${mongo.replace(/\/$/, "")}/renown_staff_step`;
const SECRET = randomBytes(24).toString("hex");
const API = "http://localhost:3000";
const SITE = "http://localhost:3001";
const DAY = 86_400_000;
const HALF_HOUR = 30 * 60_000;

const SCREENS: Record<string, Screen> = {
	"1440-light": { height: 900, mobile: false, scheme: "light", width: 1440 },
	"1440-dark": { height: 900, mobile: false, scheme: "dark", width: 1440 },
	"390-light": { height: 844, mobile: true, scheme: "light", width: 390 },
	"390-dark": { height: 844, mobile: true, scheme: "dark", width: 390 },
};

const client = new MongoClient(DATABASE_URL);
const db = client.db();

function same(got: unknown, want: unknown, what: string) {
	if (JSON.stringify(got) !== JSON.stringify(want)) {
		throw new Error(
			`${what}: wanted ${JSON.stringify(want)}, got ${JSON.stringify(got)}`
		);
	}
	console.log(`ok    ${what}`);
}

function start(command: string[], folder: string, env: object): ChildProcess {
	return spawn(command[0] as string, command.slice(1), {
		cwd: join(ROOT, folder),
		detached: true,
		env: { ...process.env, ...env },
		stdio: ["ignore", "ignore", "inherit"],
	});
}

async function up(url: string) {
	for (let i = 0; i < 120; i += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: polls until it is up.
		if ((await fetch(url).catch(() => null))?.ok) {
			return;
		}
		await sleep(1000);
	}
	throw new Error(`Never came up: ${url}`);
}

/** A sign-in from just now, as the cookie it leaves. */
async function signIn(userId: InstanceType<typeof ObjectId>) {
	const now = new Date();
	const token = randomBytes(24).toString("hex");
	await db.collection("session").insertOne({
		createdAt: now,
		expiresAt: new Date(now.getTime() + DAY),
		token,
		updatedAt: now,
		userId,
	});
	const mark = createHmac("sha256", SECRET).update(token).digest("base64");
	return encodeURIComponent(`${token}.${mark}`);
}

/** A person with a Steam account, signed in just now. */
async function person(name: string, role: string) {
	const _id = new ObjectId();
	const now = new Date();
	const steamId = `7656119${String(randomBytes(5).readUIntBE(0, 5) % 1e10).padStart(10, "0")}`;
	const row = { createdAt: now, updatedAt: now };
	await db.collection("user").insertOne({
		...row,
		_id,
		email: `${steamId}@example.test`,
		emailVerified: false,
		name,
		role,
	});
	await db
		.collection("account")
		.insertOne({ ...row, accountId: steamId, providerId: "steam", userId: _id });
	return { cookie: await signIn(_id), id: _id };
}

const button = (words: string) =>
	`[...document.querySelectorAll("button")].filter((el) => el.textContent.trim() === ${JSON.stringify(words)} && el.getClientRects().length > 0).at(-1)`;
const CODE = `document.querySelector('[data-testid="step-code"]')`;
const APP_CODE = `document.querySelector('[data-testid="admin-step"] input[name="totp"]')`;
const APP_KEY = `document.querySelector('[data-testid="admin-step"] .rn-sec__secret code')`;
const TEAM = `document.querySelector('[data-testid="admin-team"]')`;

let capTurn: Promise<unknown> = Promise.resolve();

/** The server cap is one number for every screen, and a change from an old
 * one is refused: the screens take turns with it. */
function onCapTurn(work: () => Promise<void>): Promise<void> {
	const mine = capTurn.then(work);
	capTurn = mine.catch(() => undefined);
	return mine;
}

/** One call from the page, as the person signed in there. */
async function call(phone: Phone, method: string, path: string, body?: object) {
	return await phone.read<{ body: Record<string, unknown>; status: number }>(
		`fetch(${JSON.stringify(API + path)}, { body: ${JSON.stringify(body ? JSON.stringify(body) : undefined)}, credentials: "include", headers: ${body ? '{ "Content-Type": "application/json" }' : "{}"}, method: ${JSON.stringify(method)} }).then(async (answer) => ({ body: await answer.json().catch(() => ({})), status: answer.status }))`
	);
}

async function walk(name: string, screen: Screen) {
	// The screens walk at the same time on one database: each has its own mod.
	const mod = `Example mod ${name}`;
	const owner = await person(`Example owner ${name}`, "admin");
	const helper = await person(mod, "mod");
	const mine = { userId: owner.id };
	const phone = await startPhone(screen);
	const shot = async (what: string) => {
		await sleep(1500);
		await phone.shot(join(pictures, `${name}-${what}.png`));
	};
	const cookie = (value: string) =>
		phone.read(
			`document.cookie = "better-auth.session_token=${value}; path=/"`
		);
	const type = async (field: string, words: string) => {
		await phone.until(field, "the field for the code");
		await phone.read(
			`(() => { const el = ${field}; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "${words}"); el.dispatchEvent(new Event("input", { bubbles: true })); })()`
		);
	};
	/** Types the app's code and sends it. A code works once, so the mark of the
	 * last one is taken off instead of waiting 30 seconds. */
	const typeCode = async (secret: string) => {
		await db
			.collection("twoFactor")
			.updateOne(mine, { $set: { lastUsedStep: 0 } });
		await type(CODE, totpCode(secret, totpStep(Date.now())));
		await phone.until(`!${button("Confirm")}?.disabled`, "a whole code");
		await phone.tap(button("Confirm"), "Confirm");
	};
	try {
		await phone.open(`${SITE}/llms.txt`);
		await phone.until("document.readyState === 'complete'", "the site");
		await cookie(owner.cookie);
		const refused = await call(phone, "GET", "/api/renown/admin/team");
		same(
			[refused.status, refused.body.code],
			[403, "second_step_setup"],
			`${name}: an admin with nothing set up is refused by the API`
		);
		same(
			(await call(phone, "GET", "/api/renown/tickets")).status,
			200,
			`${name}: the rest of the site works for them`
		);

		// Signed in too long ago to set it up: sign in again, and come back.
		await db.collection("session").updateMany(mine, {
			$set: { createdAt: new Date(Date.now() - 4 * HALF_HOUR) },
		});
		await phone.open(`${SITE}/admin/team`);
		await phone.until(
			`document.querySelector('[data-testid="step-sign-in-again"]')`,
			"the question to sign in again"
		);
		await shot("1-sign-in-again");
		await phone.tap(button("Sign in again"), "Sign in again");
		await phone.until(`location.pathname === "/login"`, "the sign-in page");
		same(
			await db.collection("session").countDocuments(mine),
			0,
			`${name}: the old sign-in is over`
		);
		// Steam itself is not in this check: its answer lands on Play like this.
		await cookie(await signIn(owner.id));
		await phone.open(`${SITE}/?steam=connected`);
		await phone.until(
			`location.pathname === "/admin/team"`,
			"the page they were on"
		);

		// Set up in place of the page, alone, and on to the page.
		await phone.until(button("Turn on"), "the setup in place of the page");
		await shot("1-set-up-first");
		await phone.tap(button("Turn on"), "Turn on");
		await phone.until(APP_KEY, "the key for the app");
		await shot("1-set-up-app");
		// A reload before the first code starts over, with a new key.
		await phone.open(`${SITE}/admin/team`);
		await phone.until(button("Turn on"), "the setup after a reload");
		await phone.tap(button("Turn on"), "Turn on, after a reload");
		await phone.until(APP_KEY, "a new key for the app");
		const secret = secretOf(await phone.read<string>(`${APP_KEY}.textContent`));
		await type(APP_CODE, totpCode(secret, totpStep(Date.now())));
		await phone.until(`!${button("Turn it on")}?.disabled`, "a whole code");
		await phone.tap(button("Turn it on"), "Turn it on");
		await phone.until(button("I saved them"), "the recovery codes");
		same(
			await phone.read(
				`[document.querySelectorAll(".rn-sec__codes li").length, Boolean(${TEAM})]`
			),
			[10, false],
			`${name}: ten recovery codes stay on show until they are saved`
		);
		await shot("1-set-up-codes");
		await phone.tap(button("I saved them"), "I saved them");
		await phone.until(TEAM, "the page they wanted, after the setup");
		same(
			await phone.read("location.pathname"),
			"/admin/team",
			`${name}: the setup ends on the page they opened`
		);

		// A new sign-in: set up, not passed yet.
		await db
			.collection("session")
			.updateMany(mine, { $set: { secondStepAt: null } });
		const door = await call(phone, "GET", "/api/renown/admin/team");
		same(
			[door.status, door.body.code],
			[403, "second_step_needed"],
			`${name}: a new sign-in is refused until the step is passed`
		);
		await phone.open(`${SITE}/admin/team`);
		await phone.until(CODE, "the admin door");
		await shot("2-admin-door");
		await typeCode(secret);
		await phone.until(TEAM, "the Team page after the code");
		console.log(`ok    ${name}: the code opens the admin pages`);

		// A role change asks, right after the step was passed too.
		const roleNow = async () =>
			(await db.collection("user").findOne({ _id: helper.id }))?.role;
		const helperRow = `[...document.querySelectorAll('[data-testid="admin-team"] li, [data-testid="admin-team"] [class*="row"]')].filter((el) => el.textContent.includes("${mod}")).at(-1)`;
		await phone.tap(
			`[...(${helperRow}).querySelectorAll("button")].find((el) => el.textContent.trim() === "Take back mod")`,
			"Take back mod in the list"
		);
		await phone.until(
			`document.body.textContent.includes("Take back mod from ${mod}?")`,
			"the question"
		);
		await sleep(800);
		await phone.tap(button("Take back mod"), "Take back mod in the sheet");
		await phone.until(CODE, "the confirm sheet of a role change");
		same(await roleNow(), "mod", `${name}: nothing changed before the code`);
		await shot("3-role-change-asks");
		await typeCode(secret);
		await phone.until(
			`document.body.textContent.includes("${mod} is no longer a mod.")`,
			"the role change, sent again by itself"
		);
		same(
			(await roleNow()) ?? "user",
			"user",
			`${name}: the role change goes through after the code`
		);
		const again = await call(
			phone,
			"POST",
			`/api/renown/admin/team/${helper.id}/role`,
			{ role: "mod" }
		);
		same(
			[again.status, again.body.code, String(again.body.action)],
			[403, "confirm_it_is_you", `role:${helper.id}`],
			`${name}: the next role change asks again`
		);

		// A critical action: quiet inside 30 minutes, asks after them.
		const FLEET = "/api/renown/admin/fleet";
		const cap = async (maxActive: number) => {
			const { body } = await call(phone, "GET", FLEET);
			return call(phone, "POST", FLEET, { from: body.maxActive, maxActive });
		};
		await onCapTurn(async () => {
			same((await cap(3)).status, 200, `${name}: a critical action is quiet`);
			await db.collection("session").updateMany(mine, {
				$set: { secondStepAt: new Date(Date.now() - HALF_HOUR - 1000) },
			});
			const late = await cap(2);
			same(
				[late.status, late.body.code],
				[403, "confirm_it_is_you"],
				`${name}: after 30 minutes it asks`
			);
			await phone.open(`${SITE}/admin/servers`);
			await phone.tap(button("Set cap"), "Set cap");
			await phone.until(CODE, "the confirm sheet of a critical action");
			await shot("4-critical-asks");
			await typeCode(secret);
			await phone.until(
				`document.querySelector(".admin-cap__message")?.textContent.startsWith("Saved.")`,
				"the critical action, sent again by itself"
			);
			same((await cap(4)).status, 200, `${name}: then it is quiet again`);
		});
		await walkTimeZones({
			call: (method, path, body) => call(phone, method, path, body),
			name,
			phone,
			same,
			shot,
			site: SITE,
		});
	} catch (error) {
		await phone.shot(join(pictures, `${name}-failed.png`));
		throw error;
	} finally {
		phone.close();
	}
}

async function main() {
	mkdirSync(pictures, { recursive: true });
	await client.connect();
	await db.dropDatabase();
	const started = [
		start(
			["node", "node_modules/tsx/dist/cli.mjs", "src/index.ts"],
			"apps/server",
			{
				BETTER_AUTH_SECRET: SECRET,
				BETTER_AUTH_URL: API,
				CORS_ORIGIN: SITE,
				DATABASE_URL,
				POLAR_ACCESS_TOKEN: "example",
				POLAR_SUCCESS_URL: `${SITE}/success`,
				PORT: "3000",
				RENOWN_WEB_URL: SITE,
			}
		),
		start([process.execPath, "run", "dev"], "apps/web", {
			NEXT_PUBLIC_SERVER_URL: API,
			NEXT_TELEMETRY_DISABLED: "1",
		}),
	];
	let failed = 0;
	try {
		await Promise.all([up(`${API}/health`), up(`${SITE}/login`)]);
		// Each screen has its own people, so they walk at the same time. Only
		// the server cap is shared (onCapTurn).
		await Promise.all(
			Object.entries(SCREENS).map(async ([name, screen]) => {
				try {
					await walk(name, screen);
				} catch (error) {
					failed += 1;
					console.error(`FAIL  ${name}: ${String(error)}`);
				}
			})
		);
	} finally {
		for (const child of started) {
			if (child.pid) {
				process.kill(-child.pid, "SIGTERM");
			}
		}
		await db.dropDatabase();
		await client.close();
	}
	console.log(failed > 0 ? `${failed} failed` : "Two-step sign-in works");
	process.exit(failed > 0 ? 1 : 0);
}

await main();
