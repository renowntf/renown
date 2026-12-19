import { describe, expect, test } from "bun:test";

import { readWithProgress } from "./download-file";

function streamOf(sizes: number[]) {
	return new ReadableStream<Uint8Array>({
		start(controller) {
			for (const size of sizes) {
				controller.enqueue(new Uint8Array(size));
			}
			controller.close();
		},
	});
}

describe("readWithProgress (#224)", () => {
	test("reports the share of a known length, then 1", async () => {
		const seen: number[] = [];
		const blob = await readWithProgress(
			new Response(streamOf([25, 25, 50]), {
				headers: { "content-length": "100", "content-type": "image/png" },
			}),
			(progress) => seen.push(progress)
		);
		expect(seen).toEqual([0.25, 0.5, 1, 1]);
		expect(blob.size).toBe(100);
		expect(blob.type).toBe("image/png");
	});

	test("without a length it moves forward, under 0.9, and ends at 1", async () => {
		const seen: number[] = [];
		await readWithProgress(new Response(streamOf([10, 10, 10])), (progress) =>
			seen.push(progress)
		);
		const during = seen.slice(0, -1);
		expect(during).toHaveLength(3);
		expect(during.every((progress) => progress > 0 && progress < 0.9)).toBe(
			true
		);
		expect(during.every((p, i) => i === 0 || p > (during[i - 1] ?? 1))).toBe(
			true
		);
		expect(seen.at(-1)).toBe(1);
	});
});
