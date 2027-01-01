// Draws the share cards (src/lib/og.tsx) beside the site's server, in a thread
// of its own: one card takes a second or more of processor time, and in the
// server's own thread every page waited that long (#996). src/lib/og-draw.ts
// starts it and sends it one card at a time.

import { parentPort } from "node:worker_threads";

import { ImageResponse } from "next/dist/compiled/@vercel/og/index.node.js";

parentPort?.on("message", async ({ options, tree }) => {
	try {
		const bytes = await new ImageResponse(tree, options).arrayBuffer();
		parentPort?.postMessage({ bytes }, [bytes]);
	} catch (error) {
		parentPort?.postMessage({ error: String(error) });
	}
});
