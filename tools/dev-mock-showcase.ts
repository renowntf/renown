// The profile showcase in the mock API (see dev-mock-api.ts and game-data
// showcase.ts). EXAMPLE DATA ONLY: the example merc's shelf, kept in memory;
// any other merc shows three example cases.

import { cleanShowcase } from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";

const EXAMPLE_SHELF = [
	"coin:buster-control:3",
	"mastery:pyro:5",
	"robot:giant-deflector-heavy",
];

let mockShowcase: string[] = [...EXAMPLE_SHELF];

/** `/api/renown/showcase` (GET, PUT) and `/api/renown/showcase/player/:id`. */
export async function handleMockShowcase(
	request: Request,
	signedIn: boolean
): Promise<MockAnswer | null> {
	const { pathname } = new URL(request.url);
	if (pathname.startsWith("/api/renown/showcase/player/")) {
		return ok({ slots: EXAMPLE_SHELF });
	}
	if (pathname !== "/api/renown/showcase") {
		return null;
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	if (request.method === "PUT") {
		const { slots } = await readJsonBody(request);
		mockShowcase = cleanShowcase((slots ?? []) as unknown[]);
	}
	return ok({ slots: mockShowcase });
}
