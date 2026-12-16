import { expect, test } from "bun:test";

import { withThe } from "./with-the";

test("a name that brings its own The is not given a second one", () => {
	expect(withThe("Shotgun")).toBe("the Shotgun");
	expect(withThe("The Pain Train")).toBe("The Pain Train");
	expect(withThe("Thermal Thruster")).toBe("the Thermal Thruster");
});
