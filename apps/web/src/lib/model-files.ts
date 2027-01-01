// The one way every 3D stage downloads its glTF models: with the tries of
// model-load.ts, parsed by the stage's own GLTFLoader (meshopt and all), and
// each failure logged with the file and the reason: in the browser's
// console, in the tab's trail of last steps (lib/trace), and, once a file is
// given up on, sent to the API's trace store like any other page error.

import type {
	GLTF,
	GLTFLoader,
} from "three/examples/jsm/loaders/GLTFLoader.js";

import {
	downloadFile,
	failureLine,
	loadModelFile,
	type ModelFailure,
	ModelLoadError,
} from "./model-load";
import { modelStore } from "./model-store";
import { reportClientError } from "./trace/trace-send";
import { addCrumb, sessionStore } from "./trace/trace-trail";

/** The page's model files: every stage takes them from here. */
const store = modelStore((url, signal) => downloadFile(url, signal));

/** Starts a file's download before the stage that needs it is there. A
 * failure is the stage's to log: it asks again. */
export function startModelFile(url: string, signal: AbortSignal): void {
	store.get(url, signal).catch(() => undefined);
}

/** Writes one failed try down; the last one is sent as an error. */
export function logModelFailure(failure: ModelFailure): void {
	const line = failureLine(failure);
	console.warn(line);
	addCrumb(sessionStore(), "error", line);
	if (failure.final) {
		reportClientError(
			new ModelLoadError(failure.file, failure.reason, failure.attempt),
			"error"
		);
	}
}

/** The folder a model's linked files are found in, as GLTFLoader.load
 * takes it from the model's address. */
function folderOf(url: string): string {
	return url.slice(0, url.lastIndexOf("/") + 1);
}

/** A stage's model downloads. */
export interface ModelFiles {
	loadAsync: (url: string) => Promise<GLTF>;
}

/**
 * Model downloads with tries and logging, parsed by `loader`. Pass the
 * stage's abort signal so a stage that goes away stops its downloads
 * without a failure.
 */
export function modelFiles(
	loader: GLTFLoader,
	signal?: AbortSignal
): ModelFiles {
	return {
		loadAsync: (url) =>
			loadModelFile(url, (bytes) => loader.parseAsync(bytes, folderOf(url)), {
				report: logModelFailure,
				signal,
				store,
			}),
	};
}
