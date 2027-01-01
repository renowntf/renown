import { sleep } from "bun";
import { describe, expect, spyOn, test } from "bun:test";

import { type CardDrawing, cardKeeper, drawnCard, plainTree } from "./og-draw";

const CARD: CardDrawing = {
	options: { height: 63, width: 120 },
	tree: <div style={{ display: "flex" }}>Renown</div>,
};
const prepare = () => Promise.resolve(CARD);

/** A drawing that counts, and says how many ran at the same time. */
function counted(bytes = 10) {
	const seen = { drawn: 0, most: 0, now: 0 };
	const draw = async () => {
		seen.drawn += 1;
		seen.now += 1;
		seen.most = Math.max(seen.most, seen.now);
		await sleep(1);
		seen.now -= 1;
		return new ArrayBuffer(bytes);
	};
	return { draw, seen };
}

describe("the kept share cards", () => {
	test("the same card is drawn once, also while it is drawn", async () => {
		const { draw, seen } = counted();
		const card = cardKeeper(draw);
		await Promise.all([card("a", prepare), card("a", prepare)]);
		await card("a", prepare);
		expect(seen.drawn).toBe(1);
	});

	test("cards are drawn one after the other", async () => {
		const { draw, seen } = counted();
		const card = cardKeeper(draw);
		await Promise.all(["a", "b", "c"].map((key) => card(key, prepare)));
		expect(seen).toMatchObject({ drawn: 3, most: 1 });
	});

	test("over the limit, the card nobody asked for longest goes", async () => {
		const { draw, seen } = counted(10);
		const card = cardKeeper(draw, 20);
		for (const key of ["a", "b", "a", "c"]) {
			await card(key, prepare);
		}
		expect(seen.drawn).toBe(3);
		await card("a", prepare);
		expect(seen.drawn).toBe(3);
		await card("b", prepare);
		expect(seen.drawn).toBe(4);
	});

	test("a card that fails is not kept and holds up nobody", async () => {
		let times = 0;
		const card = cardKeeper(() => {
			times += 1;
			return times === 1
				? Promise.reject(new Error("no"))
				: Promise.resolve(new ArrayBuffer(1));
		});
		const first = card("a", prepare);
		const next = card("b", prepare);
		await expect(first).rejects.toThrow("no");
		expect((await next).byteLength).toBe(1);
		expect((await card("a", prepare)).byteLength).toBe(1);
	});
});

describe("drawing", () => {
	test("a component becomes what it draws", () => {
		const Name = ({ name }: { name: string }) => <b>{name}</b>;
		const tree = plainTree(
			<div>
				<Name name="Scout" />
				{null}
				<>text</>
			</div>
		);
		expect(tree).toEqual({
			key: null,
			props: {
				children: [
					{ key: null, props: { children: "Scout" }, type: "b" },
					null,
					"text",
				],
			},
			type: "div",
		});
		expect(() => structuredClone(tree)).not.toThrow();
	});

	test("the other thread answers with a PNG", async () => {
		const said = spyOn(console, "error");
		const answer = await drawnCard("real", prepare);
		expect(answer.headers.get("Content-Type")).toBe("image/png");
		const bytes = new Uint8Array(await answer.arrayBuffer());
		expect(String.fromCharCode(...bytes.slice(1, 4))).toBe("PNG");
		expect(said).not.toHaveBeenCalled();
		said.mockRestore();
	}, 30_000);
});
