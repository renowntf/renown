// /store, the address people try for the Store. The site never had a /store
// page: the Store was the portal's "shop" tab at / (31 Aug 2026) and has been
// /mann-co since 1 Sep 2026 (app/mann-co), its tab named "Store"
// (portal/portal-routes.ts). Its shelves are the address's hash
// (/mann-co#taunts; the old #cosmetics and #cosmetics-<kind> still land,
// portal/shelves.ts shelfOfHash), so /store#taunts reaches /mann-co#taunts
// as it is: a browser keeps the hash across a redirect that sets none.
//
// The server sends /store, and /store/<shelf>, on to the Store with its
// query (next.config.ts redirects; Next carries the query over). This file
// imports only a type, so next.config.ts and the test
// (store-addresses.test.ts) read the same rules. Temporary redirects, like
// the docs and /locker ones, so the address can move.

import type { OldAddress } from "./old-addresses";

/** Every shelf the Store reads from its hash: the shelves (portal/shelves.ts
 * SHELVES, checked by the test), its money shelf and the old #cosmetics. */
export const STORE_SHELF_NAMES = [
	"hat",
	"paint",
	"unusual",
	"taunts",
	"pose",
	"noisemaker",
	"spells",
	"australium",
	"sheen",
	"title",
	"frame",
	"nameplate",
	"banner",
	"backdrop",
	"avatar",
	"profileEffect",
	"lobby",
	"loading",
	"mann-co",
	"cosmetics",
] as const;

export const STORE_REDIRECTS: OldAddress[] = [
	{ destination: "/mann-co", permanent: false, source: "/store" },
	{
		destination: "/mann-co#:shelf",
		permanent: false,
		source: `/store/:shelf(${STORE_SHELF_NAMES.join("|")})`,
	},
	// Any other address under /store: the Store itself.
	{ destination: "/mann-co", permanent: false, source: "/store/:path*" },
];
