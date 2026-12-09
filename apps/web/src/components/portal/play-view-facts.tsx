"use client";

// The facts under the mission board for the chosen mission: how it is scored,
// then its contract and reward, or its site and pay when it has no contract.

import type {
	PlaylistEntry,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";
import { contractMetalScrap } from "@renown/game-data";
import Image from "next/image";

import { entryObjective, GAUNTLET_PAY_LINE } from "../objective-rules";
import {
	findContract,
	formatMultiplier,
	mapHeroImage,
	rewardLine,
	routeRule,
} from "../playlist-data";
import { rewardArt } from "./contract-pay";
import { RouteMark } from "./route-mark";
import {
	Breakable,
	formatNumber,
	Glyph,
	Meter,
	MVM_CASH_IMAGE_URL,
} from "./shared";

export function PlayEntryFacts({
	authenticated,
	entry,
	playlist,
	snapshot,
}: {
	authenticated: boolean;
	entry: PlaylistEntry | null;
	playlist: PlaylistState["playlist"];
	snapshot: PortalSnapshot;
}) {
	const contract = entry ? findContract(snapshot, entry.contractId) : null;
	const rule = entry ? routeRule(playlist.id, entry) : null;
	// The first part is the prize itself; the rest comes with it.
	const prize = contract ? rewardLine(contract).split(" · ") : [];
	if (!(entry && rule)) {
		return null;
	}
	return (
		<div className="rn-panel pl-facts" data-testid="playlist-entry-detail">
			<div className="pl-fact pl-fact--route">
				<h3>{rule.label}</h3>
				<RouteMark entry={entry} playlistId={playlist.id} rule={rule} />
			</div>
			{contract ? (
				<>
					<div className="pl-fact">
						<h3>Contract</h3>
						<div className="pl-fact__body">
							<span className="pl-fact__seal">
								<Glyph name="tab-contracts" />
							</span>
							<div>
								<p>
									<Breakable text={contract.title} />
								</p>
								{authenticated ? (
									<>
										<Meter max={contract.goal} value={contract.progress} />
										<small>
											{formatNumber(Math.min(contract.progress, contract.goal))}{" "}
											of {formatNumber(contract.goal)}
										</small>
									</>
								) : null}
							</div>
						</div>
					</div>
					<div className="pl-fact">
						<h3>Reward</h3>
						<div className="pl-fact__body">
							<Image
								alt=""
								className="pl-fact__prize"
								height={160}
								src={rewardArt(contract.reward, contractMetalScrap(contract))}
								width={160}
							/>
							<div>
								<p className="is-gold">{prize[0]}</p>
								{prize.length > 1 ? (
									<small>{prize.slice(1).join(" · ")}</small>
								) : null}
							</div>
						</div>
					</div>
				</>
			) : (
				<>
					<div className="pl-fact">
						<h3>Site</h3>
						<div className="pl-fact__body">
							<span className="pl-fact__photo">
								<Image
									alt=""
									fill
									sizes="96px"
									src={mapHeroImage(entry.mapId)}
								/>
							</span>
							<div>
								<p>{entry.mapLabel}</p>
							</div>
						</div>
					</div>
					<div className="pl-fact">
						<h3>Pay</h3>
						<div className="pl-fact__body">
							<Image
								alt=""
								className="pl-fact__prize"
								height={160}
								src={MVM_CASH_IMAGE_URL}
								width={160}
							/>
							<div>
								<p className="is-gold">
									{playlist.xpMultiplier > 1
										? `${formatMultiplier(playlist.xpMultiplier)} XP from every credit`
										: "Every credit is Renown XP"}
								</p>
								{entryObjective(entry) === "gauntlet" ? (
									<small>{GAUNTLET_PAY_LINE}</small>
								) : null}
							</div>
						</div>
					</div>
				</>
			)}
		</div>
	);
}
