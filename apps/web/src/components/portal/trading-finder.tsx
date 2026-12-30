"use client";

// The side of the trading post that finds a merc to trade with: friends and
// squadmates to start with, or whoever the name search finds.

import type {
	TradePartner,
	TradePartnerSource,
	TradePlayer,
} from "@renown/game-data";

import { Face } from "./trade-parts";

const SOURCE_NAMES: Readonly<Record<TradePartnerSource, string>> = {
	friend: "Steam friend",
	search: "Found by name",
	squad: "Recent squadmate",
};

export function TradeFinder({
	blocked,
	busy,
	onChoices,
	onLive,
	onOffer,
	onQuery,
	onRetry,
	partners,
	problem,
	query,
}: {
	blocked: boolean;
	/** The offer, merc or invite a call is out for. */
	busy: string | null;
	/** Opens your own choices: the private backpack, and who you blocked. */
	onChoices: () => void;
	onLive: (partner: TradePlayer) => void;
	onOffer: (partner: TradePlayer) => void;
	onQuery: (query: string) => void;
	onRetry: () => void;
	partners: readonly TradePartner[] | null;
	/** Why the list could not be read. */
	problem: string | null;
	query: string;
}) {
	return (
		<aside aria-label="Start a trade" className="tp-find">
			<h2 className="rn-rule">Start a trade</h2>
			<input
				aria-label="Search mercs by name"
				autoComplete="off"
				className="rn-input"
				name="trade-search"
				onChange={(event) => onQuery(event.target.value)}
				placeholder="Search mercs by name"
				type="search"
				value={query}
			/>
			{problem ? (
				<div className="rn-empty" role="alert">
					<strong>{problem}</strong>
					<button className="rn-btn rn-btn--sm" onClick={onRetry} type="button">
						Try again
					</button>
				</div>
			) : null}
			{partners === null && !problem ? (
				<div className="rn-empty">
					<strong>Looking for mercs</strong>
				</div>
			) : null}
			{partners?.length === 0 && !problem ? (
				<div className="rn-empty">
					<strong>{query ? "No merc by that name" : "Nobody yet"}</strong>
				</div>
			) : null}
			{partners && partners.length > 0 ? (
				<ul className="tp-mercs">
					{partners.map((partner) => (
						<li className="tp-merc" key={partner.id}>
							<Face player={partner} team="blu" />
							<p>
								<b>{partner.displayName}</b>
								<small>
									{SOURCE_NAMES[partner.source]}
									{partner.seasonLevel === null
										? ""
										: ` · Lv ${partner.seasonLevel}`}
								</small>
							</p>
							<button
								className="rn-btn rn-btn--sm"
								data-sound="panel-open"
								data-testid="partner-offer"
								disabled={blocked}
								onClick={() => onOffer(partner)}
								type="button"
							>
								Offer
							</button>
							<button
								className="rn-btn rn-btn--sm rn-btn--go"
								data-sound="none"
								data-testid="partner-live"
								disabled={blocked || !partner.online || busy === partner.id}
								onClick={() => onLive(partner)}
								title={
									partner.online
										? "Trade at the counter right now"
										: "Not online. Send an offer instead."
								}
								type="button"
							>
								Live
							</button>
						</li>
					))}
				</ul>
			) : null}
			<p className="tp-find__key">
				<i className="is-on" /> Online: you can trade live.
			</p>
			<button
				className="rn-btn rn-btn--sm tp-find__choices"
				data-testid="trade-choices-open"
				onClick={onChoices}
				type="button"
			>
				Privacy and blocked mercs
			</button>
		</aside>
	);
}
