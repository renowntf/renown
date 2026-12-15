// Checks what a Renown server shows in the TF2 server browser while the pool
// moves it from one type to another: starts the local TF2 test server with
// this commit's renown.smx (and the pinned AOT), asks it with A2S_INFO (the
// server browser's own query) for its name, game and tags, then moves it
// over RCON the way the queue does (sm_renown_playlist: Gauntlet, Attack on
// Teufort, Missions again) and asks again after each move.
//
//   bun tools/server-browser-check.ts [--server <dir>] [--port <n>]
//
// --server is the TF2 server folder, default $RENOWN_TEST_SERVER or
// E:\tf2ds. Never point it at a live server: it replaces renown.smx while
// it runs and puts the server's own back after. The server listens on
// 127.0.0.1 only, with sv_lan 1, no voice and no uploads, and nobody joins.
//
// The Game column needs the SteamWorks extension: on a server without it
// the column stays "Team Fortress" and the check says so instead.
//
// Exit codes: 0 every step showed what it should, 1 a step did not, 3 the
// setup is wrong (no server, one already running, compile).

import { spawn, spawnSync } from "node:child_process";
import { createSocket } from "node:dgram";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { pluginInstaller } from "./plugin-test-install";
import {
	compileTestBuild,
	exists,
	hasRipExtension,
	runningServers,
	SetupError,
	serverBinary,
} from "./plugin-test-server";

interface Info {
	game: string;
	keywords: string;
	map: string;
	name: string;
}

interface Want {
	/** "Missions": the Game column "Renown | Missions" and the name. */
	label: string;
	/** The map must match, for a step that changes map. */
	map?: (map: string) => boolean;
	tags: string[];
	without: string[];
}

const REGION = "Singapore";
const BASE_TAGS = ["renown", "renown.tf", "mvm", "coop", "pve"];
/** renown_aot_maps' default list (server_pool.inc). */
const AOT_MAPS = [
	"ctf_2fort",
	"cp_badlands",
	"cp_foundry",
	"koth_viaduct",
	"pl_upward",
];
const STOCK_GAME = "Team Fortress";

function readArgs(argv: readonly string[]) {
	let server = process.env.RENOWN_TEST_SERVER ?? "E:\\tf2ds";
	let port = 27_115;
	for (let index = 0; index < argv.length; index += 2) {
		const [name, value] = [argv[index], argv[index + 1]];
		if (name === "--server" && value) {
			server = value;
		} else if (name === "--port" && value) {
			port = Number(value);
		} else {
			throw new SetupError(`unknown argument ${name}`);
		}
	}
	return { port, server: resolve(server) };
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

function cString(data: Buffer, start: number): [string, number] {
	const end = data.indexOf(0, start);
	return [data.toString("utf8", start, end), end + 1];
}

/** Reads an A2S_INFO answer: name, map, game and the tags (keywords). */
function parseInfo(data: Buffer): Info {
	const [name, a] = cString(data, 6);
	const [map, b] = cString(data, a);
	const [, c] = cString(data, b);
	const [game, d] = cString(data, c);
	// App id, players, max, bots, type, OS, password, VAC.
	const [, e] = cString(data, d + 9);
	let at = e;
	let keywords = "";
	if (at < data.length) {
		const flags = data[at++] ?? 0;
		at += flags & 0x80 ? 2 : 0;
		at += flags & 0x10 ? 8 : 0;
		if (flags & 0x40) {
			at = cString(data, at + 2)[1];
		}
		if (flags & 0x20) {
			keywords = cString(data, at)[0];
		}
	}
	return { game, keywords, map, name };
}

/** One A2S_INFO answer, with the challenge round trip newer servers ask for. */
function queryInfo(port: number): Promise<Info | null> {
	const request = Buffer.concat([
		Buffer.from([0xff, 0xff, 0xff, 0xff]),
		Buffer.from("TSource Engine Query\0", "latin1"),
	]);
	return new Promise((done) => {
		const socket = createSocket("udp4");
		const timer = setTimeout(() => {
			socket.close();
			done(null);
		}, 3000);
		socket.on("message", (data) => {
			if (data[4] === 0x41) {
				socket.send(
					Buffer.concat([request, data.subarray(5, 9)]),
					port,
					"127.0.0.1"
				);
				return;
			}
			clearTimeout(timer);
			socket.close();
			done(parseInfo(data));
		});
		socket.send(request, port, "127.0.0.1");
	});
}

/** Runs console commands over RCON (Source RCON protocol). */
function rcon(port: number, password: string, command: string): Promise<void> {
	const packet = (id: number, type: number, body: string) => {
		const text = Buffer.from(`${body}\0\0`, "utf8");
		const head = Buffer.alloc(12);
		head.writeInt32LE(text.length + 8, 0);
		head.writeInt32LE(id, 4);
		head.writeInt32LE(type, 8);
		return Buffer.concat([head, text]);
	};
	return new Promise((done, fail) => {
		const socket = connect(port, "127.0.0.1", () => {
			socket.write(packet(1, 3, password));
			socket.write(packet(2, 2, command));
			setTimeout(() => {
				socket.end();
				done();
			}, 1000);
		});
		socket.on("error", fail);
	});
}

function tagSet(keywords: string) {
	return new Set(keywords.split(",").filter((tag) => tag.length > 0));
}

/** What is wrong with an answer, or an empty list when it is right. */
function problems(info: Info, want: Want, gameColumn: boolean): string[] {
	const tags = tagSet(info.keywords);
	const wrong: string[] = [];
	const name = `Renown | ${want.label} | ${REGION}`;
	if (info.name !== name) {
		wrong.push(`name is not "${name}"`);
	}
	if (gameColumn && info.game !== `Renown | ${want.label}`) {
		wrong.push(`game is not "Renown | ${want.label}"`);
	}
	if (want.map && !want.map(info.map)) {
		wrong.push("map not changed yet");
	}
	for (const tag of [...BASE_TAGS, ...want.tags]) {
		if (!tags.has(tag)) {
			wrong.push(`no tag ${tag}`);
		}
	}
	for (const tag of want.without) {
		if (tags.has(tag)) {
			wrong.push(`tag ${tag} left`);
		}
	}
	if (info.keywords.length >= 128) {
		wrong.push("tags over 128 bytes");
	}
	return wrong;
}

function startServer(binary: string, server: string, args: string[]) {
	return process.platform === "win32"
		? spawn(
				"cmd.exe",
				[
					"/c",
					"start",
					'"renown-browser-check"',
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
			)
		: spawn(binary, [...args, "-norestart"], { cwd: server, stdio: "ignore" });
}

function stopServer(child: ReturnType<typeof spawn> | null) {
	if (!child?.pid) {
		return;
	}
	if (process.platform === "win32") {
		spawnSync("taskkill", ["/F", "/T", "/PID", String(child.pid)], {
			stdio: "ignore",
		});
	} else {
		child.kill();
	}
}

/** The console lines of the pool's moves and map changes, as evidence. */
async function poolLines(server: string): Promise<string[]> {
	const log = join(server, "tf/console.log");
	if (!(await exists(log))) {
		return [];
	}
	return (await readFile(log, "utf8"))
		.split(/\r?\n/)
		.filter((line) =>
			/Renown (an admin|the queue) moved|Renown: Attack on Teufort|moved this empty server|playlist|^Changelevel|^-+ Map|^Map: /i.test(
				line
			)
		)
		.slice(-40);
}

async function main(): Promise<number> {
	const options = readArgs(process.argv.slice(2));
	const sourcemod = join(options.server, "tf/addons/sourcemod");
	const binary = serverBinary(options.server);
	if (!((await exists(sourcemod)) && binary)) {
		throw new SetupError(`no TF2 server with SourceMod in ${options.server}`);
	}
	const running = runningServers(options.server);
	if (running.length > 0) {
		throw new SetupError(
			`a TF2 server is already running (${running.join(", ")})`
		);
	}
	const work = await mkdtemp(join(tmpdir(), "renown-browser-check-"));
	const { install, installRuntime, restore } = pluginInstaller(
		options.server,
		sourcemod,
		work
	);
	const password = `check${Date.now()}`;
	let child: ReturnType<typeof spawn> | null = null;
	let failed = 0;
	try {
		const withRip = await hasRipExtension(sourcemod);
		await installRuntime(withRip);
		await install(
			await compileTestBuild(sourcemod, work, withRip, "renown.sp", []),
			"renown.smx"
		);
		await rm(join(options.server, "tf/console.log"), { force: true });
		child = startServer(binary, options.server, [
			"-game",
			"tf",
			"-console",
			"-condebug",
			"-nohltv",
			"-port",
			String(options.port),
			"+ip",
			"127.0.0.1",
			// The slots every pool server launches with (game-data SERVER_SLOTS).
			"+maxplayers",
			"64",
			"+sv_lan",
			"1",
			"+sv_voiceenable",
			"0",
			"+sv_allowupload",
			"0",
			"+tf_allow_server_hibernation",
			"0",
			"+rcon_password",
			password,
			"+renown_api_url",
			"http://127.0.0.1:9",
			"+map",
			"mvm_decoy",
		]);

		let first: Info | null = null;
		for (let tries = 0; tries < 180 && !first; tries++) {
			first = await queryInfo(options.port);
			await sleep(first ? 0 : 1000);
		}
		if (!first) {
			throw new SetupError("the test server did not answer A2S in 3 minutes");
		}
		await rcon(options.port, password, `renown_region "${REGION}"`);
		const gameColumn = first.game !== STOCK_GAME;
		if (!gameColumn) {
			console.log(
				`NOTE the Game column stays "${STOCK_GAME}": this server has no SteamWorks extension, so it is not checked`
			);
		}

		const step = async (
			title: string,
			command: string | null,
			want: Want,
			seconds: number
		) => {
			if (command) {
				await rcon(options.port, password, command);
			}
			let info: Info | null = null;
			let wrong = ["no A2S answer"];
			for (let tries = 0; tries < seconds && wrong.length > 0; tries++) {
				await sleep(1000);
				info = await queryInfo(options.port);
				wrong = info ? problems(info, want, gameColumn) : ["no A2S answer"];
			}
			const seen = info
				? `map=${info.map} name="${info.name}" game="${info.game}" tags="${info.keywords}"`
				: "no answer";
			console.log(
				`${wrong.length === 0 ? "PASS" : "FAIL"} ${title}: ${seen}${wrong.length > 0 ? ` (${wrong.join("; ")})` : ""}`
			);
			failed += wrong.length === 0 ? 0 : 1;
		};

		await step(
			"first map, Missions",
			null,
			{ label: "Missions", tags: ["missions"], without: ["aot", "gauntlet"] },
			20
		);
		await step(
			"the pool moves it to Gauntlet",
			"sm_renown_playlist gauntlet",
			{ label: "Gauntlet", tags: ["gauntlet"], without: ["missions", "aot"] },
			20
		);
		// The move loads a Gauntlet map: let it, then ask again.
		await sleep(45_000);
		await step(
			"on its Gauntlet map",
			null,
			{ label: "Gauntlet", tags: ["gauntlet"], without: ["missions", "aot"] },
			60
		);
		await step(
			"a cfg overwrites sv_tags",
			'sv_tags "tf2,missions"',
			{
				label: "Gauntlet",
				tags: ["gauntlet", "tf2"],
				without: ["missions", "aot"],
			},
			20
		);
		await step(
			"the pool moves it to Attack on Teufort",
			"sm_renown_playlist aot",
			{
				label: "Attack on Teufort",
				map: (map) => AOT_MAPS.includes(map),
				tags: ["aot"],
				without: ["missions", "gauntlet", "expedition"],
			},
			150
		);
		await step(
			"the pool moves it back to Missions",
			"sm_renown_playlist missions",
			{
				label: "Missions",
				map: (map) => map.startsWith("mvm_"),
				tags: ["missions"],
				without: ["aot", "gauntlet", "expedition"],
			},
			150
		);
		await rcon(options.port, password, "quit").catch(() => undefined);
		await sleep(3000);
	} finally {
		stopServer(child);
		await sleep(2000);
		for (const line of await poolLines(options.server)) {
			console.log(`  console: ${line}`);
		}
		await restore();
		await rm(work, { force: true, recursive: true });
	}
	console.log(
		failed === 0
			? "server browser check: all steps passed"
			: `server browser check: ${failed} step(s) failed`
	);
	return failed === 0 ? 0 : 1;
}

try {
	process.exitCode = await main();
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = error instanceof SetupError ? 3 : 2;
}
