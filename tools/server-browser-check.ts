// Checks what a Renown server shows in the TF2 server browser: starts the
// local TF2 test server with this commit's renown.smx, asks it with A2S_INFO
// (the server browser's own query) for the game name and tags, switches the
// playlist, overwrites sv_tags and changes map over RCON, and asks again.
//
//   bun tools/server-browser-check.ts [--server <dir>] [--port <n>]
//
// --server is the TF2 server folder, default $RENOWN_TEST_SERVER or
// E:\tf2ds. Never point it at a live server: it replaces renown.smx while
// it runs and puts the server's own back after.
//
// Exit codes: 0 every step showed the expected tags and game name, 1 a step
// did not, 3 the setup is wrong (no server, one already running, compile).

import { spawn, spawnSync } from "node:child_process";
import { createSocket } from "node:dgram";
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
	compileTestBuild,
	exists,
	hasRipExtension,
	runningServers,
	serverBinary,
	SetupError,
} from "./plugin-test-server";

type Info = { game: string; keywords: string; map: string; name: string };

function readArgs(argv: readonly string[]) {
	let server = process.env.RENOWN_TEST_SERVER ?? "E:\\tf2ds";
	let port = 27115;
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
			let at = 6;
			const [name, a] = cString(data, at);
			const [map, b] = cString(data, a);
			const [, c] = cString(data, b);
			const [game, d] = cString(data, c);
			at = d + 9;
			const [, e] = cString(data, at);
			at = e;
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
			done({ game, keywords, map, name });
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

async function waitForInfo(port: number, seconds: number, map?: string) {
	for (let tries = 0; tries < seconds; tries++) {
		const info = await queryInfo(port);
		if (info && (!map || info.map === map)) {
			return info;
		}
		await sleep(1000);
	}
	return null;
}

function tagSet(keywords: string) {
	return new Set(keywords.split(",").filter((tag) => tag.length > 0));
}

async function main(): Promise<number> {
	const options = readArgs(process.argv.slice(2));
	const sourcemod = join(options.server, "tf/addons/sourcemod");
	const binary = serverBinary(options.server);
	if (!(await exists(sourcemod)) || !binary) {
		throw new SetupError(`no TF2 server with SourceMod in ${options.server}`);
	}
	const running = runningServers(options.server);
	if (running.length > 0) {
		throw new SetupError(`a TF2 server is already running (${running.join(", ")})`);
	}
	const work = await mkdtemp(join(tmpdir(), "renown-browser-check-"));
	const plugin = join(sourcemod, "plugins/renown.smx");
	const backup = join(work, "renown.smx.server");
	const had = await exists(plugin);
	const password = `check${Date.now()}`;
	let child: ReturnType<typeof spawn> | null = null;
	let failed = 0;
	try {
		const build = await compileTestBuild(
			sourcemod,
			work,
			await hasRipExtension(sourcemod),
			"renown.sp",
			[]
		);
		if (had) {
			await copyFile(plugin, backup);
		}
		await copyFile(build, plugin);
		const args = [
			"-game", "tf", "-console", "-nohltv", "-port", String(options.port),
			"+ip", "127.0.0.1", "+maxplayers", "32", "+sv_lan", "1",
			"+sv_voiceenable", "0", "+sv_allowupload", "0",
			"+tf_allow_server_hibernation", "0", "+rcon_password", password,
			"+renown_api_url", "http://127.0.0.1:9", "+map", "mvm_decoy",
		];
		child =
			process.platform === "win32"
				? spawn("cmd.exe", ["/c", "start", '"renown-browser-check"', "/wait", "/min", binary, ...args], {
						cwd: options.server,
						stdio: "ignore",
						windowsHide: true,
						windowsVerbatimArguments: true,
					})
				: spawn(binary, [...args, "-norestart"], { cwd: options.server, stdio: "ignore" });

		const step = async (
			title: string,
			command: string | null,
			want: { game: string; tags: string[]; without: string[]; map?: string }
		) => {
			if (command) {
				await rcon(options.port, password, command);
				await sleep(want.map ? 0 : 3000);
			}
			const info = await waitForInfo(options.port, want.map ? 120 : 10, want.map);
			if (!info) {
				console.log(`FAIL ${title}: no A2S answer`);
				failed++;
				return;
			}
			const tags = tagSet(info.keywords);
			const ok =
				info.game === want.game &&
				want.tags.every((tag) => tags.has(tag)) &&
				want.without.every((tag) => !tags.has(tag)) &&
				info.keywords.length < 128;
			console.log(
				`${ok ? "PASS" : "FAIL"} ${title}: map=${info.map} game="${info.game}" tags="${info.keywords}" (${info.keywords.length} chars)`
			);
			failed += ok ? 0 : 1;
		};

		await step("first map, no playlist", null, {
			game: "Renown | Missions",
			map: "mvm_decoy",
			tags: ["renown", "renown.tf", "mvm", "missions"],
			without: ["aot", "expedition"],
		});
		await step("switched to gauntlet", "renown_playlist gauntlet; renown_mode expedition", {
			game: "Renown | Gauntlet",
			tags: ["renown", "renown.tf", "mvm", "expedition", "gauntlet"],
			without: ["missions", "aot"],
		});
		await step("a cfg overwrites sv_tags", 'sv_tags "tf2,coop,missions"', {
			game: "Renown | Gauntlet",
			tags: ["renown", "renown.tf", "mvm", "expedition", "gauntlet", "tf2", "coop"],
			without: ["missions"],
		});
		await step("map change to ctf_2fort, no playlist", 'renown_playlist ""; renown_mode aot; changelevel ctf_2fort', {
			game: "Renown | Attack on Teufort",
			map: "ctf_2fort",
			tags: ["renown", "renown.tf", "aot"],
			without: ["mvm", "missions", "gauntlet", "expedition"],
		});
		await step("map change to mvm_decoy, playlist missions", "renown_playlist missions; renown_mode rift; changelevel mvm_decoy", {
			game: "Renown | Missions",
			map: "mvm_decoy",
			tags: ["renown", "renown.tf", "mvm", "missions"],
			without: ["aot", "gauntlet", "expedition"],
		});
		await rcon(options.port, password, "quit").catch(() => undefined);
		await sleep(3000);
	} finally {
		if (child?.pid) {
			if (process.platform === "win32") {
				spawnSync("taskkill", ["/F", "/T", "/PID", String(child.pid)], { stdio: "ignore" });
			} else {
				child.kill();
			}
		}
		await sleep(2000);
		if (had && (await exists(backup))) {
			await copyFile(backup, plugin);
		} else if (!had) {
			await rm(plugin, { force: true });
		}
		await rm(work, { force: true, recursive: true });
	}
	console.log(failed === 0 ? "server browser check: all steps passed" : `server browser check: ${failed} step(s) failed`);
	return failed === 0 ? 0 : 1;
}

try {
	process.exitCode = await main();
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = error instanceof SetupError ? 3 : 2;
}
