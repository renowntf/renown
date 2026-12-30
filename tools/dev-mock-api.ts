// A stand-in for apps/server during web development. It needs no MongoDB and
// no secrets: every answer is example data built from @renown/game-data.
//
//   bun tools/dev-mock-api.ts                     signed out, five example servers
//                                                 (Missions, Blitz, Raid and Escort
//                                                 with open slots, Expeditions full)
//   MOCK_SIGNED_IN=1 bun tools/dev-mock-api.ts    signed in as an example merc
//   MOCK_EMPTY=1 bun tools/dev-mock-api.ts        no servers, no records
//   MOCK_DELAY_MS=800 bun tools/dev-mock-api.ts   slow answers
//   MOCK_TRADES=closed|blocked                    see tools/dev-mock-trades.ts
//   MOCK_PLAY=open                                play is open (default: sign-ups
//                                                 only, see dev-mock-enlistment.ts)
//   MOCK_PARTY=invited, MOCK_FRIENDS=private      see tools/dev-mock-party.ts
//   MOCK_PARTY=ping                               see tools/dev-mock-matchmaking.ts
//   MOCK_CLASS=spy                                the example merc's class
//   MOCK_TIMER=closed|empty                       see tools/dev-mock-timer.ts
//   MOCK_BIRTHDAY=today|opened|soon|unset|closed  see tools/dev-mock-birthday.ts
//   MOCK_DUTY=open|done|new|closed                see tools/dev-mock-daily-duty.ts
//   MOCK_ROTATION=open|live|spent|done|closed     see tools/dev-mock-rotation.ts
//   MOCK_SURGE=next|on|storm|storm-next|none|closed
//                                                 see tools/dev-mock-surges.ts
//   MOCK_COMMUNITY=live|defeated|upcoming|closed  see tools/dev-mock-community-goals.ts
//   MOCK_COSMETICS=closed                         see tools/dev-mock-cosmetics.ts
//   MOCK_LOADOUT=private|closed                   see tools/dev-mock-loadout.ts
//   MOCK_LAST_RUN=none                            see tools/dev-mock-loadout.ts
//   MOCK_UNUSUAL=1                                see tools/dev-mock-loadout.ts
//   MOCK_PASS=open|plus|closed                    see tools/dev-mock-season-pass.ts
//   MOCK_PRIVATE=none|holder|invited|closed       see tools/dev-mock-private-server.ts
//   MOCK_XPROMO=live|calendar|closed              see tools/dev-mock-xpromo.ts
//   MOCK_RATINGS=open|empty|closed                see tools/dev-mock-ratings.ts
//   MOCK_STATS=open|empty|closed                  see tools/dev-mock-stats.ts
//   MOCK_LIVE=1                                   see tools/dev-mock-live.ts
//   MOCK_WEAPONS=open|empty|closed                see tools/dev-mock-weapons.ts
//   MOCK_LEVELS=open|empty|closed                 see tools/dev-mock-levels.ts
//   MOCK_NOTIFICATIONS=open|empty|closed          see tools/dev-mock-notifications.ts
//   MOCK_POST_MATCH=solo|party|rematch|split|closed|unlinked
//                                                 see tools/dev-mock-post-match.ts
//   MOCK_PICK=chosen|none                         see tools/dev-mock-pick.ts
//   MOCK_HEADS=empty|closed                       see tools/dev-mock-heads.ts
//   MOCK_HISTORY=empty|closed|unlinked            see tools/dev-mock-history.ts
//   MOCK_TOKEN_CLAIM=open                         see tools/dev-mock-token-claim.ts
//   MOCK_GAUNTLET=empty|closed                    see tools/dev-mock-gauntlet.ts
//   MOCK_ID_CARD=gold|silver|steel|none           see tools/dev-mock-profile.ts
//   MOCK_FLEET=off                                no servers started on demand
//   MOCK_CONDUCT=warning|cooldown                 a queue warning or cooldown,
//                                                 see tools/dev-mock-party-status.ts
//   MOCK_RECORDS=open                             see tools/dev-mock-records-gate.ts
//   MOCK_APPLY=ready|needs|pending|declined|accepted|closed
//                                                 see tools/dev-mock-applications.ts
//   MOCK_CREATOR=maker|pending|declined|none      see tools/dev-mock-creators.ts
//   MOCK_STAFF=admin|mod                          see tools/dev-mock-staff.ts
//   MOCK_CHAT=none                                see tools/dev-mock-support.ts
//   MOCK_WORKSHOP=1                               the rotation runs the Steam
//                                                 Workshop maps of the catalog
//   MOCK_MISSION=free|party|member|full|closed    the start button of a shared
//                                                 mission, see tools/dev-mock-workshop.ts
//   The queue is scripted                         see tools/dev-mock-queue.ts
//
// Then run the web app with NEXT_PUBLIC_SERVER_URL=http://localhost:8787.

import { serve } from "bun";
import { type MockAnswer, refuse } from "./dev-mock/answer";
import { handleMockApplications } from "./dev-mock-applications";
import { handleMockBirthday } from "./dev-mock-birthday";
import { handleMockClassClears } from "./dev-mock-class-clears";
import { handleMockCommunityGoals } from "./dev-mock-community-goals";
import { handleMockCreators } from "./dev-mock-creators";
import { handleMockCosmetics } from "./dev-mock-cosmetics";
import { handleMockDailyDuty } from "./dev-mock-daily-duty";
import { handleMockMatch } from "./dev-mock-debrief";
import { handleMockEnlistment } from "./dev-mock-enlistment";
import { handleMockGauntlet } from "./dev-mock-gauntlet";
import { handleMockHeads } from "./dev-mock-heads";
import { handleMockHistory } from "./dev-mock-history";
import { handleMockHonors } from "./dev-mock-honors";
import { handleMockLevels } from "./dev-mock-levels";
import { handleMockLive } from "./dev-mock-live";
import { handleMockLoadout } from "./dev-mock-loadout";
import { handleMockMatchmaking } from "./dev-mock-matchmaking";
import { handleMockNotifications } from "./dev-mock-notifications";
import { handleMockParty } from "./dev-mock-party";
import { handleMockPick } from "./dev-mock-pick";
import { exampleServers, handleMockPortal } from "./dev-mock-portal";
import { handleMockPostMatch } from "./dev-mock-post-match";
import { handleMockPrivateServer } from "./dev-mock-private-server";
import { handleMockProfile } from "./dev-mock-profile";
import { handleMockQueue } from "./dev-mock-queue";
import { handleMockRatings } from "./dev-mock-ratings";
import { handleMockRecordsGate } from "./dev-mock-records-gate";
import { handleMockRobots } from "./dev-mock-robots";
import { handleMockRotation } from "./dev-mock-rotation";
import { handleMockSeasonPass } from "./dev-mock-season-pass";
import { handleMockSecurity } from "./dev-mock-security";
import { handleMockShowcase } from "./dev-mock-showcase";
import { handleMockStaff } from "./dev-mock-staff";
import { handleMockStats } from "./dev-mock-stats";
import { handleMockStreakRewards } from "./dev-mock-streak-rewards";
import { handleMockSupport } from "./dev-mock-support";
import { handleMockSurges } from "./dev-mock-surges";
import { handleMockTimer } from "./dev-mock-timer";
import { handleMockTokenClaim } from "./dev-mock-token-claim";
import {
	handleMockAdminTrades,
	handleMockTrades,
	mockTradeUser,
} from "./dev-mock-trades";
import { handleMockWeapons } from "./dev-mock-weapons";
import { handleMockWorkshop } from "./dev-mock-workshop";
import { handleMockXpromo } from "./dev-mock-xpromo";

const port = Number(process.env.MOCK_PORT ?? 8787);
const signedIn = process.env.MOCK_SIGNED_IN === "1";
const delayMs = Number(process.env.MOCK_DELAY_MS ?? 0);
const webOrigin = process.env.MOCK_WEB_ORIGIN ?? "http://localhost:3001";

/** One part of the mock: its answer, or null when the path is another one. */
type Handler = (
	request: Request,
	signedIn: boolean
) => MockAnswer | null | Promise<MockAnswer | null>;

/** The merc a trade or enlistment request comes from, when signed in. */
const userOf = (request: Request, signedIn: boolean) =>
	signedIn ? mockTradeUser(request) : null;
const urlOf = (request: Request) => new URL(request.url);

/** Every part of the mock in the order it is asked: the first answer wins. */
const HANDLERS: readonly Handler[] = [
	handleMockNotifications,
	handleMockApplications,
	handleMockCreators,
	// Before the rest of the control room, which it is part of.
	(request, signedIn) => (signedIn ? handleMockAdminTrades(request) : null),
	handleMockStaff,
	(request, signedIn) => handleMockTrades(request, userOf(request, signedIn)),
	(request, signedIn) =>
		handleMockEnlistment(request, userOf(request, signedIn)),
	handleMockCosmetics,
	handleMockLoadout,
	handleMockParty,
	handleMockMatchmaking,
	handleMockPostMatch,
	handleMockStreakRewards,
	handleMockDailyDuty,
	handleMockSurges,
	handleMockSeasonPass,
	handleMockPrivateServer,
	handleMockCommunityGoals,
	handleMockRotation,
	handleMockBirthday,
	handleMockTimer,
	handleMockPick,
	(request, signedIn) => handleMockHeads(urlOf(request).pathname, signedIn),
	handleMockHistory,
	handleMockTokenClaim,
	handleMockSupport,
	handleMockWorkshop,
	// Before the run stats: it also answers one merc's stat sheet.
	handleMockGauntlet,
	handleMockStats,
	handleMockHonors,
	handleMockRatings,
	handleMockWeapons,
	handleMockLevels,
	handleMockXpromo,
	(request, signedIn) => handleMockLive(urlOf(request).pathname, signedIn),
	(request, signedIn) => {
		const { pathname, searchParams } = urlOf(request);
		return handleMockMatch(pathname, searchParams, signedIn);
	},
	(request, signedIn) => handleMockSecurity(urlOf(request).pathname, signedIn),
	// Before the portal: it also answers your own profile.
	handleMockProfile,
	(request, signedIn) => handleMockPortal(urlOf(request), signedIn),
	handleMockShowcase,
	handleMockRobots,
	handleMockClassClears,
	handleMockRecordsGate,
	(request, signedIn) => handleMockQueue(request, signedIn, exampleServers),
];

async function answerOf(request: Request): Promise<MockAnswer> {
	for (const handler of HANDLERS) {
		const answer = await handler(request, signedIn);
		if (answer) {
			return answer;
		}
	}
	return refuse("Not in the mock API", 404);
}

function corsHeaders(request: Request): Record<string, string> {
	return {
		"Access-Control-Allow-Credentials": "true",
		"Access-Control-Allow-Headers": "Content-Type, Authorization",
		"Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
		"Access-Control-Allow-Origin": request.headers.get("origin") ?? webOrigin,
		Vary: "Origin",
	};
}

serve({
	async fetch(request) {
		if (delayMs > 0) {
			await new Promise((resolve) => setTimeout(resolve, delayMs));
		}
		if (request.method === "OPTIONS") {
			return new Response(null, { headers: corsHeaders(request), status: 204 });
		}
		const { body, status } = await answerOf(request);
		return new Response(JSON.stringify(body), {
			headers: { "Content-Type": "application/json", ...corsHeaders(request) },
			status,
		});
	},
	port,
});

console.log(
	`Renown mock API on http://localhost:${port} (${signedIn ? "signed in" : "signed out"}${process.env.MOCK_EMPTY === "1" ? ", empty" : ""})`
);
