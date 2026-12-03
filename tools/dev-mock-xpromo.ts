// The Renown x Alchemy cross-promo in the mock API (see dev-mock-api.ts and
// game-data tentpoles.ts). EXAMPLE DATA ONLY: the "live" season start below is
// made up for previews. Nothing of it may reach the app.
//
//   MOCK_XPROMO=live      (default) the calendar plus a season start running
//                         today, so the banner shows and the cards wear its copy
//                         where the calendar lists them
//   MOCK_XPROMO=calendar  the bundled calendar only, as the real API answers
//                         outside a tentpole (quiet cards and footer link only)
//   MOCK_XPROMO=loud      as live, and the season start also lists the Play
//                         card and run report, to preview their loud look
//   MOCK_XPROMO=closed    answer 404, so the site falls back to its bundled copy
//
// Clicks are checked as the real API should check them and printed.

import {
	getPortalSnapshot,
	isKnownCampaign,
	promoFor,
	seasonTentpoles,
	TENTPOLES,
	XPROMO_SURFACES,
	xpromoUrl,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, refuse } from "./dev-mock/answer";

const mode = process.env.MOCK_XPROMO ?? "live";

function calendar() {
	if (mode !== "live" && mode !== "loud") {
		return [...TENTPOLES];
	}
	const { season } = getPortalSnapshot(new Date());
	const today = new Date().toISOString().slice(0, 10);
	const starts = seasonTentpoles([{ ...season, endDate: null, startDate: today }]);
	if (mode === "loud") {
		for (const start of starts) {
			if (start.renown) {
				start.renown = {
					...start.renown,
					surfaces: [...start.renown.surfaces, "renown-play-card", "renown-run-report"],
				};
			}
		}
	}
	return [...TENTPOLES, ...starts];
}

export async function handleMockXpromo(
	request: Request
): Promise<MockAnswer | null> {
	const { pathname } = new URL(request.url);
	if (pathname !== "/api/renown/tentpoles" && pathname !== "/api/renown/xpromo/click") {
		return null;
	}
	if (mode === "closed") {
		return refuse("Not in the mock API", 404);
	}
	if (pathname === "/api/renown/tentpoles") {
		const surface = new URL(request.url).searchParams.get("surface");
		if (surface === null) {
			return ok({ tentpoles: calendar() });
		}
		const known = XPROMO_SURFACES.find((candidate) => candidate === surface);
		if (!known) {
			return refuse("Unknown surface", 400);
		}
		// The same answer as the real route: the promo, its UTM tags included.
		const resolved = promoFor(known, calendar(), new Date());
		const promo = resolved
			? {
					body: resolved.copy.body,
					campaign: resolved.campaign,
					cta: resolved.copy.cta,
					headline: resolved.copy.headline,
					loud: resolved.loud,
					url: xpromoUrl(resolved, known),
				}
			: null;
		return ok({ promo });
	}
	if (request.method !== "POST") {
		return refuse("Method not allowed", 405);
	}
	// A beacon sends its JSON as text/plain.
	const click = await request
		.text()
		.then((text) => JSON.parse(text) as { campaign?: unknown; surface?: unknown })
		.catch(() => null);
	const surface = XPROMO_SURFACES.find((candidate) => candidate === click?.surface);
	const campaign = typeof click?.campaign === "string" ? click.campaign : null;
	if (!(surface && campaign && isKnownCampaign(campaign))) {
		return refuse("Unknown surface or campaign", 400);
	}
	console.log(`xpromo click: ${surface} / ${campaign}`);
	return ok({ ok: true });
}
