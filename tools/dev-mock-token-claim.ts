// The Freelance token a merc picks in the backpack, in the mock API (see
// dev-mock-api.ts). Example data only.
//
//   GET  /api/renown/token-claims   the claims that wait
//   POST /api/renown/token-claims   picks the token: { claimId, token }
//   MOCK_TOKEN_CLAIM=open           a claim waits (default: none)
//
// The claim stays gone until the mock stops. The token itself shows until the
// page is loaded again.

import { isFreelanceToken } from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import { personal } from "./dev-mock-examples";

const CLAIM_ID = "makegood-262";

let picked: string | null = null;

/** The example merc's tokens, with the picked one. */
function tokensNow(token: string): Record<string, number> {
	const { tokens } = personal().profile;
	return { ...tokens, [token]: (tokens[token] ?? 0) + 1 };
}

export async function handleMockTokenClaim(
	request: Request,
	signedIn: boolean
): Promise<MockAnswer | null> {
	if (new URL(request.url).pathname !== "/api/renown/token-claims") {
		return null;
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	const open = process.env.MOCK_TOKEN_CLAIM === "open";
	if (request.method !== "POST") {
		return ok({ claims: open && !picked ? [{ id: CLAIM_ID }] : [] });
	}
	const { claimId, token } = await readJsonBody(request);
	if (!isFreelanceToken(token)) {
		return refuse("Pick one Freelance token", 400);
	}
	if (!open || claimId !== CLAIM_ID) {
		return refuse("You have no token to claim", 404);
	}
	picked ??= token;
	return ok({ claimId, token: picked, tokens: tokensNow(picked) });
}
