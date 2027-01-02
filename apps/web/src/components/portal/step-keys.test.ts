import { expect, test } from "bun:test";

import { stepsOf } from "./step-keys";

const hats = ["cap", "helmet", "crown"];

test("the steps start at the open thing and go to another", () => {
	let open = "helmet";
	const steps = stepsOf(
		hats,
		(hat) => hat === open,
		(hat) => {
			open = hat;
		}
	);
	expect(steps?.at).toBe(1);
	expect(steps?.count).toBe(3);
	steps?.go(2);
	expect(open).toBe("crown");
	steps?.go(3);
	expect(open).toBe("crown");
});

test("nothing to step through without a list", () => {
	const go = () => undefined;
	expect(stepsOf(["cap"], () => true, go)).toBeNull();
	expect(stepsOf(hats, () => false, go)).toBeNull();
});
