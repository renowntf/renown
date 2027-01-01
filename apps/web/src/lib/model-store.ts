// The 3D stages' files, kept in memory while the page is open. A class
// picked again, a second Store item or the lobby after the loadout stands on
// the same models: they are downloaded once, not once per stage. A file can
// also be asked for before its stage exists, and the stage then waits on the
// same download (tf-stage-renown/merc-files.ts). Only the bytes are kept:
// every stage parses its own copy and frees it.

/** The most that is kept. The files used last stay. */
export const KEPT_BYTES = 12 * 1024 * 1024;
/** How long a download nobody waits for goes on. A stage built again, as when
 * the real loadout arrives, asks for the same files a moment later. */
export const LEFT_MS = 1500;

export interface ModelStore {
	/** Forgets a file, so the next ask downloads it again: it did not parse. */
	drop: (url: string) => void;
	/** The file's bytes, downloaded once for everyone who asks. An ask whose
	 * `signal` fires is rejected; the download stops soon after nobody is left. */
	get: (url: string, signal?: AbortSignal) => Promise<ArrayBuffer>;
}

interface Kept {
	bytes: Promise<ArrayBuffer>;
	/** 0 until the file is in. */
	size: number;
	stop: AbortController;
	/** Who still waits for the download. */
	waiting: number;
}

/** A store of files that `download` fetches. A failed one is not kept. */
export function modelStore(
	download: (url: string, signal: AbortSignal) => Promise<ArrayBuffer>,
	most: number = KEPT_BYTES,
	leftMs: number = LEFT_MS
): ModelStore {
	// The file used last stands last.
	const files = new Map<string, Kept>();

	function forget(url: string, file: Kept) {
		if (files.get(url) === file) {
			files.delete(url);
		}
	}

	function tidy() {
		let total = 0;
		for (const { size } of files.values()) {
			total += size;
		}
		for (const [url, { size }] of files) {
			if (total <= most) {
				return;
			}
			if (size > 0) {
				files.delete(url);
				total -= size;
			}
		}
	}

	function start(url: string): Kept {
		const stop = new AbortController();
		const file: Kept = {
			bytes: download(url, stop.signal),
			size: 0,
			stop,
			waiting: 0,
		};
		file.bytes.then(
			(bytes) => {
				file.size = bytes.byteLength;
				tidy();
			},
			() => forget(url, file)
		);
		return file;
	}

	/** Stops a download that still nobody waits for. */
	function stopIfLeft(url: string, file: Kept) {
		if (file.waiting === 0 && file.size === 0) {
			forget(url, file);
			file.stop.abort();
		}
	}

	/** Waits for the file, or until `signal` fires. */
	function waitFor(
		url: string,
		file: Kept,
		signal: AbortSignal
	): Promise<ArrayBuffer> {
		return new Promise((done, fail) => {
			const leave = () => {
				file.waiting -= 1;
				if (file.waiting === 0) {
					setTimeout(stopIfLeft, leftMs, url, file);
				}
				fail(signal.reason);
			};
			signal.addEventListener("abort", leave, { once: true });
			file.bytes
				.then(done, fail)
				.finally(() => signal.removeEventListener("abort", leave));
		});
	}

	return {
		drop: (url) => {
			files.delete(url);
		},
		get(url, signal) {
			if (signal?.aborted) {
				return Promise.reject(signal.reason);
			}
			const file = files.get(url) ?? start(url);
			files.delete(url);
			files.set(url, file);
			file.waiting += 1;
			return signal ? waitFor(url, file, signal) : file.bytes;
		},
	};
}
