import { expect, test } from "bun:test";
import { drawerDrag, drawerLevelAfter } from "@renown/ui/lib/drawer-levels";

const up = { dx: 0, dy: -8 };
const down = { dx: 0, dy: 8 };

test("at half height a finger up pulls the drawer up", () => {
	expect(drawerDrag({ ...up, level: "half", scrolled: false })).toBe("grow");
});

test("at half height a finger down is the swipe that closes it", () => {
	expect(drawerDrag({ ...down, level: "half", scrolled: false })).toBe("leave");
});

test("at full height the content scrolls, and its top pulls the drawer down", () => {
	expect(drawerDrag({ ...up, level: "full", scrolled: false })).toBe("leave");
	expect(drawerDrag({ ...down, level: "full", scrolled: false })).toBe(
		"shrink"
	);
});

test("a finger that starts in the middle of a list scrolls it", () => {
	for (const level of ["half", "full"] as const) {
		expect(drawerDrag({ ...up, level, scrolled: true })).toBe("leave");
		expect(drawerDrag({ ...down, level, scrolled: true })).toBe("leave");
	}
});

test("a finger sideways is not the drawer's", () => {
	expect(drawerDrag({ dx: 9, dy: -4, level: "half", scrolled: false })).toBe(
		"leave"
	);
	expect(drawerDrag({ dx: 0, dy: 0, level: "half", scrolled: false })).toBe(
		"wait"
	);
});

test("let go, the drawer goes on to the height it was pulled to", () => {
	expect(drawerLevelAfter("half", -90, 0)).toBe("full");
	expect(drawerLevelAfter("half", -20, 0)).toBe("half");
	expect(drawerLevelAfter("full", 90, 0)).toBe("half");
	expect(drawerLevelAfter("full", 20, 0)).toBe("full");
});

test("a flick decides, however short", () => {
	expect(drawerLevelAfter("half", -20, -0.9)).toBe("full");
	expect(drawerLevelAfter("full", 20, 0.9)).toBe("half");
	expect(drawerLevelAfter("half", -200, 0.9)).toBe("half");
});
