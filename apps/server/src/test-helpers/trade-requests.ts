import { ben, send } from "../chat-routes-harness";
import { TEST_ORIGIN } from "./route-app";
import { ADA_GIVES, BEN_GIVES } from "./trade-kit";

// What the tests of the trade routes ask with. Example data only.

export const TRADES = "/api/renown/trades";
export const STAFF = "/api/renown/admin/trades";
export const SITE = { origin: TEST_ORIGIN };

export const post = (path: string, body: unknown = {}, headers = SITE) =>
	send("POST", path, body, headers);

/** What Ada offers Ben. */
export const deal = {
	counterOf: null,
	get: BEN_GIVES,
	give: ADA_GIVES,
	key: "example-press-1",
	message: "Fair?",
	to: ben.steamId,
};
