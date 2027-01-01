"use client";

// The Smissmas contracts on the event tab (season-event-view.tsx): a board while
// the season wears the winter theme, each slip with its medal, what it pays,
// and under them the shelf of everything Smissmas pays. Earned, never sold.

import type { PortalSnapshot } from "@renown/game-data";
import {
	cosmeticItem,
	isSmissmasContract,
	SANTA_HAT,
	SMISSMAS_EMBLEMS,
	SMISSMAS_REWARDS,
	type SmissmasReward,
	seasonalThemeById,
	seasonDisplayLabel,
} from "@renown/game-data";
import Link from "next/link";

import { QUALITY_INK, QUALITY_WORDS } from "../cosmetics/types";
import { useMyCosmetics } from "../cosmetics/use-cosmetics";
import { objectiveLine } from "../playlist-data";
import type { RecordState } from "../record-state";
import { SEASON_UPDATE } from "../season-0/season-update";
import { SkelBar, SkelFrame } from "../skeleton-bars";
import { inkStyle, RewardChip, RewardChips } from "./contract-pay";
import { contractPrizes } from "./contract-prizes";
import { SeasonUpdateRow } from "./season-update-card";
import { formatNumber, Meter } from "./shared";
import { SantaHatFeature, type SantaHatState } from "./smissmas-hat";
import { SmissmasHaul } from "./smissmas-haul";
import {
	SmissmasMedal,
	SmissmasRewardArt,
	SmissmasStamp,
} from "./smissmas-medals";
import { StringLights } from "./string-lights";

const KIND_LABELS: Readonly<Record<SmissmasReward["kind"], string>> = {
	banner: "Profile banner",
	frame: "Profile frame",
	hat: "Hat",
	paint: "Name paint",
	stamp: "Book stamp",
	title: "Title",
};

export function SmissmasBoard({
	authenticated,
	record,
	snapshot,
}: {
	authenticated: boolean;
	/** Progress shows only once the record is the merc's own. */
	record: RecordState;
	snapshot: PortalSnapshot;
}) {
	const counted = authenticated && record === "ready";
	const contracts = snapshot.seasonContracts.filter(isSmissmasContract);
	// The Locker knows whether the hat is owned (the pass pays it too) and on.
	const { answer: mine } = useMyCosmetics(authenticated);
	if (contracts.length === 0) {
		return null;
	}
	const theme = seasonalThemeById(snapshot.seasonalTheme?.id);
	const isDone = (contract: (typeof contracts)[number]) =>
		counted && contract.progress >= contract.goal;
	const done = new Set(contracts.filter(isDone).map((contract) => contract.id));
	const listed = new Set(contracts.map((contract) => contract.id));
	const shelf = SMISSMAS_REWARDS.filter(
		(reward) => reward.kind !== "stamp" && listed.has(reward.contractId)
	);
	const titleOf = (id: string) =>
		contracts.find((contract) => contract.id === id)?.title ?? "";
	const hatContract = contracts.find(
		(contract) => contract.reward.cosmetic === SANTA_HAT.id
	);
	const locker = mine.status === "ready" ? mine.data : null;
	let hatState: SantaHatState = "locked";
	if (locker?.equipped.hat === SANTA_HAT.id) {
		hatState = "worn";
	} else if (
		locker?.owned.includes(SANTA_HAT.id) ||
		(hatContract && done.has(hatContract.id))
	) {
		hatState = "owned";
	}

	return (
		<section aria-labelledby="xm-board-title" className="xm-board">
			<StringLights />
			<header className="xm-board__head">
				<div className="xm-board__titles">
					<p className="xm-board__kicker">
						{seasonDisplayLabel(snapshot.season, theme)}
					</p>
					<h2 id="xm-board-title">Smissmas at the Foundry</h2>
					{theme?.tagline ? <p>{theme.tagline}</p> : null}
				</div>
				<SmissmasHaul />
				<div className="xm-board__foot">
					{/* The major update page, one press from the top of the event. */}
					<Link
						className="rn-btn rn-btn--gold rn-btn--sm xm-board__update"
						href={SEASON_UPDATE.href}
					>
						{SEASON_UPDATE.cta}
					</Link>
					{counted ? (
						<p className="xm-board__count">
							<span>
								<b>{done.size}</b> of {contracts.length} done
							</span>
							<span aria-hidden="true" className="xm-board__pips">
								{contracts.map((contract) => (
									<i data-done={done.has(contract.id)} key={contract.id} />
								))}
							</span>
						</p>
					) : null}
					{authenticated && record === "loading" ? (
						<SkelFrame
							className="xm-board__count"
							label="Fetching your progress"
						>
							<SkelBar height={22} width="110px" />
						</SkelFrame>
					) : null}
				</div>
			</header>

			{hatContract ? (
				<SantaHatFeature
					progress={counted ? hatContract.progress : undefined}
					state={hatState}
				/>
			) : null}

			<ul className="xm-board__list">
				{contracts.map((contract) => {
					const finished = done.has(contract.id);
					const emblem = SMISSMAS_EMBLEMS[contract.id] ?? "snowflake";
					return (
						<li
							className={`xm-slip ${finished ? "is-done" : ""}`}
							key={contract.id}
						>
							<SmissmasMedal badge={contract.badge} emblem={emblem} />
							<div className="xm-slip__body">
								<b>{contract.title}</b>
								<span className="xm-slip__goal">{objectiveLine(contract)}</span>
								<em>{contract.description}</em>
								{counted ? (
									<span className="xm-slip__meter">
										<Meter max={contract.goal} value={contract.progress} />
										<small>
											{formatNumber(Math.min(contract.progress, contract.goal))}{" "}
											of {formatNumber(contract.goal)}
										</small>
									</span>
								) : null}
							</div>
							<RewardChips prizes={contractPrizes(contract)}>
								<RewardChip
									art={
										<SmissmasStamp
											cancelled={finished}
											emblem={emblem}
											label={contract.badge}
										/>
									}
									line={KIND_LABELS.stamp}
									name={contract.badge}
								/>
							</RewardChips>
							{finished ? <span className="rn-stamp">Paid</span> : null}
						</li>
					);
				})}
			</ul>

			<SeasonUpdateRow />

			<div className="xm-shelf">
				<div className="xm-shelf__head">
					<h3>What Smissmas pays</h3>
				</div>
				<ul className="xm-shelf__items">
					{shelf.map((reward) => {
						const got =
							done.has(reward.contractId) ||
							(reward.id === SANTA_HAT.id && hatState !== "locked");
						const grade = cosmeticItem(reward.id)?.quality ?? "genuine";
						return (
							<li
								data-got={got}
								key={reward.id}
								style={inkStyle(QUALITY_INK[grade])}
							>
								<SmissmasRewardArt
									colors={reward.colors}
									image={reward.image}
									kind={reward.kind}
									label={reward.label}
								/>
								<b>{reward.label}</b>
								<small>
									{`${QUALITY_WORDS[grade]} ${KIND_LABELS[reward.kind].toLowerCase()}`}
								</small>
								<span>{reward.detail}</span>
								<i>{got ? "Earned" : `From "${titleOf(reward.contractId)}"`}</i>
							</li>
						);
					})}
					<li className="xm-shelf__stamps" data-got={done.size > 0}>
						<span aria-hidden="true" className="xm-shelf__stamp-row">
							{contracts.slice(0, 3).map((contract) => (
								<SmissmasStamp
									cancelled={done.has(contract.id)}
									emblem={SMISSMAS_EMBLEMS[contract.id] ?? "snowflake"}
									key={contract.id}
									label={contract.badge}
								/>
							))}
						</span>
						<b>Smissmas stamps</b>
						<small>{KIND_LABELS.stamp}</small>
						<i>
							{counted
								? `${done.size} of ${contracts.length} cancelled`
								: `${contracts.length} to collect`}
						</i>
					</li>
				</ul>
			</div>
		</section>
	);
}
