// Draws a share card (og.tsx, og-member-card.tsx) and keeps it. One card takes
// a second or more of processor time. Drawn in the server's own thread, and
// again for every visit, a crawler that opened the previews of all maps held
// up every page for minutes (#996). So a card is drawn in a thread of its own
// (scripts/og-worker.mjs), one after the other, and the same card is not drawn
// twice while it is kept.

import { join } from "node:path";
import { Worker } from "node:worker_threads";

import {
	Fragment,
	isValidElement,
	type ReactElement,
	type ReactNode,
} from "react";

/** How much memory the kept pictures may use: about 70 of them. */
const KEEP_BYTES = 48 * 1024 * 1024;
/** A card that takes longer than this fails, so the next ones get their turn. */
const LONGEST_MS = 30_000;

export interface CardDrawing {
	options: {
		fonts?: { data: ArrayBuffer; name: string }[];
		height: number;
		width: number;
	};
	tree: ReactElement;
}

type Draw = (drawing: CardDrawing) => Promise<ArrayBuffer>;

/** The card as plain objects, which can go to another thread: each component
 *  is replaced by what it draws. Card components use no hooks. */
export function plainTree(node: ReactNode): unknown {
	if (Array.isArray(node)) {
		return node.map(plainTree);
	}
	if (!isValidElement<{ children?: ReactNode }>(node)) {
		return node;
	}
	const { props } = node;
	const type: unknown = node.type;
	if (typeof type === "function") {
		return plainTree((type as (given: typeof props) => ReactNode)(props));
	}
	if (type === Fragment) {
		return plainTree(props.children);
	}
	return {
		key: null,
		props: { ...props, children: plainTree(props.children) },
		type,
	};
}

/** The thread is not there, which says nothing about the card. */
class ThreadGone extends Error {}

let worker: Worker | null = null;

function startWorker(): Worker {
	const started = new Worker(
		join(/* turbopackIgnore: true */ process.cwd(), "scripts", "og-worker.mjs")
	);
	// It never keeps a build or a test running.
	started.unref();
	const gone = () => {
		if (worker === started) {
			worker = null;
		}
	};
	started.on("error", gone);
	started.on("exit", gone);
	return started;
}

/** Draws one card in the other thread. Only one at a time. */
function drawInThread({ options, tree }: CardDrawing): Promise<ArrayBuffer> {
	const card = { options, tree: plainTree(tree) };
	worker ??= startWorker();
	const using = worker;
	return new Promise((resolve, reject) => {
		const end = (error: Error | null, bytes?: ArrayBuffer) => {
			clearTimeout(timer);
			using.off("message", onMessage);
			using.off("error", onGone);
			using.off("exit", onGone);
			if (bytes) {
				resolve(bytes);
			} else {
				reject(error);
			}
		};
		const onMessage = (answer: { bytes?: ArrayBuffer; error?: string }) =>
			end(new Error(`Share card not drawn: ${answer.error}`), answer.bytes);
		const onGone = (reason: unknown) => end(new ThreadGone(String(reason)));
		const timer = setTimeout(() => {
			end(new Error("Share card not drawn: it took too long"));
			worker = null;
			using.terminate();
		}, LONGEST_MS);
		using.on("message", onMessage);
		using.on("error", onGone);
		using.on("exit", onGone);
		using.postMessage(card);
	});
}

/** Draws a card in the other thread, or in this one when that cannot start: a
 *  slow picture is better than none. */
const draw: Draw = async (drawing) => {
	try {
		return await drawInThread(drawing);
	} catch (error) {
		if (!(error instanceof ThreadGone)) {
			throw error;
		}
		console.error(`No thread for share cards: ${error.message}`);
		const { ImageResponse } = await import("next/og");
		return new ImageResponse(drawing.tree, drawing.options).arrayBuffer();
	}
};

/** Keeps drawn cards up to `limit` bytes, the ones asked for last, and draws
 *  one card at a time. */
export function cardKeeper(drawOne: Draw, limit = KEEP_BYTES) {
	const kept = new Map<string, ArrayBuffer>();
	const underWay = new Map<string, Promise<ArrayBuffer>>();
	let size = 0;
	let last: Promise<unknown> = Promise.resolve();

	const keep = (key: string, bytes: ArrayBuffer) => {
		kept.set(key, bytes);
		size += bytes.byteLength;
		for (const [oldest, picture] of kept) {
			if (size <= limit) {
				break;
			}
			kept.delete(oldest);
			size -= picture.byteLength;
		}
	};

	return (
		key: string,
		prepare: () => Promise<CardDrawing>
	): Promise<ArrayBuffer> => {
		const known = kept.get(key);
		if (known) {
			kept.delete(key);
			kept.set(key, known);
			return Promise.resolve(known);
		}
		const started = underWay.get(key);
		if (started) {
			return started;
		}
		const drawing = last.then(async () => {
			try {
				const bytes = await drawOne(await prepare());
				keep(key, bytes);
				return bytes;
			} finally {
				underWay.delete(key);
			}
		});
		last = drawing.catch(() => undefined);
		underWay.set(key, drawing);
		return drawing;
	};
}

const cards = cardKeeper(draw);

/** The card as a PNG answer. `key` says everything the card shows. */
export async function drawnCard(
	key: string,
	prepare: () => Promise<CardDrawing>
): Promise<Response> {
	return new Response(await cards(key, prepare), {
		headers: {
			"Cache-Control": "public, max-age=0, must-revalidate",
			"Content-Type": "image/png",
		},
	});
}
