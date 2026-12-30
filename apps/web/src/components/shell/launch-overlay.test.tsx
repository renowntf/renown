import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

import { LaunchOverlay } from "./launch-overlay";

// The help while TF2 opens (#776). Example data only.

const ADDRESS = "203.0.113.5:27015";
const COMPONENTS = join(import.meta.dir, "..");

const read = (file: string) => readFileSync(join(COMPONENTS, file), "utf8");

describe("the loading screen while TF2 opens", () => {
	test("says what to do when nothing opened, and the way back", () => {
		const draw = (back?: string) =>
			renderToStaticMarkup(
				<LaunchOverlay
					back={back}
					launch={{ connectAddress: ADDRESS }}
					onClose={() => undefined}
				/>
			);
		expect(draw()).toContain("Nothing opened? Start Steam");
		expect(draw()).toContain(`connect ${ADDRESS}`);
		expect(draw()).toContain("Back to the lobby");
		expect(draw("Back to the page")).toContain("Back to the page");
		expect(draw("Back to the page")).not.toContain("Back to the lobby");
	});

	test("every page of its own with a Join shows it", () => {
		// The portal's screens have the one of renown-portal.tsx.
		for (const [folder, screen] of [
			["private-server", "private-server-screen.tsx"],
			["workshop", "mission-play.tsx"],
		] as const) {
			const joins = readdirSync(join(COMPONENTS, folder)).filter(
				(file) =>
					file.endsWith(".tsx") &&
					!file.includes(".test.") &&
					read(`${folder}/${file}`).includes("<GameLink")
			);
			expect(joins.length).toBeGreaterThan(0);
			expect(read(`${folder}/${screen}`)).toContain("<LaunchScreen />");
		}
	});
});
