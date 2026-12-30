import { beforeAll, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import {
	parseRotationContract,
	type RotationContract,
} from "../contract-rotation";
import type { WeeklyCard as WeeklyCardType } from "./contract-rotation-cards";
import type { RerollBlock } from "./contract-rotation-rules";

// A weekly operation has a Reroll button, as the docs and daily duty promise.

let WeeklyCard: typeof WeeklyCardType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ WeeklyCard } = await import("./contract-rotation-cards"));
}, 30_000);

const REROLL = /<button[^>]*>Reroll<\/button>/;

// Example data only.
function operation(progress: number): RotationContract {
	const parsed = parseRotationContract({
		goal: 10,
		id: "weekly-2026-12-01-robots",
		progress,
		title: "Example operation",
	});
	if (!parsed) {
		throw new Error("Not a contract");
	}
	return parsed;
}

function rerollButton(
	block: RerollBlock | null,
	progress = 0
): string | undefined {
	return renderToStaticMarkup(
		<WeeklyCard
			authenticated
			block={block}
			busy={false}
			contract={operation(progress)}
			fresh={false}
			onReroll={() => Promise.resolve()}
			onTrack={null}
			rerolled={false}
			tracking={false}
		/>
	).match(REROLL)?.[0];
}

describe("the Reroll button of a weekly operation", () => {
	test("is on with a Contract Reroll to spend", () => {
		const button = rerollButton(null);
		expect(button).toBeDefined();
		expect(button).not.toContain("disabled");
	});

	test("is off with the reason when nothing can be spent", () => {
		const block = { long: "Example reason.", short: "Example" };
		const button = rerollButton(block);
		expect(button).toContain("disabled");
		expect(button).toContain("Example reason.");
	});

	test("is gone once the operation is done", () => {
		expect(rerollButton(null, 10)).toBeUndefined();
	});
});
