// Checks staff_sync.smx's bans on a real TF2 server, against the real API
// routes (with the route tests' in-memory database): IP bans at the door,
// StAC's bans, the site's push, unbans, and bans while the API is away.
//
//   RENOWN_CI_SERVER=<dir> bun test ./tools/staff-ban-check.ts --timeout 1200000
//
// The server needs SourceMod 1.12, as on the live servers: REST in Pawn 1.3.2
// does not load in 1.13 (the Windows CI server's), so run it on a Linux test
// server such as tools/plugin-linux.sh installs. The run puts the pinned
// REST in Pawn in for its own time and takes it out after, with every other
// file it changes. The "player" is tools/staff-ban-client.ts on the same
// machine. The server has sv_lan 1 and listens on the machine's private
// address, since 127.0.0.1 is never banned. Never point it at a live server.

import { serve } from "bun";
import { expect, setSystemTime, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	rm,
	writeFile,
} from "node:fs/promises";
import { connect } from "node:net";
import { networkInterfaces, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseStaffAnswer } from "../packages/game-data/src/index";

import {
	admin,
	database,
	request,
	send,
	signIn,
	syncToken,
	useChatRoutes as chatRoutes,
} from "../apps/server/src/chat-routes-harness";
import { takeServerLock } from "./ci-tf2-lock";
import { pluginInstaller } from "./plugin-test-install";
import { compileTestBuild, exists, serverBinary } from "./plugin-test-server";
import { stopSrcdsIn } from "./srcds-processes";
import { type Knock, knock } from "./staff-ban-client";

const WINDOWS = process.platform === "win32";
const RIPEXT = `https://github.com/ErikMinekus/sm-ripext/releases/download/1.3.2/sm-ripext-1.3.2-${WINDOWS ? "windows" : "linux"}.zip`;
const RIPEXT_SHA256 = WINDOWS
	? "b66322ae464afc0692097877ad9f5c27ae2c3a41e829cfabe06b93197e1f1d6e"
	: "c3afa6173b2d5210110e139b00cfb03f04c5615f44840d83be46aa60fc497624";
const RIP_FILE = WINDOWS ? "rip.ext.dll" : "rip.ext.so";
// The live servers' systemd unit preloads the system's 32-bit libstdc++.
const SYSTEM_LIBSTDCPP = "/usr/lib32/libstdc++.so.6";
const PORT = 27_315;
const STAFF = "/api/renown/admin/staff";
const DETECTION = "5 fake angle detections";
const DEMO = "auto-20261201-1200-mvm_decoy.dem";
const STAC_REASON = `[StAC] Banned for ${DETECTION}. Demo file: ${DEMO}`;
/** Made up: no such player on the test server. */
const ACCOUNT = "76561198000009500";
const ACCOUNT_STEAM2 = "STEAM_0:0:19871886";

// The route tests' in-memory database and clock, reset around the test.
chatRoutes();

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function until(
	what: string,
	check: () => boolean | Promise<boolean>,
	seconds = 20
): Promise<void> {
	for (let tries = 0; tries < seconds * 4; tries++) {
		if (await check()) {
			console.log(`PASS ${what}`);
			return;
		}
		await sleep(250);
	}
	throw new Error(`FAIL ${what}`);
}

function privateAddress(): string {
	const found = Object.values(networkInterfaces())
		.flatMap((list) => list ?? [])
		.find((entry) => entry.family === "IPv4" && !entry.internal);
	if (!found) {
		throw new Error("this machine has no private address");
	}
	return found.address;
}

/** Runs a console command over RCON; its answer. */
function rcon(
	address: string,
	password: string,
	command: string
): Promise<string> {
	const packet = (id: number, type: number, body: string) => {
		const data = Buffer.from(`${body}\0\0`, "utf8");
		const head = Buffer.alloc(12);
		head.writeInt32LE(data.length + 8, 0);
		head.writeInt32LE(id, 4);
		head.writeInt32LE(type, 8);
		return Buffer.concat([head, data]);
	};
	return new Promise((done, fail) => {
		let answer = Buffer.alloc(0);
		const socket = connect(PORT, address, () => {
			socket.write(packet(1, 3, password));
			socket.write(packet(2, 2, command));
			setTimeout(() => {
				socket.end();
				done(answer.toString("latin1"));
			}, 800);
		});
		socket.on("data", (chunk) => {
			answer = Buffer.concat([answer, chunk]);
		});
		socket.on("error", fail);
	});
}

async function ripext(work: string): Promise<string> {
	const folder = join(work, "ripext");
	await mkdir(folder);
	const data = Buffer.from(await (await fetch(RIPEXT)).arrayBuffer());
	expect(createHash("sha256").update(data).digest("hex")).toBe(RIPEXT_SHA256);
	const zip = join(work, "ripext.zip");
	await writeFile(zip, data);
	// Windows' own tar reads zip files.
	const unzip = WINDOWS
		? spawnSync(
				join(process.env.SystemRoot ?? "C:\\Windows", "System32/tar.exe"),
				["-xf", zip, "-C", folder]
			)
		: spawnSync("unzip", ["-q", zip, "-d", folder]);
	expect(unzip.status).toBe(0);
	return join(folder, "addons/sourcemod");
}

/** Every call the plugin made, for the failure report. */
const calls: string[] = [];

/** The API's staff routes on a port of this machine, as the plugin calls them. */
function startApi(port: number) {
	return serve({
		fetch: async (incoming) => {
			const { pathname, search } = new URL(incoming.url);
			const answer = await request(`${pathname}${search}`, {
				body: incoming.method === "GET" ? undefined : await incoming.text(),
				headers: incoming.headers,
				method: incoming.method,
			});
			calls.push(`${incoming.method} ${pathname} ${answer.status}`);
			return answer;
		},
		hostname: "127.0.0.1",
		idleTimeout: 60,
		port,
	});
}

async function staffView() {
	const view = parseStaffAnswer(await (await request(STAFF)).json());
	if (!view) {
		throw new Error("The staff view's answer has the wrong shape");
	}
	return view;
}

test("bans at the door of a TF2 server", async () => {
	setSystemTime();
	database.seed("user", [{ _id: admin.id, name: admin.name, role: "admin" }]);
	signIn(admin, "admin");
	const server = resolve(process.env.RENOWN_CI_SERVER ?? "");
	const sourcemod = join(server, "tf/addons/sourcemod");
	const binary = serverBinary(server);
	if (!(binary && process.env.RENOWN_CI_SERVER)) {
		throw new Error("RENOWN_CI_SERVER must name a TF2 test server");
	}
	const address = privateAddress();
	const password = crypto.randomUUID();
	const release = await takeServerLock(server, "staff-ban-check", 3_600_000);
	const work = await mkdtemp(join(tmpdir(), "renown-staff-ban-check-"));
	const { install, restore } = pluginInstaller(server, sourcemod, work);
	const consoleLog = join(server, "tf/console.log");
	const kept = ["staff_sync_cache.json", "staff_sync_pending.json"].map(
		(name) => join(sourcemod, "data", name)
	);
	const clean = () =>
		Promise.all([...kept, consoleLog].map((path) => rm(path, { force: true })));
	let api: ReturnType<typeof startApi> | null = null;
	const players: Knock[] = [];
	let stopGroup = (): void => undefined;
	try {
		await clean();
		const rip = await ripext(work);
		for (const folder of ["extensions", "extensions/x64"]) {
			const file = join(rip, folder, RIP_FILE);
			if (await exists(file)) {
				await install(file, RIP_FILE, folder);
			}
		}
		await install(
			join(rip, "configs/ripext/ca-bundle.crt"),
			"ca-bundle.crt",
			"configs/ripext"
		);
		for (const source of [
			"staff_sync.sp",
			"tests/staff_ban_check.sp",
			join(sourcemod, "scripting/basebans.sp"),
		]) {
			const build = await compileTestBuild(sourcemod, work, true, source, []);
			await install(build, build.replace(/^.*[\\/]/, ""));
		}
		api = startApi(0);
		const apiPort = api.port ?? 0;
		const config = join(work, "staff_sync.cfg");
		await writeFile(
			config,
			[
				`staff_sync_url "http://127.0.0.1:${apiPort}/api/game/staff"`,
				`staff_sync_token "${syncToken}"`,
				'staff_sync_server_id "teufort-01"',
				// A test server's server.cfg empties it after the command line,
				// and may set a join password the test's players do not send.
				`rcon_password "${password}"`,
				'sv_password ""',
				"",
			].join("\n")
		);
		await install(config, "staff_sync.cfg", "../../cfg/sourcemod");

		const args = [
			..."-game tf -console -condebug -nohltv -port".split(" "),
			String(PORT),
			"+ip",
			address,
			..."+maxplayers 32 +sv_lan 1 +sv_voiceenable 0 +sv_allowupload 0".split(
				" "
			),
			..."+tf_allow_server_hibernation 0 +map mvm_decoy".split(" "),
			"+rcon_password",
			password,
		];
		if (WINDOWS) {
			// srcds needs a console of its own on Windows.
			spawn(
				"cmd.exe",
				[
					"/c",
					"start",
					'"renown-staff-ban-check"',
					"/wait",
					"/min",
					binary,
					...args,
				],
				{
					cwd: server,
					stdio: "ignore",
					windowsHide: true,
					windowsVerbatimArguments: true,
				}
			);
		} else {
			// A group of its own, so the run script and srcds stop together: on
			// Linux srcds's command line does not name the server's folder.
			const child = spawn(binary, [...args, "-norestart"], {
				cwd: server,
				detached: true,
				env: (await exists(SYSTEM_LIBSTDCPP))
					? { ...process.env, LD_PRELOAD: SYSTEM_LIBSTDCPP }
					: process.env,
				stdio: "ignore",
			});
			stopGroup = () => {
				try {
					if (child.pid) {
						process.kill(-child.pid, "SIGKILL");
					}
				} catch {
					// Already gone.
				}
			};
		}
		const run = (command: string) => rcon(address, password, command);
		const log = async () =>
			(await exists(consoleLog)) ? await readFile(consoleLog, "utf8") : "";
		const count = async (line: string) =>
			(await log()).split(`[BAN CHECK] ${line}`).length - 1;
		const synced = async (want: string) =>
			(await run("sm_staff_refresh")).includes(want);
		const steamInf = await readFile(join(server, "tf/steam.inf"), "utf8");
		const version = /PatchVersion=(\S+)/.exec(steamInf)?.[1] ?? "";

		// Knocks once: true when the server let the player in.
		const joins = async (): Promise<boolean> => {
			const [asked, joined] = [await count("asked p"), await count("joined p")];
			const player = await knock(address, PORT, version);
			players.push(player);
			for (let tries = 0; tries < 20; tries++) {
				if ((await count("asked p")) > asked) {
					break;
				}
				await sleep(250);
			}
			await sleep(500);
			if ((await count("asked p")) === asked) {
				const seen = player.packets.map((data) =>
					data
						.subarray(0, 80)
						.toString("latin1")
						.replace(/[^ -~]/g, ".")
				);
				throw new Error(
					`the server never asked its plugins: taken=${player.taken} refused=${player.refused} ${seen.join(" | ")}`
				);
			}
			return (await count("joined p")) > joined;
		};
		const leave = async () => {
			await run("kickall");
			await until(
				"the player left",
				async () => (await count("joined p")) === (await count("left p"))
			);
		};
		const lets = async (what: string, want: boolean) => {
			const letIn = await joins();
			console.log(`${letIn === want ? "PASS" : "FAIL"} ${what}`);
			expect(letIn).toBe(want);
		};

		await until(
			"the server has the site's list",
			async () => {
				try {
					const answer = await run("sm_staff_refresh");
					return /Last good sync: \d/.test(answer);
				} catch {
					return false;
				}
			},
			180
		);
		await lets("a player nobody banned joins", true);

		// StAC bans the player it caught.
		await run(`sm_check_stac ${STAC_REASON}`);
		await until("StAC's ban is on the site", async () => {
			const ban = (await staffView()).ipBans[0];
			return (
				ban?.source === "stac" &&
				ban.ip === address &&
				ban.detection === DETECTION &&
				ban.demo === DEMO
			);
		});
		await until(
			"the banned player is out",
			async () => (await count("joined p")) === (await count("left p"))
		);
		expect(await run("listip")).not.toContain(address);
		await lets("StAC's ban refuses them", false);
		expect(await run(`sm_staff_check ${address}`)).toContain(
			"Cheating (caught by StAC)"
		);
		await run("sm_check_bot");
		await until(
			"a bot still joins",
			async () => (await count("joined bot")) > 0
		);

		const row = (await staffView()).ipBans[0];
		await send("DELETE", `${STAFF}/ip-bans/${row?.id}`);
		await until("staff's lift reaches the server", () =>
			synced("0 bans and 0 IP bans")
		);
		await lets("they join again", true);

		// An admin types it, while the player is on.
		await run(`sm_banip ${address} 0 Example reason`);
		await until(
			"sm_banip's player is out",
			async () => (await count("joined p")) === (await count("left p"))
		);
		await until("sm_banip is on the site", async () => {
			const ban = (await staffView()).ipBans[0];
			return ban?.source === "game" && ban.reason === "Example reason";
		});
		await lets("sm_banip refuses them", false);
		expect(await run("listip")).not.toContain(address);
		await run(`sm_unban ${address}`);
		await until(
			"sm_unban is on the site",
			async () => (await staffView()).ipBans.length === 0
		);
		await lets("sm_unban lets them in", true);
		await leave();

		// Staff ban an account with its IP on the site.
		const { response } = await send("POST", `${STAFF}/bans`, {
			ip: address,
			minutes: null,
			reason: "Example reason",
			servers: ["*"],
			steamId: ACCOUNT,
		});
		expect(response.status).toBe(200);
		await until("the site's ban reaches the server", () =>
			synced("1 bans and 1 IP bans")
		);
		await lets("a second account on that IP is refused", false);
		expect(await run(`sm_staff_check ${ACCOUNT_STEAM2}`)).toContain("Refused");
		await send("DELETE", `${STAFF}/bans/${ACCOUNT}`);
		await until("one unban lifts both", () => synced("0 bans and 0 IP bans"));
		await lets("the second account joins again", true);
		await leave();

		// The API is away.
		await api.stop(true);
		await run(`sm_banip ${address} 0 Example outage`);
		await lets("a ban holds with the API down", false);
		await run("sm plugins reload staff_sync");
		await sleep(3000);
		await lets("and after the plugin starts again", false);
		expect((await staffView()).ipBans).toEqual([]);
		api = startApi(apiPort);
		await run("sm_staff_refresh");
		await until(
			"the site gets it once it is back",
			async () => (await staffView()).ipBans[0]?.reason === "Example outage"
		);
		await until("with nothing left to send", () =>
			synced("0 bans and 1 IP bans in force, 0 waiting")
		);
		await api.stop(true);
		await lets("the site's list holds with the API down", false);
		await run(`sm_unban ${address}`);
		await lets("an unban holds with the API down", true);
		api = startApi(apiPort);
		await run("sm_staff_refresh");
		await until(
			"and reaches the site",
			async () => (await staffView()).ipBans.length === 0
		);
		expect(await log()).not.toContain("Exception reported");
		await run("quit").catch(() => "");
		await sleep(3000);
	} catch (error) {
		const tail = (await exists(consoleLog))
			? (await readFile(consoleLog, "utf8"))
					.split(/\r?\n/)
					// The engine says so on every tick for a player with no Steam ID.
					.filter((line) => !line.includes("no steam ID"))
					.slice(-60)
			: [];
		console.log(tail.join("\n"));
		for (const command of [
			"sm plugins list",
			"sm exts list",
			"sm_staff_refresh",
		]) {
			const answer = await rcon(address, password, command).catch(
				(failed: unknown) => `no answer: ${failed}`
			);
			console.log(`## ${command}\n${answer}`);
		}
		console.log(
			`## API calls (${calls.length})\n${calls.slice(-20).join("\n")}`
		);
		const logs = join(sourcemod, "logs");
		for (const name of await readdir(logs).catch(() => [] as string[])) {
			if (name.startsWith("errors_")) {
				const lines = (await readFile(join(logs, name), "utf8")).split(/\r?\n/);
				console.log(`## ${name}\n${lines.slice(-30).join("\n")}`);
			}
		}
		throw error;
	} finally {
		await api?.stop(true);
		for (const player of players) {
			player.close();
		}
		stopSrcdsIn(server);
		stopGroup();
		await sleep(2000);
		await restore();
		await clean();
		await rm(work, { force: true, recursive: true });
		await release();
	}
});
