import { beforeAll, describe, expect, mock, test } from "bun:test";

import { fakeBoardScreens, render } from "./board-screens-fakes";
import type { ShowcaseEditor as ShowcaseEditorType } from "./showcase";
import type * as FacesModule from "./showcase-faces";
import type { ShowcaseStatus } from "./use-showcase";

let ShowcaseEditor: typeof ShowcaseEditorType;
let faces: typeof FacesModule;

beforeAll(async () => {
	await fakeBoardScreens(mock);
	({ ShowcaseEditor } = await import("./showcase"));
	faces = await import("./showcase-faces");
});

const WAITING_BUTTON = /<button[^>]*disabled=""[^>]*>Loading</;
const stay = () => undefined;

describe("your own shelf", () => {
	const shelf = (status: ShowcaseStatus, slots: string[] = []) =>
		render(
			<ShowcaseEditor
				earned={["grade:1"]}
				onRetry={stay}
				onSave={() => Promise.resolve({ ok: false, refused: [] })}
				slots={slots}
				status={status}
			/>
		);

	test("loading: the button waits, and nothing says the shelf is empty", () => {
		const html = shelf("loading");
		expect(html).toMatch(WAITING_BUTTON);
		expect(html).not.toContain("Fill your showcase");
		expect(html).not.toContain("cases filled");
		expect(html).not.toContain("Empty case");
	});

	test("failed: it says so and offers another try, not the picker", () => {
		const html = shelf("failed");
		expect(html).toContain("Your showcase did not load.");
		expect(html).toContain("Try again");
		expect(html).not.toContain("sc-shelf");
		expect(html).not.toContain("showcase</button>");
	});

	test("ready: the picker opens from an empty or a filled shelf", () => {
		const empty = shelf("ready");
		expect(empty).toContain("0 of 6 cases filled");
		expect(empty).toContain("Empty case");
		expect(empty).toContain("Fill your showcase</button>");
		expect(empty).not.toContain("disabled");
		expect(shelf("ready", ["grade:1"])).toContain("Change showcase</button>");
	});
});

describe("the faces of what you can feature", () => {
	test("a defeated Halloween boss", () => {
		expect(faces.faceOf("boss:halloween-merasmus")).toMatchObject({
			group: "Halloween bosses",
			label: "Merasmus",
		});
		expect(faces.faceOf("boss:halloween-nobody")).toBeNull();
	});

	test("a Years of Service badge", () => {
		expect(faces.faceOf("service:2")).toMatchObject({
			group: "Medals and badges",
			label: "Two Year Club",
			sub: "Years of Service",
		});
	});
});
