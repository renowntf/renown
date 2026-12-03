// The TF2 servers (srcds) running on this machine and the folder each runs
// from, for the plugin test harness and the CI server lock.
//
// Windows: tasklist for the process ids, then each process's path straight
// from kernel32 (QueryFullProcessImageNameW). No PowerShell and no WMI: both
// can hang for minutes on a busy machine, which failed CI runs before a
// server ever started. Elsewhere: pgrep.

import { dlopen, FFIType, ptr } from "bun:ffi";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

export interface SrcdsProcess {
	/** The executable's full path, or null when it cannot be read. */
	path: string | null;
	pid: number;
}

const PROCESS_QUERY_LIMITED_INFORMATION = 0x10_00;
const MAX_PATH_CHARS = 32_768;
const CSV_LINE = /^"([^"]*)","(\d+)"/;
const LINE_BREAK = /\r?\n/;
const TRAILING_SLASHES = /[\\/]+$/;

let kernel32: ReturnType<typeof openKernel32> | null = null;

function openKernel32() {
	return dlopen("kernel32.dll", {
		CloseHandle: { args: [FFIType.ptr], returns: FFIType.bool },
		OpenProcess: {
			args: [FFIType.u32, FFIType.bool, FFIType.u32],
			returns: FFIType.ptr,
		},
		QueryFullProcessImageNameW: {
			args: [FFIType.ptr, FFIType.u32, FFIType.ptr, FFIType.ptr],
			returns: FFIType.bool,
		},
	});
}

/** A process's executable path, or null when Windows will not say. */
function windowsPath(pid: number): string | null {
	kernel32 ??= openKernel32();
	const { CloseHandle, OpenProcess, QueryFullProcessImageNameW } =
		kernel32.symbols;
	const handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
	if (!handle) {
		return null;
	}
	try {
		const chars = new Uint16Array(MAX_PATH_CHARS);
		const size = new Uint32Array([MAX_PATH_CHARS]);
		if (!QueryFullProcessImageNameW(handle, 0, ptr(chars), ptr(size))) {
			return null;
		}
		return Buffer.from(chars.buffer, 0, (size[0] ?? 0) * 2).toString("utf16le");
	} finally {
		CloseHandle(handle);
	}
}

function windowsProcesses(): SrcdsProcess[] {
	const list = spawnSync(
		"tasklist.exe",
		["/FO", "CSV", "/NH", "/FI", "IMAGENAME eq srcds*"],
		{ encoding: "utf8", timeout: 60_000, windowsHide: true }
	);
	if (list.error || list.status !== 0) {
		throw new Error("could not list running TF2 servers");
	}
	// With no match tasklist prints an "INFO:" line, which the pattern skips.
	return (list.stdout ?? "").split(LINE_BREAK).flatMap((line) => {
		const match = CSV_LINE.exec(line.trim());
		if (!match) {
			return [];
		}
		const pid = Number.parseInt(match[2] ?? "", 10);
		return [{ path: windowsPath(pid), pid }];
	});
}

/** Every srcds process on the machine. Throws when the list cannot be read. */
export function srcdsProcesses(): SrcdsProcess[] {
	if (process.platform === "win32") {
		return windowsProcesses();
	}
	const list = spawnSync("pgrep", ["-a", "srcds"], { encoding: "utf8" });
	return (list.stdout ?? "")
		.split("\n")
		.filter(Boolean)
		.map((line) => {
			const [pid, ...command] = line.split(" ");
			return {
				path: command.join(" ") || null,
				pid: Number.parseInt(pid ?? "", 10),
			};
		});
}

/**
 * The srcds processes running from a server folder. One whose path cannot be
 * read counts as running from it: better refuse a run than swap the files of
 * a live server.
 */
export function srcdsProcessesIn(server: string): SrcdsProcess[] {
	const folder = resolve(server).replace(TRAILING_SLASHES, "").toLowerCase();
	return srcdsProcesses().filter(({ path }) => {
		if (!path) {
			return true;
		}
		const lower = path.toLowerCase();
		return (
			lower.startsWith(`${folder}\\`) ||
			lower.startsWith(`${folder}/`) ||
			// pgrep prints the command line, which names the folder anywhere.
			(process.platform !== "win32" && lower.includes(folder))
		);
	});
}

/** Stops every srcds process running from a server folder. */
export function stopSrcdsIn(server: string) {
	for (const { pid } of srcdsProcessesIn(server)) {
		if (process.platform === "win32") {
			spawnSync("taskkill.exe", ["/PID", String(pid), "/T", "/F"], {
				stdio: "ignore",
				windowsHide: true,
			});
		} else {
			try {
				process.kill(pid, "SIGKILL");
			} catch {
				// Already gone.
			}
		}
	}
}
