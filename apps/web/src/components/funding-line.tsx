// How Renown is paid for, in one line: the system menu, the home lobby's
// Today panel and the live match list each show it. The game opens the home
// page in its join window, so players read it there too.
//
// It follows what is really on sale (game-data shop.ts). With no
// subscription to buy it only says that Renown is free and takes no
// donations; once the Pass is on sale it says so and links the store.

import { SHOP_ITEMS, SHOP_ITEMS_ON_SALE } from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";

import "../styles/funding-line.css";

/** The subscription a player can buy right now, or null. */
export function subscriptionOnSale(
	onSale: ReadonlySet<string> = SHOP_ITEMS_ON_SALE
): string | null {
	return (
		SHOP_ITEMS.find(
			(item) => item.kind === "subscription" && onSale.has(item.slug)
		)?.name ?? null
	);
}

export function FundingLine({
	onSale,
	onOpen,
}: {
	/** The slugs on sale; only the test passes its own. */
	onSale?: ReadonlySet<string>;
	/** Runs when the store link is pressed, to close a menu it stands in. */
	onOpen?: () => void;
}) {
	const pass = subscriptionOnSale(onSale);
	return (
		<p className="fund-line" data-testid="funding-line">
			{pass ? (
				<>
					Renown runs on subscriptions, not donations.{" "}
					<Link href={"/mann-co" as Route} onClick={onOpen}>
						Get the {pass}
					</Link>
				</>
			) : (
				"Renown is free to play and takes no donations."
			)}
		</p>
	);
}